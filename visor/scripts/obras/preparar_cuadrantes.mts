// Cuadrantes (25 nov 2026, ~/Downloads/Proyectos_SOBSE/Cuadrantes.geojson: 847 cuadrantes en 72 sectores) → la capa que usa
// el «Crear reporte» para la ficha por sector: public/capas/sectores/cuadrantes.geojson. Se quita `geo_shp` (la misma
// geometría en texto) y `g_pnt_2`, las coordenadas van a 6 decimales (~10 cm) y la alcaldía con su nombre oficial.
// Volver a correrlo si cambia el archivo de cuadrantes:
//   node --import tsx scripts/obras/preparar_cuadrantes.mts [ruta/Cuadrantes.geojson]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { alcaldiaOficial } from '../../src/obras/modelo';

const entrada = process.argv[2] ?? new URL('../../../../Cuadrantes.geojson', import.meta.url).pathname;
const capa = JSON.parse(readFileSync(entrada, 'utf8')) as { features: { properties: Record<string, unknown>; geometry: GeoJSON.MultiPolygon }[] };
const r6 = (v: number) => Math.round(v * 1e6) / 1e6;
const sinAlcaldia = new Set<string>();
const features = capa.features.map((f, i) => {
  const p = f.properties;
  const alcaldia = alcaldiaOficial(String(p.alcaldi ?? ''));
  if (!alcaldia) sinAlcaldia.add(String(p.alcaldi));
  return {
    type: 'Feature',
    properties: {
      id: i + 1,
      sector: String(p.sector ?? '').trim(),
      alcaldia,
      zona: String(p.zona ?? '').trim(),
      region: p.no_regn ?? null,
      cuadrante: p.no_cdrn ?? null
    },
    geometry: { type: 'MultiPolygon', coordinates: f.geometry.coordinates.map((pol) => pol.map((anillo) => anillo.map(([x, y]) => [r6(x), r6(y)]))) }
  };
});
if (sinAlcaldia.size) throw new Error(`Alcaldías que no se reconocen: ${[...sinAlcaldia].join(', ')}`);
const salida = new URL('../../public/capas/sectores/', import.meta.url);
mkdirSync(salida, { recursive: true });
writeFileSync(new URL('cuadrantes.geojson', salida), JSON.stringify({ type: 'FeatureCollection', features }));
console.log('cuadrantes', features.length, 'sectores', new Set(features.map((f) => f.properties.sector)).size, 'alcaldías', new Set(features.map((f) => f.properties.alcaldia)).size);
