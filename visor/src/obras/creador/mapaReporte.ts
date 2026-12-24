// Mapa del «Crear reporte» (9 nov 2026). A diferencia de la ficha rápida (que fotografía el mapa del
// visor tal como está), aquí se dibuja un mapa aparte, fuera de pantalla y del tamaño exacto del recuadro
// de la hoja, con SOLO las obras del reporte. Mismo mapa base, límites y máscara que el visor.
// Con una alcaldía, las líneas que salen de ella se dibujan solo con su tramo dentro (recortarLinea).

import * as maplibregl from 'maplibre-gl';
import { bordeExterior } from './sectores';
import { BASEMAP_SOURCES } from '../../lib/basemaps';
import { CDMX_GEOJSON_BOUNDARY, CDMX_OUTSIDE_MASK_GEOJSON } from '../../data/geo/cdmx_alcaldias';
import { prepararWorker } from '../../tarjetero/mapaWorker';
import { ALCALDIA_POR_NOMBRE, CIUDAD, coordenadasDe, dentroDe, limites, recortarLinea } from '../Mapa';
import { ETAPAS_REPORTE, PROGRAMAS, alcaldiaOficial, type Obra } from '../modelo';
import type { BaseMapa } from './opciones';
import { colorPin, iconoDe, instalarPines } from '../iconos';

type Bounds = [[number, number], [number, number]];
export interface PedidoMapa {
  obras: Obra[];
  geometrias: Map<string, GeoJSON.Geometry>;
  /** Alcaldías que se resaltan (las demás se velan). Vacío = ninguna velada. */
  resaltar: string[];
  /** Alcaldía a la que se recortan las líneas (mapa por alcaldía), o null. */
  recortarA: string | null;
  /** Encuadre: de cerca (lo que se pide en `cerca`), toda la Ciudad, zoom a las obras (sus puntos de referencia)
   *  o ajustado a mano (`manual`; si aún no se ajusta, como zoom a las obras). */
  encuadre: 'cerca' | 'ciudad' | 'obras' | 'manual';
  /** Encuadre ajustado a mano: [[oeste, sur], [este, norte]] (se dibuja tal cual, sin margen). */
  manual?: Bounds;
  /** Número de cada obra (id → número de su fila en el listado); se dibuja junto al pin. */
  numeros?: Record<string, number>;
  /** De cerca: a las alcaldías resaltadas o a las obras (con colonias elegidas, por ejemplo). */
  cerca: 'alcaldias' | 'obras';
  colorPor: 'programa' | 'estatus';
  /** Color base del reporte (límites). */
  color: string;
  /** Ficha de obra: la obra que se resalta y el radio (m) de las obras cercanas, que se dibuja como círculo (0 = sin búfer). */
  foco?: { id: string; centro: [number, number]; radio: number } | null;
  /** Mapa base (gris claro por omisión). */
  base?: BaseMapa;
  /** Tamaño del recuadro del mapa en la hoja (px CSS; se dibuja a 2×). Depende del papel y la orientación. */
  ancho?: number;
  alto?: number;
  /** Hoja grande del mapa (19 nov 2026; 90 × 60 cm, A1…): símbolos y letras `escala` veces más grandes que en carta.
   *  El recuadro se pide ya dividido entre `escala` y se dibuja con más resolución (≈170 dpi, hasta ~20 Mpx). */
  escala?: number;
  /** Contornos que se dibujan (las UT elegidas en la ficha de UT). Con encuadre «de cerca», el mapa se ajusta a ellos. */
  contornos?: GeoJSON.Feature[];
}
/** Círculo de `radio` metros alrededor de `centro` (64 lados). */
function circulo([lng, lat]: [number, number], radio: number): GeoJSON.Polygon {
  const dLat = radio / 111320, dLng = radio / (111320 * Math.cos((lat * Math.PI) / 180));
  const anillo = Array.from({ length: 65 }, (_, i) => { const t = (i / 64) * 2 * Math.PI; return [lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)]; });
  return { type: 'Polygon', coordinates: [anillo] };
}
/** Tamaño del recuadro del mapa en la hoja carta horizontal (px CSS, a 2× de resolución), si no se pide otro. */
const ANCHO = 720, ALTO = 760;

const ESRI = 'https://server.arcgisonline.com/ArcGIS/rest/services';
const teselas = (servicio: string, maxzoom = 16) => ({ type: 'raster' as const, tiles: [`${ESRI}/${servicio}/MapServer/tile/{z}/{y}/{x}`], tileSize: 256, maxzoom });
/** Fuentes y capas del mapa base elegido. */
function base(b: BaseMapa): { sources: Record<string, maplibregl.SourceSpecification>; layers: maplibregl.LayerSpecification[] } {
  const capa = (id: string, minzoom?: number): maplibregl.LayerSpecification => ({ id, type: 'raster', source: id, ...(minzoom ? { minzoom } : {}), paint: { 'raster-fade-duration': 0 } });
  switch (b) {
    case 'ninguno': return { sources: {}, layers: [] };
    case 'calles': return { sources: { base: teselas('World_Street_Map', 19) }, layers: [capa('base')] };
    case 'topo': return { sources: { base: teselas('World_Topo_Map', 19) }, layers: [capa('base')] };
    case 'satelite': return {
      sources: { base: teselas('World_Imagery', 19), 'base-etiquetas': teselas('Reference/World_Boundaries_and_Places', 19) },
      layers: [capa('base'), capa('base-etiquetas', 13.5)]
    };
    default: return {
      sources: { base: BASEMAP_SOURCES['basemap-calles'], 'base-etiquetas': BASEMAP_SOURCES['basemap-calles-labels'] },
      layers: [capa('base'), capa('base-etiquetas', 13.5)]
    };
  }
}

const forma = (g: GeoJSON.Geometry | undefined) => (!g ? 'punto' : /Line/.test(g.type) ? 'linea' : /Polygon/.test(g.type) ? 'poligono' : 'punto');

export function encuadre(p: PedidoMapa): Bounds {
  if (p.encuadre === 'manual' && p.manual) return p.manual;
  if (p.foco) {
    const g = p.geometrias.get(p.foco.id);
    if (p.foco.radio > 0) return limites([...circulo(p.foco.centro, p.foco.radio).coordinates[0], ...(g ? coordenadasDe(g) : [])]);
    // Sin búfer (23 nov 2026): de cerca a la obra (su trazo completo); al menos ~1 km de lado: más cerca, el mapa base se ve borroso.
    const [[x0, y0], [x1, y1]] = limites(g ? coordenadasDe(g) : [p.foco.centro]);
    const mx = Math.max(0, 0.0045 - (x1 - x0) / 2), my = Math.max(0, 0.0045 - (y1 - y0) / 2);
    return [[x0 - mx, y0 - my], [x1 + mx, y1 + my]];
  }
  if (p.encuadre === 'ciudad') return CIUDAD;
  if (p.encuadre === 'obras' || p.encuadre === 'manual') {
    // Zoom a las obras (pedido del 10 nov 2026): solo donde va el pin de cada una (ya recortado a la alcaldía del mapa),
    // sin el resto de la alcaldía ni lo que una calle larga se extiende; así se ven de cerca.
    const pts = datos(p).puntos.features.map((f) => (f.geometry as GeoJSON.Point).coordinates);
    if (pts.length) {
      const [[x0, y0], [x1, y1]] = limites(pts);
      // Al menos ~1 km de lado (una sola obra o muy juntas), para que se lea el entorno.
      const mx = Math.max(0, 0.005 - (x1 - x0) / 2), my = Math.max(0, 0.005 - (y1 - y0) / 2);
      return [[x0 - mx, y0 - my], [x1 + mx, y1 + my]];
    }
  }
  if (p.contornos?.length) {
    // Las UT elegidas y el punto de referencia de sus obras (una vialidad larga se sale del recuadro, a propósito).
    const pts = p.contornos.flatMap((f) => coordenadasDe(f.geometry));
    for (const o of p.obras) if (o.coordenadas) pts.push(o.coordenadas);
    return limites(pts);
  }
  if (p.cerca === 'alcaldias' && p.resaltar.length) {
    const b = p.resaltar.map((a) => ALCALDIA_POR_NOMBRE.get(a)?.bounds).filter((x): x is Bounds => !!x);
    if (b.length) return limites(b.flat());
  }
  const pts: number[][] = [];
  for (const o of p.obras) {
    const g = p.geometrias.get(o.id);
    if (g) pts.push(...coordenadasDe(g));
    else if (o.coordenadas) pts.push(o.coordenadas);
  }
  if (!pts.length) return CIUDAD;
  const [[x0, y0], [x1, y1]] = limites(pts);
  // Una sola obra (o muy juntas): al menos ~1.5 km de lado para que se lea el entorno.
  const mx = Math.max(0, 0.007 - (x1 - x0) / 2), my = Math.max(0, 0.007 - (y1 - y0) / 2);
  return [[x0 - mx, y0 - my], [x1 + mx, y1 + my]];
}

function datos(p: PedidoMapa) {
  const anillos = p.recortarA ? ALCALDIA_POR_NOMBRE.get(p.recortarA)?.anillos : undefined;
  const formas: GeoJSON.Feature[] = [];
  const puntos: GeoJSON.Feature[] = [];
  for (const o of p.obras) {
    let g = p.geometrias.get(o.id);
    let ancla = o.coordenadas;
    if (g && anillos && forma(g) === 'linea' && !coordenadasDe(g).every((x) => dentroDe(x, anillos))) {
      const r = recortarLinea(g, anillos);
      if (!r) continue;
      g = r.geometria; ancla = r.ancla;
    }
    // Los programas con icono van con su pin (como en el visor; 10 nov 2026): del color del eje, o del estatus.
    const i = iconoDe(o.programa);
    const n = p.numeros?.[o.id];
    const props = { p: o.programa, e: o.etapa ?? '', g: forma(g), f: o.id === p.foco?.id, ...(i ? { i, c: colorPin(o.programa) } : {}), ...(n ? { n } : {}) };
    if (g && forma(g) !== 'punto') formas.push({ type: 'Feature', properties: props, geometry: g });
    if (ancla) puntos.push({ type: 'Feature', properties: props, geometry: { type: 'Point', coordinates: ancla } });
  }
  return { formas: { type: 'FeatureCollection' as const, features: formas }, puntos: { type: 'FeatureCollection' as const, features: puntos } };
}

export function estilo(p: PedidoMapa): maplibregl.StyleSpecification {
  const resaltar = new Set(p.resaltar);
  const alcaldias = {
    type: 'FeatureCollection' as const,
    features: CDMX_GEOJSON_BOUNDARY.features.map((f) => {
      const nombre = alcaldiaOficial(f.properties.name) ?? f.properties.name;
      return { type: 'Feature' as const, properties: { fuera: resaltar.size > 0 && !resaltar.has(nombre), sel: resaltar.has(nombre) }, geometry: f.geometry as GeoJSON.Geometry };
    })
  };
  const color = (p.colorPor === 'estatus'
    ? ['match', ['get', 'e'], ...ETAPAS_REPORTE.flatMap((e) => [e.id, e.color]), '#9ca3af']
    : ['match', ['get', 'p'], ...PROGRAMAS.flatMap((x) => [x.id, x.color]), '#64748b']) as unknown as maplibregl.ExpressionSpecification;
  const { formas, puntos } = datos(p);
  const fondo = base(p.base ?? 'gris');
  const sat = p.base === 'satelite';
  return {
    version: 8,
    sources: {
      ...fondo.sources,
      contornos: { type: 'geojson', data: { type: 'FeatureCollection', features: p.contornos ?? [] } },
      'contornos-exterior': { type: 'geojson', data: bordeExterior(p.contornos ?? []) },
      mascara: { type: 'geojson', data: CDMX_OUTSIDE_MASK_GEOJSON as GeoJSON.FeatureCollection },
      alcaldias: { type: 'geojson', data: alcaldias },
      formas: { type: 'geojson', data: formas },
      puntos: { type: 'geojson', data: puntos },
      radio: { type: 'geojson', data: p.foco && p.foco.radio > 0 ? { type: 'Feature', properties: {}, geometry: circulo(p.foco.centro, p.foco.radio) } : { type: 'FeatureCollection', features: [] } }
    },
    layers: [
      { id: 'fondo', type: 'background', paint: { 'background-color': p.base === 'ninguno' ? '#ffffff' : '#f3eff5' } },
      ...fondo.layers,
      { id: 'velo', type: 'fill', source: 'alcaldias', filter: ['==', ['get', 'fuera'], true], paint: { 'fill-color': '#fbf9fc', 'fill-opacity': 0.6 } },
      { id: 'mascara', type: 'fill', source: 'mascara', paint: { 'fill-color': '#fbf9fc', 'fill-opacity': 0.8 } },
      { id: 'borde', type: 'line', source: 'alcaldias', layout: { 'line-join': 'round' },
        paint: { 'line-color': sat ? '#ffffff' : p.color, 'line-width': ['case', ['==', ['get', 'sel'], true], 2.6, 1], 'line-opacity': ['case', ['==', ['get', 'sel'], true], 1, 0.45] } },
      { id: 'contornos', type: 'fill', source: 'contornos', paint: { 'fill-color': p.color, 'fill-opacity': sat ? 0.12 : 0.07 } },
      { id: 'contornos-borde', type: 'line', source: 'contornos-exterior', layout: { 'line-join': 'round' }, paint: { 'line-color': sat ? '#ffffff' : p.color, 'line-width': 2, 'line-dasharray': [4, 2] } },
      { id: 'radio', type: 'fill', source: 'radio', paint: { 'fill-color': p.color, 'fill-opacity': 0.05 } },
      { id: 'radio-borde', type: 'line', source: 'radio', paint: { 'line-color': p.color, 'line-width': 1.6, 'line-dasharray': [3, 2] } },
      { id: 'areas', type: 'fill', source: 'formas', filter: ['==', ['get', 'g'], 'poligono'], paint: { 'fill-color': color, 'fill-opacity': 0.38 } },
      { id: 'areas-borde', type: 'line', source: 'formas', filter: ['==', ['get', 'g'], 'poligono'], paint: { 'line-color': color, 'line-width': 1.4 } },
      { id: 'lineas-casco', type: 'line', source: 'formas', filter: ['==', ['get', 'g'], 'linea'], layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 3.6, 16, 9], 'line-opacity': 0.75 } },
      { id: 'lineas', type: 'line', source: 'formas', filter: ['==', ['get', 'g'], 'linea'], layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': color, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, 2, 16, 6] } },
      { id: 'centros', type: 'circle', source: 'puntos', filter: ['all', ['!=', ['get', 'g'], 'punto'], ['!', ['has', 'i']]], maxzoom: 12.2,
        paint: { 'circle-radius': 3.4, 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 } },
      { id: 'puntos', type: 'circle', source: 'puntos', filter: ['all', ['==', ['get', 'g'], 'punto'], ['!', ['has', 'i']]],
        paint: { 'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 4.2, 14, 6.5, 17, 8.5], 'circle-color': color, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1.4 } },
      // La obra de la ficha: más grande, con anillo del color base.
      { id: 'foco-linea', type: 'line', source: 'formas', filter: ['==', ['get', 'f'], true], layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': p.color, 'line-width': 4, 'line-gap-width': 3 } },
      { id: 'foco', type: 'circle', source: 'puntos', filter: ['==', ['get', 'f'], true],
        paint: { 'circle-radius': 11, 'circle-color': color, 'circle-stroke-color': p.color, 'circle-stroke-width': 4 } },
      // Pines de los programas con icono (encima de todo; la punta en la obra).
      { id: 'iconos', type: 'symbol', source: 'puntos', filter: ['has', 'i'],
        layout: {
          'icon-image': ['concat', ['get', 'i'], '|', p.colorPor === 'estatus' ? color : ['get', 'c']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
          'icon-size': ['interpolate', ['linear'], ['zoom'], 9, ['case', ['==', ['get', 'f'], true], 0.6, 0.24], 10, ['case', ['==', ['get', 'f'], true], 0.62, 0.27], 11, ['case', ['==', ['get', 'f'], true], 0.66, 0.33], 13, ['case', ['==', ['get', 'f'], true], 0.72, 0.45], 16, ['case', ['==', ['get', 'f'], true], 0.8, 0.6]]
        } },
      // Número de la obra (el de su fila en el listado): arriba a la derecha del pin, o junto al punto.
      { id: 'numeros', type: 'symbol', source: 'puntos', filter: ['has', 'n'],
        layout: {
          'icon-image': ['concat', 'num|', ['to-string', ['get', 'n']]], 'icon-allow-overlap': true, 'icon-ignore-placement': true,
          'icon-offset': ['interpolate', ['linear'], ['zoom'],
            9, ['case', ['has', 'i'], ['literal', [4.8, -10.3]], ['literal', [7, -7]]],
            11, ['case', ['has', 'i'], ['literal', [6.6, -14.2]], ['literal', [7, -7]]],
            13, ['case', ['has', 'i'], ['literal', [9, -19.4]], ['literal', [8, -8]]],
            16, ['case', ['has', 'i'], ['literal', [12, -25.8]], ['literal', [9, -9]]]]
        } }
    ]
  };
}

const cache = new Map<string, Promise<string | null>>();
/** Clave para no volver a dibujar el mismo mapa (obras, color, encuadre y recorte). */
export function claveMapa(p: PedidoMapa): string {
  const ids = p.obras.map((o) => o.id).sort().join('|');
  let h = 0;
  for (let i = 0; i < ids.length; i++) h = (h * 31 + ids.charCodeAt(i)) | 0;
  const contornos = (p.contornos ?? []).map((f) => String(f.properties?.cveut ?? f.id ?? '')).sort().join(',');
  return [h, p.obras.length, p.resaltar.join(','), p.recortarA ?? '', p.encuadre, p.cerca, p.colorPor, p.color, p.foco ? `${p.foco.id}@${p.foco.radio}` : '',
    p.base ?? 'gris', p.ancho ?? ANCHO, p.alto ?? ALTO, contornos, p.encuadre === 'manual' && p.manual ? p.manual.flat().map((v) => v.toFixed(5)).join(',') : '',
    p.numeros ? Object.keys(p.numeros).sort().map((k) => p.numeros![k]).join(',') : '', p.escala ?? 1].join('·');
}

/** Margen del encuadre: ninguno si se ajustó a mano (sale lo que se vio); con zoom a las obras, más arriba por el pin. */
export const paddingDe = (p: PedidoMapa): number | maplibregl.PaddingOptions =>
  p.encuadre === 'manual' && p.manual ? 0 : p.encuadre === 'obras' || p.encuadre === 'manual' ? { top: 52, right: 28, bottom: 24, left: 28 } : 28;

/** Dibuja el mapa fuera de pantalla y lo devuelve como imagen PNG (data URL); null si el navegador no lo permite. */
export function dibujarMapa(p: PedidoMapa): Promise<string | null> {
  const k = claveMapa(p);
  const hecho = cache.get(k);
  if (hecho) return hecho;
  const trabajo = (async () => {
    await prepararWorker();
    const caja = document.createElement('div');
    const w = p.ancho ?? ANCHO, h = p.alto ?? ALTO;
    caja.style.cssText = `position:fixed;left:-20000px;top:0;width:${w}px;height:${h}px;pointer-events:none;`;
    // Hoja grande: más resolución (≈170 dpi en papel), sin pasar de ~20 megapíxeles. En carta, 2× como siempre.
    const grande = (p.escala ?? 1) > 1;
    const pixelRatio = grande ? Math.max(1, Math.min((170 * p.escala!) / 104, Math.sqrt(2e7 / (w * h)))) : 2;
    document.body.appendChild(caja);
    let m: maplibregl.Map | null = null;
    try {
      m = new maplibregl.Map({
        container: caja, style: estilo(p), bounds: encuadre(p),
        // Con zoom a las obras, más margen arriba: el pin se dibuja hacia arriba de su punto.
        fitBoundsOptions: { padding: paddingDe(p) }, interactive: false,
        attributionControl: false, pixelRatio, fadeDuration: 0, maxZoom: 17, canvasContextAttributes: { preserveDrawingBuffer: true },
        ...(grande ? { maxCanvasSize: [8192, 8192] as [number, number] } : {})
      });
      const mapa = m;
      // Los pines se tiñen cuando el estilo los pide; «idle» espera a que estén.
      instalarPines(mapa);
      await new Promise<void>((res) => {
        const listo = () => res();
        const limite = setTimeout(listo, grande ? 60000 : 20000);
        mapa.once('idle', () => { clearTimeout(limite); listo(); });
      });
      // En hoja grande, la imagen va como archivo en memoria (blob): un PNG de decenas de MB como texto pesa demasiado.
      if (grande) {
        const blob = await new Promise<Blob | null>((res) => mapa.getCanvas().toBlob(res, 'image/png'));
        return blob ? URL.createObjectURL(blob) : null;
      }
      return mapa.getCanvas().toDataURL('image/png');
    } catch {
      return null;
    } finally {
      m?.remove();
      caja.remove();
    }
  })();
  cache.set(k, trabajo);
  // Si falló, que se pueda volver a intentar.
  trabajo.then((x) => { if (!x) cache.delete(k); });
  // No crece sin límite: se guardan los últimos 24 mapas (los de hoja grande, en blob, se liberan al salir).
  if (cache.size > 24) {
    const viejo = cache.keys().next().value!;
    cache.get(viejo)?.then((x) => { if (x?.startsWith('blob:')) setTimeout(() => URL.revokeObjectURL(x), 60000); });
    cache.delete(viejo);
  }
  return trabajo;
}
