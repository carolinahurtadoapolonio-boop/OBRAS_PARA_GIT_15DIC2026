// Mapa pequeño del paso 1 del «Crear reporte» (9 nov 2026): se elige ahí la UT (clic en su polígono), la colonia
// (clic en una obra: se marca la colonia con la que se capturó) o la obra de la ficha. Muestra solo la alcaldía
// elegida (o toda la Ciudad en la ficha de obra sin alcaldía). Lo marcado se ve con el color del reporte.

import React, { useEffect, useRef, useState } from 'react';
import * as maplibregl from 'maplibre-gl';
import { BASEMAP_SOURCES } from '../../lib/basemaps';
import { CDMX_GEOJSON_BOUNDARY, CDMX_OUTSIDE_MASK_GEOJSON } from '../../data/geo/cdmx_alcaldias';
import { prepararWorker } from '../../tarjetero/mapaWorker';
import { ALCALDIA_POR_NOMBRE, CIUDAD, limites } from '../Mapa';
import { alcaldiaOficial, formatoEntero, type Obra } from '../modelo';
import { coloniaRegDe } from './opciones';
import type { UtRasgo } from './utCapa';

type Modo = 'ut' | 'sector' | 'colonia' | 'obra';
/** UT y sector se eligen con clic en el polígono (en sector, cualquier cuadrante marca todo su sector). */
const porPoligono = (m: Modo) => m === 'ut' || m === 'sector';
interface Props {
  modo: Modo;
  alcaldias: string[];
  /** Polígonos de UT de esas alcaldías (para elegir, o de referencia en colonia). */
  uts: UtRasgo[];
  /** Obras que se pueden elegir o que dan su colonia (ya filtradas por alcaldía y demás filtros). */
  obras: Obra[];
  /** UT: cuántas obras hay en cada una (por clave). Las que no tienen obras no se pueden elegir. */
  conteo?: Map<string, number>;
  /** Claves de UT o colonia elegidas, o el id de la obra elegida. */
  elegidos: string[];
  onElegir: (clave: string) => void;
  color: string;
  /** Colonia: las que se pueden elegir (las de la alcaldía). Una obra con varias colonias marca la primera de ellas. */
  disponibles?: Set<string>;
}

const vacio: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] };

export const MapaElegir: React.FC<Props> = ({ modo, alcaldias, uts, obras, conteo, elegidos, onElegir, color, disponibles }) => {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<maplibregl.Map | null>(null);
  const [listo, setListo] = useState(false);
  const [rotulo, setRotulo] = useState<string | null>(null);
  // Lo último de las props, para los manejadores del mapa (que se registran una sola vez).
  const ultimo = useRef({ modo, onElegir, conteo, elegidos, color, uts });
  ultimo.current = { modo, onElegir, conteo, elegidos, color, uts };

  useEffect(() => {
    let vivo = true;
    let m: maplibregl.Map | null = null;
    (async () => {
      await prepararWorker();
      if (!vivo || !caja.current) return;
      m = new maplibregl.Map({
        container: caja.current, bounds: CIUDAD, fitBoundsOptions: { padding: 16 }, attributionControl: false, dragRotate: false, pitchWithRotate: false, maxZoom: 17,
        style: {
          version: 8,
          sources: {
            'basemap-calles': BASEMAP_SOURCES['basemap-calles'],
            mascara: { type: 'geojson', data: CDMX_OUTSIDE_MASK_GEOJSON as GeoJSON.FeatureCollection },
            alcaldias: { type: 'geojson', data: vacio },
            uts: { type: 'geojson', data: vacio },
            obras: { type: 'geojson', data: vacio },
            pulso: { type: 'geojson', data: vacio },
            onda: { type: 'geojson', data: vacio }
          },
          layers: [
            { id: 'fondo', type: 'background', paint: { 'background-color': '#f3eff5' } },
            { id: 'base', type: 'raster', source: 'basemap-calles', paint: { 'raster-opacity': 0.85 } },
            { id: 'mascara', type: 'fill', source: 'mascara', paint: { 'fill-color': '#fbf9fc', 'fill-opacity': 0.85 } },
            { id: 'velo', type: 'fill', source: 'alcaldias', filter: ['==', ['get', 'fuera'], true], paint: { 'fill-color': '#fbf9fc', 'fill-opacity': 0.7 } },
            { id: 'ut-relleno', type: 'fill', source: 'uts', paint: { 'fill-color': '#672c7b', 'fill-opacity': 0 } },
            { id: 'ut-borde', type: 'line', source: 'uts', paint: { 'line-color': '#7a6a84', 'line-width': 0.6, 'line-opacity': 0.7 } },
            { id: 'alc-borde', type: 'line', source: 'alcaldias', paint: { 'line-color': '#672c7b', 'line-width': ['case', ['==', ['get', 'fuera'], true], 0.6, 2], 'line-opacity': ['case', ['==', ['get', 'fuera'], true], 0.4, 1] } },
            { id: 'pulso-relleno', type: 'fill', source: 'pulso', paint: { 'fill-color': '#672c7b', 'fill-opacity': 0 } },
            { id: 'pulso-borde', type: 'line', source: 'pulso', paint: { 'line-color': '#672c7b', 'line-width': 0, 'line-opacity': 0 } },
            { id: 'obras', type: 'circle', source: 'obras', paint: { 'circle-radius': 3.6, 'circle-color': '#8b8194', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 } },
            { id: 'onda', type: 'circle', source: 'onda', paint: { 'circle-radius': 0, 'circle-color': '#672c7b', 'circle-opacity': 0, 'circle-stroke-color': '#672c7b', 'circle-stroke-width': 2, 'circle-stroke-opacity': 0 } }
          ]
        }
      });
      mapa.current = m;
      // Al marcar (o quitar) una UT o colonia: una onda en el punto del clic y, si hay polígono con ese nombre
      // (las colonias se buscan entre las UT 2024 por nombre), un destello del polígono (10 nov 2026).
      let cuadro = 0;
      const animar = (mm: maplibregl.Map, clave: string, marca: boolean, punto: [number, number]) => {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const c = marca ? ultimo.current.color : '#8b8194';
        const poligonos = marca ? ultimo.current.uts.filter((u) => u.properties.clave === clave) : [];
        (mm.getSource('pulso') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: poligonos as GeoJSON.Feature[] });
        (mm.getSource('onda') as maplibregl.GeoJSONSource).setData({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: punto } }] });
        for (const [capa, prop] of [['pulso-relleno', 'fill-color'], ['pulso-borde', 'line-color'], ['onda', 'circle-color'], ['onda', 'circle-stroke-color']] as const) mm.setPaintProperty(capa, prop, c);
        cancelAnimationFrame(cuadro);
        const inicio = performance.now(), dura = 700;
        const paso = (ahora: number) => {
          if (!mapa.current) return;
          const t = Math.min(1, (ahora - inicio) / dura);
          const sal = 1 - (1 - t) ** 3; // ease-out
          mm.setPaintProperty('onda', 'circle-radius', 5 + 26 * sal);
          mm.setPaintProperty('onda', 'circle-opacity', 0.28 * (1 - t));
          mm.setPaintProperty('onda', 'circle-stroke-opacity', 0.9 * (1 - t));
          mm.setPaintProperty('pulso-relleno', 'fill-opacity', 0.6 * (1 - sal));
          mm.setPaintProperty('pulso-borde', 'line-width', 1 + 4 * (1 - sal));
          mm.setPaintProperty('pulso-borde', 'line-opacity', 1 - t);
          if (t < 1) cuadro = requestAnimationFrame(paso);
        };
        cuadro = requestAnimationFrame(paso);
      };
      m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      m.on('load', () => vivo && setListo(true));
      const capaClic = () => (porPoligono(ultimo.current.modo) ? 'ut-relleno' : 'obras');
      // En sector se resaltan todos los cuadrantes del sector.
      let hover: (number | string)[] = [];
      const quitarHover = () => {
        if (m?.getSource('uts')) for (const id of hover) m.setFeatureState({ source: 'uts', id }, { hover: false });
        hover = [];
      };
      m.on('mousemove', (e) => {
        const mm = m!;
        const f = mm.queryRenderedFeatures(e.point, { layers: [capaClic()] })[0];
        quitarHover();
        if (!f) { mm.getCanvas().style.cursor = ''; setRotulo(null); return; }
        const p = f.properties as Record<string, string | number>;
        if (porPoligono(ultimo.current.modo)) {
          hover = ultimo.current.modo === 'sector' ? ultimo.current.uts.filter((u) => u.properties.clave === p.clave).map((u) => u.id) : f.id != null ? [f.id] : [];
          for (const id of hover) mm.setFeatureState({ source: 'uts', id }, { hover: true });
          const n = Number(p.n ?? 0);
          mm.getCanvas().style.cursor = n ? 'pointer' : 'not-allowed';
          const que = p.nombre;
          setRotulo(`${que} · ${n ? `${formatoEntero(n)} ${n === 1 ? 'obra' : 'obras'}` : 'sin obras'}`);
        } else {
          mm.getCanvas().style.cursor = 'pointer';
          setRotulo(ultimo.current.modo === 'colonia' ? `${p.colonia} · ${p.titulo}` : String(p.titulo));
        }
      });
      m.on('mouseout', () => { quitarHover(); setRotulo(null); });
      m.on('click', (e) => {
        const f = m!.queryRenderedFeatures(e.point, { layers: [capaClic()] })[0];
        if (!f) return;
        const p = f.properties as Record<string, string | number>;
        if (porPoligono(ultimo.current.modo) && !Number(p.n ?? 0)) return;
        const clave = String(p.clave);
        animar(m!, clave, !ultimo.current.elegidos.includes(clave), [e.lngLat.lng, e.lngLat.lat]);
        ultimo.current.onElegir(clave);
      });
    })();
    return () => { vivo = false; m?.remove(); mapa.current = null; };
  }, []);

  // Alcaldías: la(s) elegida(s) con borde fuerte; las demás veladas. Encuadre a ellas.
  const alcClave = alcaldias.join('|');
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const sel = new Set(alcaldias);
    (m.getSource('alcaldias') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: CDMX_GEOJSON_BOUNDARY.features.map((f) => ({ type: 'Feature', properties: { fuera: sel.size > 0 && !sel.has(alcaldiaOficial(f.properties.name) ?? f.properties.name) }, geometry: f.geometry as GeoJSON.Geometry }))
    });
    const b = alcaldias.map((a) => ALCALDIA_POR_NOMBRE.get(a)?.bounds).filter((x): x is [[number, number], [number, number]] => !!x);
    m.fitBounds(b.length ? limites(b.flat()) : CIUDAD, { padding: 16, duration: 0 });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, alcClave]);

  // UT: con su número de obras y si está elegida.
  const elegidosClave = elegidos.join('|');
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const sel = new Set(elegidos);
    (m.getSource('uts') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: uts.map((u) => ({ ...u, properties: { clave: u.properties.clave, nombre: u.properties.ut, cuadrante: 'cuadrante' in u.properties ? (u.properties as { cuadrante?: string }).cuadrante : null, n: conteo?.get(u.properties.clave) ?? 0, sel: sel.has(u.properties.clave) } }))
    });
    const esUt = porPoligono(modo);
    m.setPaintProperty('ut-relleno', 'fill-color', ['case', ['==', ['get', 'sel'], true], color, ['>', ['get', 'n'], 0], color, '#9a90a2']);
    m.setPaintProperty('ut-relleno', 'fill-opacity', esUt
      ? ['case', ['==', ['get', 'sel'], true], 0.55, ['boolean', ['feature-state', 'hover'], false], 0.3, ['>', ['get', 'n'], 0], 0.12, 0.03]
      // Colonia: la colonia marcada se ve rellena si hay una UT con su nombre.
      : ['case', ['==', ['get', 'sel'], true], 0.4, 0]);
    m.setPaintProperty('ut-borde', 'line-color', ['case', ['==', ['get', 'sel'], true], color, '#7a6a84']);
    m.setPaintProperty('ut-borde', 'line-width', ['case', ['==', ['get', 'sel'], true], 2, 0.6]);
    m.setPaintProperty('ut-borde', 'line-opacity', ['case', ['==', ['get', 'sel'], true], 0.95, esUt ? 0.8 : 0.35]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, uts, conteo, elegidosClave, modo, color]);

  // Obras: en UT son referencia; en colonia y obra se eligen con clic.
  useEffect(() => {
    const m = mapa.current;
    if (!m || !listo) return;
    const sel = new Set(elegidos);
    (m.getSource('obras') as maplibregl.GeoJSONSource).setData({
      type: 'FeatureCollection',
      features: obras.filter((o) => o.coordenadas).map((o) => {
        const cols = coloniaRegDe(o);
        const col = cols.find((c) => !disponibles || disponibles.has(c.clave)) ?? cols[0];
        const clave = modo === 'obra' ? o.id : col.clave;
        return { type: 'Feature', properties: { clave, titulo: o.titulo, colonia: col.nombre, sel: sel.has(clave) }, geometry: { type: 'Point', coordinates: o.coordenadas! } };
      })
    });
    const elegible = !porPoligono(modo);
    m.setPaintProperty('obras', 'circle-color', ['case', ['==', ['get', 'sel'], true], color, elegible ? '#8b8194' : '#a59bab']);
    m.setPaintProperty('obras', 'circle-radius', ['case', ['==', ['get', 'sel'], true], modo === 'obra' ? 8 : 5.5, elegible ? 4 : 2.6]);
    m.setPaintProperty('obras', 'circle-stroke-width', ['case', ['==', ['get', 'sel'], true], 2, 1]);
    // La obra elegida (o las de las colonias elegidas) encima de las demás.
    m.setLayoutProperty('obras', 'circle-sort-key', ['case', ['==', ['get', 'sel'], true], 1, 0]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listo, obras, elegidosClave, modo, color, disponibles]);

  const ayuda = modo === 'ut' ? 'Clic en una UT para marcarla o quitarla. Las grises no tienen obras.' : modo === 'sector' ? 'Clic en un cuadrante para marcarlo o quitarlo. Los grises no tienen obras.' : modo === 'colonia' ? 'Clic en una obra para marcar o quitar la colonia con la que se capturó.' : 'Clic en una obra para elegirla.';
  return (
    <figure className="cr-mapa-elegir">
      <div ref={caja} className="cr-mapa-elegir-lienzo" />
      <figcaption>{rotulo ?? ayuda}</figcaption>
    </figure>
  );
};
