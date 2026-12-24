// Colonias (UT IECM 2024) para el buscador del panel y el desplegable de colonias de la alcaldía (9 dic 2026).
// El índice (public/capas/ut2024/indice.json, ~90 KB, sin geometría) lo escribe scripts/obras/partir_ut2024.mjs;
// la geometría de una colonia se pide solo al elegirla (la capa de su alcaldía, la misma del «Crear reporte»).

import { RUTA_CAPAS } from './capas';
import { alcaldiaOficial, claveTexto, type ColoniaFiltro } from './modelo';
import { cargarUts } from './creador/utCapa';

export interface UtIndice { nombre: string; cveut: string; alcaldia: string; clave: string; buscar: string }

let indice: Promise<UtIndice[]> | null = null;
/** Todas las UT de la Ciudad (nombre, clave IECM y alcaldía). Se descarga una vez. */
export function indiceUts(): Promise<UtIndice[]> {
  if (!indice) {
    indice = fetch(`${RUTA_CAPAS}ut2024/indice.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((l: [string, string, string][]) => l.flatMap(([nombre, cveut, alc]) => {
        const alcaldia = alcaldiaOficial(alc);
        return alcaldia ? [{ nombre, cveut, alcaldia, clave: claveTexto(nombre), buscar: `${claveTexto(nombre)} ${cveut}` }] : [];
      }));
    indice.catch(() => { indice = null; });
  }
  return indice;
}

/** Contorno de la colonia elegida (para dibujarla y encuadrarla en el mapa); null si no está en la capa. */
export async function geometriaColonia(c: ColoniaFiltro): Promise<GeoJSON.Geometry | null> {
  // Las colonias registradas no tienen polígono (no hay capa de colonias): el mapa se acerca a sus obras (App.tsx).
  if (c.tipo === 'colonia') return null;
  const uts = await cargarUts([c.alcaldia]);
  const propias = uts.filter((u) => u.properties.clave === c.clave);
  if (!propias.length) return null;
  return propias.length === 1 ? propias[0].geometry : { type: 'MultiPolygon', coordinates: propias.flatMap((u) => u.geometry.coordinates) };
}
