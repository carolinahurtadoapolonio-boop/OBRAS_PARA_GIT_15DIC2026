// Ficha por cuadrante (26 nov 2026; el 25 nov era por sector): cada uno de los 847 cuadrantes, nombrado
// «<sector> · Cuadrante <región-número>». Internamente el tipo sigue llamándose 'sector' y el campo `sectores`.
// Antes: los 72 sectores de los cuadrantes (public/capas/sectores/cuadrantes.geojson, sale de
// Cuadrantes.geojson con scripts/obras/preparar_cuadrantes.mts). El sector de cada obra se calcula aquí, en el
// navegador, con su trazo y la misma regla que la API usa para las UT (server/obras.mts, utsDeGeometria):
//   · punto → el sector del cuadrante donde cae;
//   · línea → los sectores que recorre (~120 m o más);
//   · polígono → los sectores que cubre (se descartan roces de borde, menos del 5 %).
// Solo cuentan los sectores de la alcaldía de la obra (una línea que roza otra alcaldía no suma sus sectores).
// La capa se descarga solo al elegir «Sector» y se queda en memoria.

import { RUTA_CAPAS } from '../capas';
import { comparable, tituloDe, type Obra } from '../modelo';
import type { UtRasgo } from './utCapa';
import { claveTexto } from './opciones';

interface CuadranteCrudo { properties: { id: number; sector: string; alcaldia: string; zona: string; region: number | null; cuadrante: number | null }; geometry: GeoJSON.MultiPolygon }
/** Cuadrante con la forma de las UT del mapa pequeño: `ut` = nombre del sector, `clave` = clave del sector, `cveut` = el cuadrante. */
export type Cuadrante = UtRasgo & { properties: UtRasgo['properties'] & { zona: string; cuadrante: string } };

export function prepararCuadrantes(fs: CuadranteCrudo[]): Cuadrante[] {
  return fs.map((f) => {
    const sector = tituloDe(f.properties.sector);
    const cuadrante = [f.properties.region, f.properties.cuadrante].filter((x) => x != null).join('-');
    const nombre = `${sector} · Cuadrante ${cuadrante || f.properties.id}`;
    return {
      type: 'Feature' as const, id: f.properties.id,
      properties: {
        ut: nombre, cveut: `cuadrante-${f.properties.id}`, clave: claveTexto(nombre), alcaldia: f.properties.alcaldia,
        zona: tituloDe(f.properties.zona), cuadrante
      },
      geometry: f.geometry
    };
  });
}

let pedido: Promise<Cuadrante[]> | null = null;
/** Los 847 cuadrantes (una sola vez por sesión). */
export function cargarCuadrantes(): Promise<Cuadrante[]> {
  if (!pedido) {
    pedido = fetch(`${RUTA_CAPAS}sectores/cuadrantes.geojson`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((g: { features: CuadranteCrudo[] }) => prepararCuadrantes(g.features));
    pedido.catch(() => { pedido = null; });
  }
  return pedido;
}

/* ── Sector de cada obra ── */

type Pieza = { sector: string; alcaldia: string; anillos: number[][][][]; caja: [number, number, number, number] };
function dentroAnillo(p: number[], a: number[][]) {
  let c = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const dentroPoligono = (p: number[], poli: number[][][]) => dentroAnillo(p, poli[0]) && !poli.slice(1).some((h) => dentroAnillo(p, h));

/** Puntos de muestra del trazo: el punto; las líneas cada ~40 m; los polígonos con una malla de hasta ~400 puntos interiores. */
function muestrasDe(g: GeoJSON.Geometry): number[][] {
  const muestras: number[][] = [];
  const recorrer = (linea: number[][]) => {
    for (let i = 0; i < linea.length; i++) {
      muestras.push(linea[i]);
      const b = linea[i + 1];
      if (!b) continue;
      const pasos = Math.min(200, Math.floor(Math.hypot(b[0] - linea[i][0], b[1] - linea[i][1]) / 0.0004));
      for (let k = 1; k < pasos; k++) muestras.push([linea[i][0] + ((b[0] - linea[i][0]) * k) / pasos, linea[i][1] + ((b[1] - linea[i][1]) * k) / pasos]);
    }
  };
  const cubrir = (poli: number[][][]) => {
    const xs = poli[0].map((p) => p[0]), ys = poli[0].map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const paso = Math.max((x1 - x0) / 20, (y1 - y0) / 20, 0.00005);
    let n = 0;
    for (let x = x0 + paso / 2; x < x1; x += paso) for (let y = y0 + paso / 2; y < y1; y += paso) if (dentroPoligono([x, y], poli)) { muestras.push([x, y]); n++; }
    if (!n) recorrer(poli[0]);
  };
  const ver = (x: GeoJSON.Geometry) => {
    if (x.type === 'Point') muestras.push(x.coordinates);
    else if (x.type === 'MultiPoint') muestras.push(...x.coordinates);
    else if (x.type === 'LineString') recorrer(x.coordinates);
    else if (x.type === 'MultiLineString') x.coordinates.forEach(recorrer);
    else if (x.type === 'Polygon') cubrir(x.coordinates);
    else if (x.type === 'MultiPolygon') x.coordinates.forEach(cubrir);
    else if (x.type === 'GeometryCollection') x.geometries.forEach(ver);
  };
  ver(g);
  return muestras;
}

/** Sectores (nombre) que toca el trazo de la obra, del que más abarca al que menos; null si no tiene ubicación. */
export function sectoresDeObra(o: Obra, g: GeoJSON.Geometry | undefined, piezasDe: (alcaldia: string) => Pieza[]): string[] | null {
  const muestras = g ? muestrasDe(g) : [];
  if (!muestras.length && o.coordenadas) muestras.push(o.coordenadas);
  if (!muestras.length) return null;
  const piezas = o.alcaldias.flatMap(piezasDe);
  const cuenta = new Map<string, number>();
  let total = 0;
  for (const p of muestras) {
    const c = piezas.find((u) => p[0] >= u.caja[0] && p[0] <= u.caja[2] && p[1] >= u.caja[1] && p[1] <= u.caja[3] && u.anillos.some((poli) => dentroPoligono(p, poli)));
    if (!c) continue;
    total++;
    cuenta.set(c.sector, (cuenta.get(c.sector) ?? 0) + 1);
  }
  const esLinea = /Line/.test(g?.type ?? '') || (g?.type === 'GeometryCollection' && g.geometries.some((x) => /Line/.test(x.type)));
  return [...cuenta].sort((a, b) => b[1] - a[1]).filter(([, n], i) => i === 0 || (esLinea ? n >= 3 : n >= total * 0.05)).map(([s]) => s);
}

/** Las obras con su campo `sectores` (los que toca su trazo, solo de su alcaldía). */
export function conSectores(obras: Obra[], geometrias: Map<string, GeoJSON.Geometry>, cuadrantes: Cuadrante[]): Obra[] {
  const porAlcaldia = new Map<string, Pieza[]>();
  for (const c of cuadrantes) {
    const pts = c.geometry.coordinates.flat(2);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    const k = comparable(c.properties.alcaldia);
    const l = porAlcaldia.get(k) ?? [];
    l.push({ sector: c.properties.ut, alcaldia: c.properties.alcaldia, anillos: c.geometry.coordinates, caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] });
    porAlcaldia.set(k, l);
  }
  const piezasDe = (a: string) => porAlcaldia.get(comparable(a)) ?? [];
  return obras.map((o) => ({ ...o, sectores: sectoresDeObra(o, geometrias.get(o.id), piezasDe) }));
}

/** Borde exterior de varios polígonos (26 nov 2026): los lados que comparten dos polígonos elegidos (cuadrantes o UT
 *  vecinas) se quitan; queda solo el contorno de la selección. */
export function bordeExterior(fs: GeoJSON.Feature[]): GeoJSON.Feature {
  const k = (p: number[]) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;
  const lados = new Map<string, { a: number[]; b: number[]; n: number }>();
  const anillos = (g: GeoJSON.Geometry | null): number[][][] => !g ? [] : g.type === 'Polygon' ? g.coordinates : g.type === 'MultiPolygon' ? g.coordinates.flat() : g.type === 'GeometryCollection' ? g.geometries.flatMap(anillos) : [];
  for (const f of fs) for (const r of anillos(f.geometry)) for (let i = 0; i + 1 < r.length; i++) {
    const [a, b] = [r[i], r[i + 1]];
    if (k(a) === k(b)) continue;
    const id = k(a) < k(b) ? `${k(a)}|${k(b)}` : `${k(b)}|${k(a)}`;
    const l = lados.get(id);
    if (l) l.n++; else lados.set(id, { a, b, n: 1 });
  }
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: [...lados.values()].filter((l) => l.n === 1).map((l) => [l.a, l.b]) } };
}
