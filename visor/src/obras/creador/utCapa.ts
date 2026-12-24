// Unidades Territoriales IECM 2024 por alcaldía (public/capas/ut2024/, ver scripts/obras/partir_ut2024.mjs).
// Las usa el «Crear reporte»: el mapa pequeño para elegir UT o colonia y el contorno de las UT elegidas en el
// mapa impreso. Se cargan solo las alcaldías que se piden y se guardan en memoria.

import { RUTA_CAPAS } from '../capas';
import { claveTexto, comparable } from '../modelo';

export interface UtRasgo { type: 'Feature'; id: number; properties: { ut: string; cveut: string; clave: string; alcaldia: string }; geometry: GeoJSON.MultiPolygon }

const slug = (alcaldia: string) => comparable(alcaldia).toLowerCase().replace(/ /g, '-');
const cache = new Map<string, Promise<UtRasgo[]>>();
let siguiente = 1;

function deAlcaldia(alcaldia: string): Promise<UtRasgo[]> {
  const k = slug(alcaldia);
  let p = cache.get(k);
  if (!p) {
    p = fetch(`${RUTA_CAPAS}ut2024/${k}.geojson`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((g: { features: { properties: { ut: string; cveut: string }; geometry: GeoJSON.MultiPolygon }[] }) =>
        g.features.map((f) => ({ type: 'Feature' as const, id: siguiente++, properties: { ut: f.properties.ut, cveut: f.properties.cveut, clave: claveTexto(f.properties.ut), alcaldia }, geometry: f.geometry })));
    p.catch(() => cache.delete(k));
    cache.set(k, p);
  }
  return p;
}
/** UT de las alcaldías pedidas (las que no se pudieron cargar se omiten). */
export async function cargarUts(alcaldias: string[]): Promise<UtRasgo[]> {
  const r = await Promise.allSettled(alcaldias.map(deAlcaldia));
  return r.flatMap((x) => (x.status === 'fulfilled' ? x.value : []));
}
