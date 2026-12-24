// Parte server/ut_cdmx_2024.geojson (UT IECM 2024, la misma capa que usa la API para «ut2024») en un archivo
// por alcaldía, en public/capas/ut2024/<alcaldia>.geojson. Lo usa el mapa pequeño del «Crear reporte» para
// elegir UT o colonia; se carga solo la alcaldía elegida. Volver a correrlo si cambia la capa de la API.
//   node scripts/obras/partir_ut2024.mjs
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const comparable = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const slug = (s) => comparable(s).toLowerCase().replace(/ /g, '-');

const capa = JSON.parse(readFileSync(new URL('../../server/ut_cdmx_2024.geojson', import.meta.url)));
const porAlcaldia = new Map();
for (const f of capa.features) {
  const k = slug(f.properties.alcaldia);
  if (!porAlcaldia.has(k)) porAlcaldia.set(k, []);
  porAlcaldia.get(k).push({ type: 'Feature', properties: { ut: f.properties.ut, cveut: f.properties.cveut, tipo: f.properties.tipo }, geometry: f.geometry });
}
const salida = new URL('../../public/capas/ut2024/', import.meta.url);
mkdirSync(salida, { recursive: true });
for (const [k, features] of porAlcaldia) {
  writeFileSync(new URL(`${k}.geojson`, salida), JSON.stringify({ type: 'FeatureCollection', features }));
  console.log(k, features.length);
}
// 9 dic 2026: índice ligero para el buscador del visor (nombre, clave y alcaldía de cada UT, sin geometría).
const indice = capa.features.map((f) => [f.properties.ut, f.properties.cveut, f.properties.alcaldia]);
writeFileSync(new URL('indice.json', salida), JSON.stringify(indice));
console.log('indice', indice.length);
