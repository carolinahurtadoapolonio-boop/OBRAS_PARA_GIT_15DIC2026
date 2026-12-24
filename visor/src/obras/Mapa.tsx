import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { BASEMAP_ATTRIBUTION, BASEMAP_SOURCES, type BasemapKind } from '../lib/basemaps';
import { CDMX_GEOJSON_BOUNDARY, CDMX_OUTSIDE_MASK_GEOJSON } from '../data/geo/cdmx_alcaldias';
import { anclaDeGeometria } from '../lib/anclaEtiqueta';
import { prepararWorker } from '../tarjetero/mapaWorker';
import { Protocol } from 'pmtiles';
import { RUTA_CAPAS, cargarCapa, type Capa, type Parte } from './capas';
import { colorPin, iconoDe, instalarPines, urlPin } from './iconos';
import { ETAPA, ETAPAS, PROGRAMAS, alcaldiaOficial, type Obra } from './modelo';

// Mapa del visor de obras: el mismo de UTOPÍAS (mapas base con fundido, límites
// de alcaldía navegables, máscara exterior y capas de Inteligencia territorial),
// con las obras dibujadas con su forma real (punto, calle o polígono) y el color
// de su programa.
//   ciudad    nombres de alcaldía para navegar; todas las obras del filtro
//   alcaldía  solo sus obras (las demás alcaldías veladas)
//   obra      la obra domina, con su forma completa a la vista

const PMTILES = new Protocol();
maplibregl.addProtocol('pmtiles', PMTILES.tile);

const MORADO = '#672c7b';
const MORADO_HONDO = '#4d1f5e';
const VIOLETA = '#d66bff';
/** Colonia elegida: opacidad del relleno y grosor del borde en reposo (al elegirla parpadea más fuerte). */
const ZONA_RELLENO = 0.2, ZONA_BORDE = 3.5;
/** Las capas de análisis van más transparentes: dan contexto sin tapar las obras. */
const TRANSPARENCIA_CAPAS = 0.42;
const FUNDIDO_MS = 1400;
type Bounds = [[number, number], [number, number]];

export interface Margen { top: number; right: number; bottom: number; left: number }

/**
 * Captura del mapa para el reporte por alcaldía (8 nov 2026): encuadra la alcaldía en el área que
 * deja libre el panel, toma esa parte del lienzo como imagen PNG y regresa la vista a donde estaba.
 * Devuelve null si el navegador no permite leer el lienzo.
 */
export const capturador: { fn: ((alcaldia: string | null) => Promise<string | null>) | null } = { fn: null };

interface Props {
  obras: Obra[];
  /** Ids de las obras que pasan el filtro. */
  visibles: Set<string>;
  geometrias: Map<string, GeoJSON.Geometry>;
  alcaldia: string | null;
  seleccion: Obra | null;
  resaltada: string | null;
  capas: Capa[];
  basemap: Exclude<BasemapKind, 'ninguno'>;
  margen: Margen;
  recentrar: number;
  /** Con qué se colorean las obras: su programa o su estatus. */
  colorPor: 'programa' | 'estatus';
  /** Colonia elegida (9 dic 2026): se dibuja su contorno y el mapa se acerca a ella. */
  zona?: GeoJSON.Geometry | null;
  onObra: (id: string) => void;
  onAlcaldia: (alcaldia: string) => void;
  onResaltar: (id: string | null) => void;
}

export function limites(coords: number[][]): Bounds {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const [x, y] of coords) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
  return [[minX, minY], [maxX, maxY]];
}
export function coordenadasDe(g: GeoJSON.Geometry): number[][] {
  switch (g.type) {
    case 'Point': return [g.coordinates];
    case 'MultiPoint': case 'LineString': return g.coordinates;
    case 'MultiLineString': case 'Polygon': return g.coordinates.flat();
    case 'MultiPolygon': return g.coordinates.flat(2);
    case 'GeometryCollection': return g.geometries.flatMap(coordenadasDe);
  }
}

const ALCALDIAS = CDMX_GEOJSON_BOUNDARY.features.map((f) => ({
  nombre: alcaldiaOficial(f.properties.name) ?? f.properties.name,
  id: f.properties.id,
  bounds: limites(f.geometry.coordinates.flat() as number[][]),
  ancla: anclaDeGeometria(f.geometry as GeoJSON.Geometry) as [number, number],
  anillos: f.geometry.coordinates as number[][][]
}));
export const CIUDAD: Bounds = limites(ALCALDIAS.flatMap((a) => a.bounds));

// ── Recorte de líneas a la alcaldía elegida (pedido del 8 nov 2026) ──
// Una vialidad que cruza varias alcaldías (Circuito Interior, ejes, Metrobús…) se dibuja, dentro de una
// alcaldía, solo con el tramo que le corresponde. Aquí es solo el dibujo; la ficha de alcaldía también cuenta
// solo el tramo dentro en km y luminarias (tramos.ts, desde el 9 nov 2026).
function dentroAnillo(p: number[], a: number[][]) {
  let c = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
export const dentroDe = (p: number[], anillos: number[][][]) => dentroAnillo(p, anillos[0]) && !anillos.slice(1).some((h) => dentroAnillo(p, h));
/** Tramos de una línea dentro del polígono (cada segmento se revisa cada ~20 m). null si no queda nada. */
export function recortarLinea(g: GeoJSON.Geometry, anillos: number[][][]): { geometria: GeoJSON.MultiLineString; ancla: [number, number] } | null {
  const lineas = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
  if (!lineas) return null;
  const tramos: number[][][] = [];
  for (const l of lineas) {
    let actual: number[][] = [];
    for (let i = 0; i < l.length; i++) {
      const a = l[i], b = l[i + 1];
      const pts = [a];
      if (b) { const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0002))); for (let k = 1; k < n; k++) pts.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]); }
      for (const p of pts) {
        if (dentroDe(p, anillos)) actual.push(p);
        else { if (actual.length > 1) tramos.push(actual); actual = []; }
      }
    }
    if (actual.length > 1) tramos.push(actual);
  }
  if (!tramos.length) return null;
  const largo = tramos.reduce((x, t) => (t.length > x.length ? t : x));
  return { geometria: { type: 'MultiLineString', coordinates: tramos }, ancla: largo[Math.floor(largo.length / 2)] as [number, number] };
}
export const ALCALDIA_POR_NOMBRE = new Map(ALCALDIAS.map((x) => [x.nombre, x]));
const DESPLAZAMIENTO: Record<string, [number, number]> = {
  Cuauhtémoc: [-2, -14],
  'Miguel Hidalgo': [-10, 6],
  'Venustiano Carranza': [16, 8],
  Azcapotzalco: [-18, 4],
  'Gustavo A. Madero': [16, -4]
};

/** Color de cada obra por su programa (propiedad «p»); la lista llega con los datos. */
const colorPrograma = () => ['match', ['get', 'p'], ...PROGRAMAS.flatMap((p) => [p.id, p.color]), '#64748b'] as unknown as maplibregl.ExpressionSpecification;
/** Por estatus (propiedad «e»): los colores reservados (verde, azul, amarillo, rojo). */
const colorEstatus = () => ['match', ['coalesce', ['get', 'e'], ''], ...ETAPAS.flatMap((e) => [e.id, e.color]), '#9ca3af'] as unknown as maplibregl.ExpressionSpecification;
const COLOR_PROGRAMA = colorPrograma();
/** Pines a nivel alcaldía (pedido del 10 nov 2026; antes se probó a 2 km): con una alcaldía u obra elegida, siempre;
 *  en la Ciudad, cuando lo visible del mapa (sin el panel) mide esto o menos de ancho, como al ver una alcaldía.
 *  Más lejos, puntos. */
const ANCHO_PINES_M = 15000;
const VISIBLE = ['boolean', ['feature-state', 'visible'], false] as unknown as maplibregl.ExpressionSpecification;
const RESALTADA = ['any', ['boolean', ['feature-state', 'resaltada'], false], ['boolean', ['feature-state', 'sel'], false]] as unknown as maplibregl.ExpressionSpecification;
const SEL = ['boolean', ['feature-state', 'sel'], false] as unknown as maplibregl.ExpressionSpecification;
const VACIO: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

const ESTILO: maplibregl.StyleSpecification = {
  version: 8,
  sources: {
    ...BASEMAP_SOURCES,
    mascara: { type: 'geojson', data: CDMX_OUTSIDE_MASK_GEOJSON as GeoJSON.FeatureCollection },
    alcaldias: { type: 'geojson', data: CDMX_GEOJSON_BOUNDARY as unknown as GeoJSON.FeatureCollection, promoteId: 'id' },
    'obras-formas': { type: 'geojson', data: VACIO, promoteId: 'id' },
    'obras-puntos': { type: 'geojson', data: VACIO, promoteId: 'id' },
    zona: { type: 'geojson', data: VACIO }
  },
  layers: [
    { id: 'fondo', type: 'background', paint: { 'background-color': '#f3eff5' } },
    { id: 'base-calles', type: 'raster', source: 'basemap-calles', paint: { 'raster-opacity': 1, 'raster-opacity-transition': { duration: FUNDIDO_MS, delay: 0 } } },
    { id: 'base-calles-etiquetas', type: 'raster', source: 'basemap-calles-labels', minzoom: 13.8, paint: { 'raster-opacity': 1, 'raster-opacity-transition': { duration: FUNDIDO_MS, delay: 0 } } },
    { id: 'base-satelite', type: 'raster', source: 'basemap-satelite', paint: { 'raster-opacity': 0, 'raster-opacity-transition': { duration: FUNDIDO_MS, delay: 0 } } },
    {
      id: 'alcaldias-relleno', type: 'fill', source: 'alcaldias',
      paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'fuera'], false], '#fbf9fc', MORADO],
        'fill-opacity': ['case', ['boolean', ['feature-state', 'fuera'], false], 0.55, ['boolean', ['feature-state', 'hover'], false], 0.13, 0.045]
      }
    },
    // Las capas de análisis se insertan aquí, debajo de límites y obras.
    { id: 'marca-areas', type: 'background', layout: { visibility: 'none' }, paint: { 'background-opacity': 0 } },
    { id: 'marca-lineas', type: 'background', layout: { visibility: 'none' }, paint: { 'background-opacity': 0 } },
    { id: 'marca-capas', type: 'background', layout: { visibility: 'none' }, paint: { 'background-opacity': 0 } },
    { id: 'mascara', type: 'fill', source: 'mascara', paint: { 'fill-color': '#fbf9fc', 'fill-opacity': 0.8 } },
    {
      id: 'alcaldias-borde', type: 'line', source: 'alcaldias', layout: { 'line-join': 'round' },
      paint: {
        'line-color': MORADO,
        'line-width': ['case', ['boolean', ['feature-state', 'sel'], false], 3.2, ['boolean', ['feature-state', 'hover'], false], 2.4, 1.2],
        'line-opacity': ['case', ['boolean', ['feature-state', 'sel'], false], 1, ['boolean', ['feature-state', 'hover'], false], 0.9, 0.5]
      }
    },
    // Colonia elegida (9 dic 2026): relleno y contorno grueso con casco blanco (se ve en calles y en satélite), debajo de las obras.
    { id: 'zona-relleno', type: 'fill', source: 'zona', paint: { 'fill-color': VIOLETA, 'fill-opacity': ZONA_RELLENO } },
    { id: 'zona-casco', type: 'line', source: 'zona', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7, 'line-opacity': 0.9 } },
    { id: 'zona-borde', type: 'line', source: 'zona', layout: { 'line-join': 'round' }, paint: { 'line-color': MORADO, 'line-width': ZONA_BORDE } },
    // Obras con forma: polígonos (Comunidad segura, Parques Alegría…) y calles (repavimentación, Camina libre).
    {
      id: 'obras-areas', type: 'fill', source: 'obras-formas', filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
      paint: { 'fill-color': COLOR_PROGRAMA, 'fill-opacity': ['case', VISIBLE, ['case', RESALTADA, 0.55, 0.32], 0] }
    },
    {
      id: 'obras-areas-borde', type: 'line', source: 'obras-formas', filter: ['in', ['geometry-type'], ['literal', ['Polygon', 'MultiPolygon']]],
      paint: { 'line-color': COLOR_PROGRAMA, 'line-width': ['case', RESALTADA, 3, 1.4], 'line-opacity': ['case', VISIBLE, 0.95, 0] }
    },
    {
      id: 'obras-lineas-casco', type: 'line', source: 'obras-formas', filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': '#ffffff', 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', RESALTADA, 6, 3.2], 16, ['case', RESALTADA, 16, 9]], 'line-opacity': ['case', VISIBLE, ['case', RESALTADA, 0.95, 0.7], 0] }
    },
    {
      id: 'obras-lineas', type: 'line', source: 'obras-formas', filter: ['in', ['geometry-type'], ['literal', ['LineString', 'MultiLineString']]],
      layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': COLOR_PROGRAMA, 'line-width': ['interpolate', ['linear'], ['zoom'], 10, ['case', RESALTADA, 4, 1.8], 16, ['case', RESALTADA, 11, 6]], 'line-opacity': ['case', VISIBLE, 1, 0] }
    },
    // De lejos, las calles y polígonos también se marcan con un punto (si no, no se verían).
    {
      id: 'obras-centros', type: 'circle', source: 'obras-puntos', filter: ['!=', ['get', 'g'], 'punto'], maxzoom: 12.2,
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 3.2, 13, 4.5],
        'circle-color': COLOR_PROGRAMA, 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1,
        'circle-opacity': ['case', VISIBLE, 0.9, 0], 'circle-stroke-opacity': ['case', VISIBLE, 0.9, 0]
      }
    },
    {
      id: 'obras-puntos', type: 'circle', source: 'obras-puntos', filter: ['==', ['get', 'g'], 'punto'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, ['case', RESALTADA, 8, 4.2], 14, ['case', RESALTADA, 10, 6.5], 17, ['case', RESALTADA, 12, 8.5]],
        'circle-color': COLOR_PROGRAMA,
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': ['case', RESALTADA, 2.6, 1.4],
        'circle-opacity': ['case', VISIBLE, 1, 0],
        'circle-stroke-opacity': ['case', VISIBLE, 1, 0]
      }
    },
    // Pines de los programas que tienen icono (iconos.ts; 10 nov 2026), con «Color: programa». El pin apunta a la obra;
    // en calles y polígonos va en su punto de referencia. Debajo, un anillo que solo se ve al resaltar o elegir la obra.
    {
      id: 'obras-iconos-anillo', type: 'circle', source: 'obras-puntos', filter: ['has', 'i'],
      paint: {
        'circle-radius': ['interpolate', ['linear'], ['zoom'], 10, 5.5, 16, 8.5], 'circle-color': '#ffffff', 'circle-opacity': 0,
        'circle-stroke-color': MORADO, 'circle-stroke-width': 3, 'circle-stroke-opacity': ['case', ['all', VISIBLE, RESALTADA, ['!', SEL]], 1, 0]
      }
    },
    {
      id: 'obras-iconos', type: 'symbol', source: 'obras-puntos', filter: ['has', 'i'],
      layout: {
        'icon-image': ['concat', ['get', 'i'], '|', ['get', 'c']], 'icon-anchor': 'bottom', 'icon-allow-overlap': true, 'icon-ignore-placement': true,
        // Más chicos a pedido del usuario (10 nov 2026): ~22 % menos que la primera versión.
        'icon-size': ['interpolate', ['linear'], ['zoom'], 9, 0.24, 10, 0.27, 11, 0.33, 13, 0.45, 16, 0.6, 18, 0.7]
      },
      // La obra elegida no va aquí: la dibuja su marcador (pin grande con su nombre, más abajo).
      paint: { 'icon-opacity': ['case', ['all', VISIBLE, ['!', SEL]], 1, 0] }
    }
  ]
};
const CAPAS_OBRA = ['obras-iconos', 'obras-puntos', 'obras-centros', 'obras-lineas', 'obras-areas'];

/** Pines sí o no. Con pines, los puntos de los programas con icono se apagan (el pin ocupa su lugar). */
function ponerPines(m: maplibregl.Map, pines: boolean) {
  for (const id of ['obras-iconos', 'obras-iconos-anillo']) m.setLayoutProperty(id, 'visibility', pines ? 'visible' : 'none');
  const conPin = (v: number) => ['case', ['all', VISIBLE, ['!', ['has', 'i']]], v, 0] as unknown as maplibregl.ExpressionSpecification;
  const opacidad = (v: number) => (pines ? conPin(v) : (['case', VISIBLE, v, 0] as unknown as maplibregl.ExpressionSpecification));
  m.setPaintProperty('obras-puntos', 'circle-opacity', opacidad(1));
  m.setPaintProperty('obras-puntos', 'circle-stroke-opacity', opacidad(1));
  m.setPaintProperty('obras-centros', 'circle-opacity', opacidad(0.9));
  m.setPaintProperty('obras-centros', 'circle-stroke-opacity', opacidad(0.9));
}

// Capas del mapa de cada capa de análisis: «capa:<id>:<parte>».
const deCapa = (id: string) => (id.startsWith('capa:') ? id.split(':')[1] : null);

/** Color por clase (propiedad «c») o color único. */
function colorDe(c: Parte): maplibregl.ExpressionSpecification | string {
  const base = c.color ?? '#3e6777';
  if (!c.clases?.length) return base;
  return ['match', ['to-string', ['get', 'c']], ...c.clases.flatMap((x) => [String(x.valor), x.color]), base] as unknown as maplibregl.ExpressionSpecification;
}
const escala = (r: unknown, f = 1.6) => ['interpolate', ['linear'], ['zoom'], 10, r, 16, typeof r === 'number' ? r * f : ['*', r, f]] as unknown as maplibregl.ExpressionSpecification;

/** Agrega (una sola vez) las capas de MapLibre que dibujan una parte (`n`) de una capa de análisis. */
function dibujar(m: maplibregl.Map, dueño: string, n: number, c: Parte & { colorLinea?: string }, fuente: string, teselas: boolean): string[] {
  const id = (parte: string) => `capa:${dueño}:${n}-${parte}`;
  const color = colorDe(c);
  const capas: maplibregl.LayerSpecification[] = [];
  const piso: Record<string, string> = {};
  const poner = (l: maplibregl.LayerSpecification, antes: string) => {
    const capa = { ...l, ...(teselas ? { 'source-layer': 'capa' } : {}), ...(c.desde && !('minzoom' in l) ? { minzoom: c.desde } : {}) } as maplibregl.LayerSpecification;
    capas.push(capa);
    piso[capa.id] = antes;
  };
  switch (c.tipo) {
    case 'poligono':
      poner({ id: id('relleno'), type: 'fill', source: fuente, paint: { 'fill-color': color, 'fill-opacity': 0 } }, 'marca-areas');
      if (c.colorLinea) {
        // Contorno sólido (p. ej. blanco en distritos) con un halo oscuro para que se lea sobre calles y satélite.
        poner({ id: id('halo'), type: 'line', source: fuente, layout: { 'line-join': 'round' }, paint: { 'line-color': '#1d0b24', 'line-width': 3.6, 'line-opacity': 0.35 } }, 'marca-lineas');
        poner({ id: id('contorno'), type: 'line', source: fuente, layout: { 'line-join': 'round' }, paint: { 'line-color': c.colorLinea, 'line-width': 1.8, 'line-opacity': 1 } }, 'marca-lineas');
      } else {
        poner({ id: id('contorno'), type: 'line', source: fuente, paint: { 'line-color': color, 'line-width': 1.3, 'line-dasharray': [2.2, 1.6], 'line-opacity': 0.9 } }, 'marca-lineas');
      }
      break;
    case 'area':
      poner({ id: id('relleno'), type: 'fill', source: fuente, paint: { 'fill-color': color, 'fill-opacity': (c.opacidad ?? 0.5) * TRANSPARENCIA_CAPAS, 'fill-outline-color': 'rgba(255,255,255,0.18)' } }, 'marca-areas');
      break;
    case 'anillo': {
      const centro: maplibregl.FilterSpecification = ['has', 'centro'];
      poner({ id: id('relleno'), type: 'fill', source: fuente, filter: ['!', centro], paint: { 'fill-color': color, 'fill-opacity': 0.22 * TRANSPARENCIA_CAPAS } }, 'marca-areas');
      poner({ id: id('contorno'), type: 'line', source: fuente, filter: ['!', centro], paint: { 'line-color': color, 'line-width': escala(2.2), 'line-opacity': 0.75 } }, 'marca-lineas');
      poner({ id: id('punto'), type: 'circle', source: fuente, filter: centro, minzoom: 12, paint: { 'circle-color': c.centro ?? '#000000', 'circle-radius': 2.4 } }, 'marca-capas');
      break;
    }
    case 'linea': {
      const ancho = c.ancho ?? 2.6;
      if (ancho >= 2.5) poner({ id: id('contorno'), type: 'line', source: fuente, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': escala(ancho + 2.4), 'line-opacity': 0.55 } }, 'marca-lineas');
      poner({ id: id('linea'), type: 'line', source: fuente, layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': color, 'line-width': escala(ancho), 'line-opacity': 0.75 } }, 'marca-lineas');
      break;
    }
    case 'icono':
      // Lejos, un punto del color de la línea; de cerca, el pictograma oficial de la estación.
      poner({ id: id('punto'), type: 'circle', source: fuente, paint: { 'circle-color': '#ffffff', 'circle-radius': escala(3), 'circle-stroke-color': '#4d1f5e', 'circle-stroke-width': 1.5 } }, 'marca-capas');
      poner({
        id: id('icono'), type: 'symbol', source: fuente, minzoom: 11,
        layout: { 'icon-image': ['get', 'i'], 'icon-size': ['interpolate', ['linear'], ['zoom'], 11, 0.13, 13, 0.19, 16, 0.3], 'icon-padding': 1, 'icon-allow-overlap': false }
      }, 'marca-capas');
      break;
    default: {
      // punto y símbolo: tamaño por clase si lo hay.
      const r = c.clases?.some((x) => x.tamano)
        ? ['match', ['to-string', ['get', 'c']], ...c.clases.flatMap((x) => [String(x.valor), x.tamano ?? 3]), 3]
        : c.tamano ?? (c.tipo === 'simbolo' ? 3.6 : 3.5);
      poner({
        id: id('punto'), type: 'circle', source: fuente,
        paint: { 'circle-color': color, 'circle-radius': escala(r, 1.5), 'circle-stroke-color': c.borde ?? (c.tipo === 'simbolo' ? '#3a2a00' : '#ffffff'), 'circle-stroke-width': c.tipo === 'simbolo' ? 1.2 : 1, 'circle-opacity': 0.75, 'circle-stroke-opacity': 0.75 }
      }, 'marca-capas');
    }
  }
  for (const l of capas) if (!m.getLayer(l.id)) m.addLayer(l, piso[l.id]);
  return capas.map((l) => l.id);
}

/** Texto al señalar un elemento con nombre (estación, línea, presa, sismo…). */
function textoDe(c: Capa, p: Record<string, unknown>): string | null {
  if (p.i && p.l) return `${p.n} · Línea ${p.l}`;
  if (c.id === 'sismos') return `Sismo de magnitud ${p.m}${p.f ? ` · ${String(p.f).slice(0, 10)}` : ''}`;
  if (c.id === 'carpetas-fgj') return `${p.k} carpetas de investigación en la celda`;
  if (p.n) return String(p.n);
  if (c.tipo === 'area' && c.clases) return `${c.nombre}: ${c.clases.find((x) => String(x.valor) === String(p.c))?.etiqueta ?? p.c}`;
  return null;
}

/** Carga los pictogramas que usa una capa de íconos antes de dibujarla. */
async function cargarIconos(m: maplibregl.Map, datos: GeoJSON.FeatureCollection) {
  const ids = [...new Set(datos.features.map((f) => f.properties?.i).filter((x): x is string => typeof x === 'string'))];
  await Promise.all(ids.map(async (i) => {
    if (m.hasImage(i)) return;
    try {
      const { data } = await m.loadImage(`${RUTA_CAPAS}${i}`);
      if (!m.hasImage(i)) m.addImage(i, data);
    } catch {
      /* sin pictograma: queda el punto */
    }
  }));
}

function cabe(m: maplibregl.Map, p: { top: number; right: number; bottom: number; left: number }) {
  const { clientWidth: w, clientHeight: h } = m.getContainer();
  const fx = Math.min(1, Math.max(0, w - 60) / Math.max(1, p.left + p.right));
  const fy = Math.min(1, Math.max(0, h - 60) / Math.max(1, p.top + p.bottom));
  return { top: p.top * fy, bottom: p.bottom * fy, left: p.left * fx, right: p.right * fx };
}

export const Mapa: React.FC<Props> = ({ obras, visibles, geometrias, alcaldia, seleccion, resaltada, capas, basemap, margen, recentrar, colorPor, zona = null, onObra, onAlcaldia, onResaltar }) => {
  const contenedor = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const [listo, setListo] = useState(false);
  const llamadas = useRef({ onObra, onAlcaldia, onResaltar });
  llamadas.current = { onObra, onAlcaldia, onResaltar };
  const nivel = seleccion ? 'obra' : alcaldia ? 'alcaldia' : 'ciudad';
  const nivelRef = useRef(nivel);
  nivelRef.current = nivel;
  const margenRef = useRef(margen);
  const zonaRef = useRef(zona);
  zonaRef.current = zona;
  margenRef.current = margen;
  /** ¿Se están pintando los pines? (alcaldía u obra elegida, o vista de ANCHO_PINES_M o menos). */
  const pinesRef = useRef(false);
  const alcaldiaRef = useRef(alcaldia);
  alcaldiaRef.current = alcaldia;
  const visiblesRef = useRef(visibles);
  visiblesRef.current = visibles;
  const titulos = useRef(new Map<string, string>());
  titulos.current = new Map(obras.map((o) => [o.id, o.titulo]));
  const rotulos = useRef(new Map<string, HTMLElement>());
  const hover = useRef<string | number | null>(null);

  const marcarHover = (id: string | number | null) => {
    const m = mapa.current;
    if (!m || id === hover.current) return;
    if (hover.current !== null) {
      m.setFeatureState({ source: 'alcaldias', id: hover.current }, { hover: false });
      rotulos.current.get(String(hover.current))?.removeAttribute('data-hover');
    }
    hover.current = id;
    if (id !== null) {
      m.setFeatureState({ source: 'alcaldias', id }, { hover: true });
      rotulos.current.get(String(id))?.setAttribute('data-hover', 'true');
    }
  };

  useEffect(() => {
    let vivo = true;
    let m: maplibregl.Map | null = null;
    prepararWorker().then(() => {
      if (!vivo || !contenedor.current) return;
      m = new maplibregl.Map({ container: contenedor.current, style: ESTILO, bounds: CIUDAD, fitBoundsOptions: { padding: 40 }, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 18.5 });
      m.touchZoomRotate.disableRotation();
      mapa.current = m;
      capturador.fn = async (nombre) => {
        // Con UT elegida (9 dic 2026), el mapa de la ficha se acerca a ella (su contorno ya está dibujado).
        const z = nombre ? zonaRef.current : null;
        const b = z ? limites(coordenadasDe(z)) : nombre ? ALCALDIA_POR_NOMBRE.get(nombre)?.bounds : CIUDAD;
        if (!m || !b) return null;
        const antes = { center: m.getCenter(), zoom: m.getZoom() };
        // La ficha PDF lleva pines aunque abarque toda la alcaldía (su leyenda lleva los iconos).
        ponerPines(m, true);
        const mg = margenRef.current;
        m.fitBounds(b, { padding: { top: mg.top + 24, right: mg.right + 24, bottom: mg.bottom + 24, left: mg.left + 24 }, duration: 0, ...(z ? { maxZoom: 16 } : {}) });
        await new Promise<void>((res) => { if (m!.loaded() && m!.areTilesLoaded()) setTimeout(res, 150); else m!.once('idle', () => res()); });
        const url = await new Promise<string | null>((res) => {
          m!.once('render', () => {
            try {
              const lienzo = m!.getCanvas();
              const r = lienzo.width / lienzo.clientWidth;
              const x = mg.left * r, y = mg.top * r, w = lienzo.width - (mg.left + mg.right) * r, h = lienzo.height - (mg.top + mg.bottom) * r;
              const c = document.createElement('canvas');
              c.width = Math.round(w); c.height = Math.round(h);
              c.getContext('2d')!.drawImage(lienzo, x, y, w, h, 0, 0, c.width, c.height);
              res(c.toDataURL('image/png'));
            } catch { res(null); }
          });
          m!.triggerRepaint();
        });
        m.jumpTo(antes);
        ponerPines(m, pinesRef.current);
        return url;
      };
      m.on('style.load', () => vivo && setListo(true));

      // La obra bajo el cursor (solo las visibles): la de encima gana.
      const obraBajo = (e: maplibregl.MapMouseEvent) =>
        m!.queryRenderedFeatures([[e.point.x - 4, e.point.y - 4], [e.point.x + 4, e.point.y + 4]], { layers: CAPAS_OBRA.filter((l) => m!.getLayer(l)) })
          .find((f) => visiblesRef.current.has(String(f.properties.id)));
      const globo = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'ut-capa-globo', offset: 12 });
      m.on('mousemove', (e) => {
        if ((e.originalEvent.target as HTMLElement | null)?.closest?.('.ut-rotulo-alcaldia')) return;
        const f = obraBajo(e);
        const id = f ? String(f.properties.id) : null;
        llamadas.current.onResaltar(id);
        if (id) globo.setLngLat(e.lngLat).setText(titulos.current.get(id) ?? '').addTo(m!);
        else globo.remove();
        const alc = f ? null : m!.queryRenderedFeatures(e.point, { layers: ['alcaldias-relleno'] })[0];
        const elegible = alc && (alcaldiaOficial(String(alc.properties.name)) ?? alc.properties.name) !== alcaldiaRef.current;
        marcarHover(elegible ? alc!.id ?? null : null);
        m!.getCanvas().style.cursor = f || elegible ? 'pointer' : '';
      });
      m.on('mouseout', (e) => {
        globo.remove();
        if ((e.originalEvent.relatedTarget as HTMLElement | null)?.closest?.('.ut-rotulo-alcaldia, .ut-panel')) return;
        marcarHover(null);
        llamadas.current.onResaltar(null);
      });
      m.on('click', (e) => {
        const f = obraBajo(e);
        globo.remove();
        if (f) return llamadas.current.onObra(String(f.properties.id));
        const alc = m!.queryRenderedFeatures(e.point, { layers: ['alcaldias-relleno'] })[0];
        if (!alc) return;
        const nombre = alcaldiaOficial(String(alc.properties.name)) ?? String(alc.properties.name);
        if (nombre !== alcaldiaRef.current) llamadas.current.onAlcaldia(nombre);
      });
    });
    return () => {
      vivo = false;
      capturador.fn = null;
      m?.remove();
      mapa.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const ro = new ResizeObserver(() => mapa.current?.resize());
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Datos: formas (líneas y polígonos) y un punto por obra. En una alcaldía, las líneas que salen de ella
  // se dibujan solo con su tramo dentro (y su marcador va a ese tramo); la obra elegida se ve completa.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const forma = (g: GeoJSON.Geometry | undefined) => (!g ? 'punto' : /Line/.test(g.type) ? 'linea' : /Polygon/.test(g.type) ? 'poligono' : 'punto');
    const anillos = alcaldia ? ALCALDIA_POR_NOMBRE.get(alcaldia)?.anillos : undefined;
    const recortes = new Map<string, ReturnType<typeof recortarLinea>>();
    if (anillos) {
      for (const o of obras) {
        const g = geometrias.get(o.id);
        if (!g || forma(g) !== 'linea' || o.id === seleccion?.id || !o.alcaldias.includes(alcaldia!)) continue;
        if (coordenadasDe(g).every((p) => dentroDe(p, anillos))) continue;
        recortes.set(o.id, recortarLinea(g, anillos));
      }
    }
    (m.getSource('obras-formas') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: obras.flatMap((o) => {
        const g = recortes.has(o.id) ? recortes.get(o.id)?.geometria : geometrias.get(o.id);
        return g && forma(g) !== 'punto' ? [{ type: 'Feature' as const, id: o.id, properties: { id: o.id, p: o.programa, e: o.etapa }, geometry: g }] : [];
      })
    });
    (m.getSource('obras-puntos') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: obras.filter((o) => o.coordenadas && !(recortes.has(o.id) && !recortes.get(o.id))).map((o) => ({
        type: 'Feature' as const, id: o.id, properties: { id: o.id, p: o.programa, e: o.etapa, g: forma(geometrias.get(o.id)), ...(iconoDe(o.programa) ? { i: iconoDe(o.programa)!, c: colorPin(o.programa) } : {}) },
        geometry: { type: 'Point' as const, coordinates: recortes.get(o.id)?.ancla ?? o.coordenadas! }
      }))
    });
  }, [listo, obras, geometrias, alcaldia, seleccion?.id]);

  // Color de las obras: por programa (los que trajeron los datos) o por estatus.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const c = colorPor === 'estatus' ? colorEstatus() : colorPrograma();
    m.setPaintProperty('obras-areas', 'fill-color', c);
    m.setPaintProperty('obras-areas-borde', 'line-color', c);
    m.setPaintProperty('obras-lineas', 'line-color', c);
    // De lejos, el punto de un programa con icono va del color de su pin (el del eje), como en la lista del panel.
    const cPunto = colorPor === 'estatus' ? c : (['case', ['has', 'c'], ['get', 'c'], c] as unknown as maplibregl.ExpressionSpecification);
    m.setPaintProperty('obras-centros', 'circle-color', cPunto);
    m.setPaintProperty('obras-puntos', 'circle-color', cPunto);
    // Los programas con icono van siempre como pin: por programa, del color de su eje (propiedad «c»);
    // por estatus, del color del estatus (semáforo).
    m.setLayoutProperty('obras-iconos', 'icon-image', ['concat', ['get', 'i'], '|', colorPor === 'estatus' ? colorEstatus() : ['get', 'c']]);
    ponerPines(m, pinesRef.current);
  }, [listo, colorPor, obras]);

  // Pines a nivel alcaldía: al elegir alcaldía u obra; en la Ciudad, se mide el ancho de lo visible (sin el panel)
  // al hacer zoom o cambiar el tamaño de la ventana.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const revisar = () => {
      const caja = m.getContainer(), mg = margenRef.current, y = caja.clientHeight / 2;
      const ancho = m.unproject([mg.left, y]).distanceTo(m.unproject([Math.max(mg.left + 1, caja.clientWidth - mg.right), y]));
      const pines = nivelRef.current !== 'ciudad' || ancho <= ANCHO_PINES_M;
      if (pines !== pinesRef.current) { pinesRef.current = pines; ponerPines(m, pines); }
    };
    revisar();
    m.on('zoom', revisar);
    m.on('resize', revisar);
    return () => { m.off('zoom', revisar); m.off('resize', revisar); };
  }, [listo, margen, nivel]);

  // Iconos de los programas (PNG de 96 × 108, a la mitad en pantalla): el mapa los pide al dibujar los pines y espera a que
  // carguen (setMissingStyleImageResolver de MapLibre 6), así no hay avisos de imagen faltante.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    instalarPines(m);
  }, [listo]);

  // Mapa base.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const sat = basemap === 'satelite';
    const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    for (const id of ['base-satelite', 'base-calles', 'base-calles-etiquetas']) m.setPaintProperty(id, 'raster-opacity-transition', { duration: reducir ? 0 : FUNDIDO_MS, delay: 0 });
    m.setPaintProperty('base-satelite', 'raster-opacity', sat ? 1 : 0);
    m.setPaintProperty('base-calles', 'raster-opacity', sat ? 0 : 1);
    m.setPaintProperty('base-calles-etiquetas', 'raster-opacity', sat ? 0 : 1);
    m.setPaintProperty('mascara', 'fill-opacity', sat ? 0.62 : 0.8);
    m.setPaintProperty('alcaldias-borde', 'line-color', sat ? VIOLETA : MORADO);
    m.setPaintProperty('alcaldias-borde', 'line-opacity', ['case', ['boolean', ['feature-state', 'sel'], false], 1, ['boolean', ['feature-state', 'hover'], false], 0.95, sat ? 0.85 : 0.5]);
    m.setPaintProperty('alcaldias-relleno', 'fill-color', ['case', ['boolean', ['feature-state', 'fuera'], false], '#fbf9fc', sat ? VIOLETA : MORADO]);
    // Sobre satélite el contorno blanco de los puntos se pierde: va oscuro.
    for (const id of ['obras-puntos', 'obras-centros']) m.setPaintProperty(id, 'circle-stroke-color', sat ? '#1d0b24' : '#ffffff');
    m.setPaintProperty('obras-lineas-casco', 'line-color', sat ? '#1d0b24' : '#ffffff');
    m.setPaintProperty('zona-borde', 'line-color', sat ? VIOLETA : MORADO);
  }, [listo, basemap]);

  // Qué obras se ven: las del filtro y, en una alcaldía, solo las suyas.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    marcarHover(null);
    for (const a of ALCALDIAS) {
      const es = a.nombre === alcaldia;
      m.setFeatureState({ source: 'alcaldias', id: a.id }, { sel: es, fuera: !!alcaldia && !es });
    }
    for (const o of obras) {
      const visible = visibles.has(o.id) && (!alcaldia || o.alcaldias.includes(alcaldia) || o.id === seleccion?.id);
      const estado = { visible, sel: o.id === seleccion?.id };
      if (o.coordenadas) m.setFeatureState({ source: 'obras-puntos', id: o.id }, estado);
      if (geometrias.has(o.id)) m.setFeatureState({ source: 'obras-formas', id: o.id }, estado);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, alcaldia, obras, visibles, seleccion?.id, geometrias]);

  // Resaltado (lista ↔ mapa).
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m || !resaltada) return;
    const o = obras.find((x) => x.id === resaltada);
    if (!o) return;
    const poner = (v: boolean) => {
      if (!mapa.current) return;
      if (o.coordenadas) m.setFeatureState({ source: 'obras-puntos', id: o.id }, { resaltada: v });
      if (geometrias.has(o.id)) m.setFeatureState({ source: 'obras-formas', id: o.id }, { resaltada: v });
    };
    poner(true);
    return () => poner(false);
  }, [listo, resaltada, obras, geometrias]);

  // Contorno de la colonia elegida.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    (m.getSource('zona') as maplibregl.GeoJSONSource | undefined)?.setData(zona ? { type: 'Feature', properties: {}, geometry: zona } : VACIO);
    if (!zona || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    // Destello al elegirla: dos pulsos de relleno y borde (≈1.6 s), mientras el mapa llega a ella; luego queda en reposo.
    let cuadro = 0;
    const inicio = performance.now(), DURA = 1600;
    const paso = (t: number) => {
      if (!mapa.current) return;
      const x = Math.min(1, (t - inicio) / DURA);
      const pulso = Math.max(0, Math.sin(x * Math.PI * 2 * 2 - Math.PI / 2) * 0.5 + 0.5) * (1 - x);
      m.setPaintProperty('zona-relleno', 'fill-opacity', ZONA_RELLENO + 0.35 * pulso);
      m.setPaintProperty('zona-borde', 'line-width', ZONA_BORDE + 4 * pulso);
      m.setPaintProperty('zona-casco', 'line-width', 7 + 4 * pulso);
      if (x < 1) cuadro = requestAnimationFrame(paso);
    };
    cuadro = requestAnimationFrame(paso);
    return () => {
      cancelAnimationFrame(cuadro);
      if (!mapa.current) return;
      m.setPaintProperty('zona-relleno', 'fill-opacity', ZONA_RELLENO);
      m.setPaintProperty('zona-borde', 'line-width', ZONA_BORDE);
      m.setPaintProperty('zona-casco', 'line-width', 7);
    };
  }, [listo, zona]);

  // Encuadre (sin padding persistente, como en UTOPÍAS).
  const margenClave = `${margen.top},${margen.right},${margen.bottom},${margen.left}`;
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    const holgura = nivel === 'ciudad' ? 28 : 48;
    const padding = { top: margen.top + holgura, right: margen.right + holgura, bottom: margen.bottom + holgura, left: margen.left + holgura };
    const g = seleccion ? geometrias.get(seleccion.id) : undefined;
    if (g && g.type !== 'Point') {
      const extra = { top: padding.top + 60, right: padding.right + 60, bottom: padding.bottom + 60, left: padding.left + 60 };
      m.fitBounds(limites(coordenadasDe(g)), { padding: cabe(m, extra), duration: 900, maxZoom: 17 });
    } else if (seleccion?.coordenadas) {
      const offset: [number, number] = [(margen.left - margen.right) / 2, (margen.top - margen.bottom) / 2];
      m.easeTo({ center: seleccion.coordenadas, zoom: 16, offset, duration: 900 });
    } else if (zona && alcaldia) {
      m.fitBounds(limites(coordenadasDe(zona)), { padding: cabe(m, padding), duration: 900, maxZoom: 15.5 });
    } else {
      const b = alcaldia ? ALCALDIA_POR_NOMBRE.get(alcaldia)?.bounds : CIUDAD;
      if (b) m.fitBounds(b, { padding: cabe(m, padding), duration: 900, maxZoom: 15 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, alcaldia, seleccion?.id, margenClave, recentrar, zona]);

  // Ciudad: el nombre de cada alcaldía es un botón (clic y teclado) sobre su territorio.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m || nivel !== 'ciudad') return;
    const conteo = new Map<string, number>();
    for (const o of obras) if (visibles.has(o.id)) for (const a of o.alcaldias) conteo.set(a, (conteo.get(a) ?? 0) + 1);
    const marcadores = ALCALDIAS.map((a) => {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'ut-rotulo-alcaldia';
      const n = conteo.get(a.nombre) ?? 0;
      el.setAttribute('aria-label', `${a.nombre}: ${n} ${n === 1 ? 'obra' : 'obras'}`);
      el.textContent = a.nombre;
      el.addEventListener('click', (ev) => {
        ev.stopPropagation();
        llamadas.current.onAlcaldia(a.nombre);
      });
      el.addEventListener('pointerenter', () => marcarHover(a.id));
      el.addEventListener('pointerleave', () => marcarHover(null));
      el.addEventListener('focus', () => marcarHover(a.id));
      el.addEventListener('blur', () => marcarHover(null));
      rotulos.current.set(String(a.id), el);
      return new maplibregl.Marker({ element: el, offset: DESPLAZAMIENTO[a.nombre] ?? [0, 0] }).setLngLat(a.ancla).addTo(m);
    });
    // Nombres de alcaldías vecinas que chocan: se corren un poco; si no caben, se atenúan.
    const area = (a: (typeof ALCALDIAS)[number]) => (a.bounds[1][0] - a.bounds[0][0]) * (a.bounds[1][1] - a.bounds[0][1]);
    const orden = [...ALCALDIAS].sort((x, y) => area(y) - area(x));
    const porId = new Map(marcadores.map((mk, k) => [String(ALCALDIAS[k].id), mk]));
    const despejar = () => {
      const puestas: { l: number; t: number; r: number; b: number }[] = [];
      const base = m.getContainer().getBoundingClientRect();
      for (const a of orden) {
        const el = rotulos.current.get(String(a.id));
        const mk = porId.get(String(a.id));
        if (!el || !mk) continue;
        el.removeAttribute('data-oculto');
        const fijo = DESPLAZAMIENTO[a.nombre] ?? [0, 0];
        const w = el.offsetWidth, h = el.offsetHeight;
        const p = m.project(a.ancla);
        const pasos: [number, number][] = [[0, 0]];
        for (const d of [0.55, 1, 1.5]) pasos.push([0, -h * d], [0, h * d], [w * 0.35 * d, 0], [-w * 0.35 * d, 0]);
        let elegido: [number, number] | null = null;
        for (const [dx, dy] of pasos) {
          const cx = p.x + fijo[0] + dx, cy = p.y + fijo[1] + dy;
          const c = { l: cx - w / 2, t: cy - h / 2, r: cx + w / 2, b: cy + h / 2 };
          const dentro = c.l >= 2 && c.t >= 2 && c.r <= base.width - 2 && c.b <= base.height - 2;
          if (dentro && !puestas.some((o) => c.l < o.r && o.l < c.r && c.t < o.b && o.t < c.b)) {
            elegido = [dx, dy];
            puestas.push(c);
            break;
          }
        }
        if (elegido) mk.setOffset([fijo[0] + Math.round(elegido[0]), fijo[1] + Math.round(elegido[1])]);
        else {
          mk.setOffset(fijo);
          el.setAttribute('data-oculto', 'true');
        }
      }
    };
    m.on('moveend', despejar);
    const primera = window.setTimeout(despejar, 80);
    return () => {
      window.clearTimeout(primera);
      m.off('moveend', despejar);
      marcadores.forEach((mk) => mk.remove());
      rotulos.current.clear();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, nivel, obras, visibles]);

  // Obra elegida: marcador dominante con su nombre. Si su programa tiene icono (12 nov 2026, pedido del usuario), el
  // marcador es su pin, más grande y al frente, apuntando a la obra (sin el punto encima); el pin chico de la capa se
  // apaga para esa obra. Con «Color: Estatus», el pin va del color del estatus, como los demás.
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m || !seleccion?.coordenadas) return;
    const icono = iconoDe(seleccion.programa);
    const el = document.createElement('div');
    el.setAttribute('aria-hidden', 'true');
    let vivo = true;
    if (icono) {
      el.className = 'ut-elegida ut-elegida-pin';
      el.innerHTML = '<i class="ut-elegida-halo"></i><img alt="" /><span></span>';
      const tono = colorPor === 'estatus' ? (seleccion.etapa ? ETAPA.get(seleccion.etapa)?.color : null) ?? '#9ca3af' : colorPin(seleccion.programa);
      urlPin(icono, tono).then(
        (u) => { if (vivo) el.querySelector('img')!.src = u; },
        () => { if (vivo) el.querySelector('img')!.replaceWith(Object.assign(document.createElement('i'), { className: 'ut-elegida-punto' })); }
      );
    } else {
      el.className = 'ut-elegida';
      el.innerHTML = '<i class="ut-elegida-halo"></i><i class="ut-elegida-punto"></i><span></span>';
    }
    el.querySelector('span')!.textContent = seleccion.titulo;
    const mk = new maplibregl.Marker({ element: el, anchor: icono ? 'bottom' : 'center' }).setLngLat(seleccion.coordenadas).addTo(m);
    return () => {
      vivo = false;
      mk.remove();
    };
  }, [listo, seleccion, colorPor]);

  // Capas de Inteligencia territorial (debajo de alcaldías y obras).
  const activas = capas.map((c) => c.id).join(',');
  useEffect(() => {
    const m = mapa.current;
    if (!listo || !m) return;
    let vivo = true;
    const rotulosCapa: { mk: maplibregl.Marker; el: HTMLElement }[] = [];
    for (const l of m.getStyle().layers) {
      const de = deCapa(l.id);
      if (de && !capas.some((c) => c.id === de)) m.setLayoutProperty(l.id, 'visibility', 'none');
    }
    const ocultarRotulos = () => {
      for (const r of rotulosCapa) r.el.style.visibility = nivelRef.current === 'ciudad' ? 'hidden' : 'visible';
    };
    const globo = new maplibregl.Popup({ closeButton: false, closeOnClick: false, className: 'ut-capa-globo', offset: 10, maxWidth: '260px' });
    const señalables = new Map<string, Capa>();
    const señalar = (e: maplibregl.MapMouseEvent) => {
      // Sobre una obra manda la obra.
      if (m.queryRenderedFeatures(e.point, { layers: CAPAS_OBRA.filter((l) => m.getLayer(l)) }).some((f) => visiblesRef.current.has(String(f.properties.id)))) return;
      const ids = [...señalables.keys()].filter((id) => m.getLayer(id));
      const f = ids.length ? m.queryRenderedFeatures(e.point, { layers: ids })[0] : undefined;
      const texto = f && textoDe(señalables.get(f.layer.id)!, f.properties ?? {});
      if (!texto) return globo.remove();
      globo.setLngLat(e.lngLat).setText(texto).addTo(m);
    };
    const salir = () => globo.remove();
    for (const c of capas) {
      if (c.estado !== 'disponible' || !c.archivo) continue;
      const partes: Parte[] = [c, ...(c.partes ?? [])];
      partes.forEach(async (parte, n) => {
        if (!parte.archivo) return;
        const fuente = `capa-${c.id}-${n}`;
        const teselas = parte.archivo.endsWith('.pmtiles');
        let datos: GeoJSON.FeatureCollection | null = null;
        try {
          if (teselas) {
            if (!m.getSource(fuente)) m.addSource(fuente, { type: 'vector', url: `pmtiles://${new URL(RUTA_CAPAS + parte.archivo, location.href).href}` });
          } else {
            datos = await cargarCapa(parte.archivo);
            if (!vivo || !mapa.current) return;
            if (!m.getSource(fuente)) m.addSource(fuente, { type: 'geojson', data: datos, tolerance: 0.5 });
            if (parte.tipo === 'icono') await cargarIconos(m, datos);
          }
        } catch (e) {
          console.error('[obras] no se pudo cargar la capa', c.id, e);
          return;
        }
        if (!vivo) return;
        for (const id of dibujar(m, c.id, n, parte, fuente, teselas)) {
          m.setLayoutProperty(id, 'visibility', 'visible');
          if (!id.endsWith('-contorno') && (parte.tipo !== 'area' || parte.clases) && parte.tipo !== 'poligono') señalables.set(id, c);
        }
        if (n === 0 && datos && c.tipo === 'poligono' && c.etiqueta) {
          const color = c.color ?? '#3e6777';
          for (const f of datos.features) {
            const valor = f.properties?.[c.etiqueta];
            const ancla = f.geometry ? (anclaDeGeometria(f.geometry) as [number, number] | null) : null;
            if (valor === undefined || !ancla) continue;
            const el = document.createElement('span');
            el.className = 'ut-capa-rotulo';
            el.style.setProperty('--c', color);
            el.textContent = `D${valor}`;
            el.title = `Distrito local ${valor}`;
            rotulosCapa.push({ mk: new maplibregl.Marker({ element: el }).setLngLat(ancla).addTo(m), el });
          }
          ocultarRotulos();
        }
      });
    }
    m.on('mousemove', señalar);
    m.on('mouseout', salir);
    return () => {
      vivo = false;
      m.off('mousemove', señalar);
      m.off('mouseout', salir);
      globo.remove();
      rotulosCapa.forEach((r) => r.mk.remove());
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, activas, nivel, alcaldia]);

  return (
    <div className="ut-mapa">
      <div ref={contenedor} className="ut-mapa-lienzo" />
      <p className="ut-atribucion">{BASEMAP_ATTRIBUTION[basemap]} · Límites: INEGI, Marco Geoestadístico 2020 · Obras: SOBSE (SIG SOBSE y SICOPS)</p>
    </div>
  );
};
