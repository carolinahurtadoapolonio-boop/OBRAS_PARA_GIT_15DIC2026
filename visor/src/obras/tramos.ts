// Tramo dentro de la alcaldía (pedido del 9 nov 2026): una vialidad que cruza varias alcaldías (Periférico,
// Circuito Interior, ejes…) trae registrados sus km y luminarias de toda la obra. En la ficha de una alcaldía
// se cuenta solo la parte que le corresponde: la fracción del trazo que cae dentro de ella.
//   · km: longitud registrada × fracción del trazo dentro (así, sumando las alcaldías da el total registrado);
//   · luminarias: no hay registro por alcaldía, así que se estiman en proporción al tramo.
//   En la ficha, la cifra recortada lleva «*» y al final se explica (sin «≈», pedido del 9 nov 2026).
// Solo aplica a obras de línea que tocan dos o más alcaldías; las demás cuentan completas.

// Módulo puro (sin mapa): los anillos de la alcaldía los pasa quien llama (Reporte.tsx usa ALCALDIA_POR_NOMBRE).
import type { Obra } from './modelo';

function dentroAnillo(p: number[], a: number[][]) {
  let c = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
/** Punto dentro del polígono (anillo exterior y huecos), igual que `dentroDe` de Mapa.tsx. */
const dentroDe = (p: number[], anillos: number[][][]) => dentroAnillo(p, anillos[0]) && !anillos.slice(1).some((h) => dentroAnillo(p, h));

const R = 6371008.8, RAD = Math.PI / 180;
const metros = (a: number[], b: number[]) => {
  const dLat = (b[1] - a[1]) * RAD, dLng = (b[0] - a[0]) * RAD;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
};

/** Fracción (0–1) del largo de la línea que cae dentro de los anillos; null si no es línea o no tiene largo. */
export function fraccionDentro(g: GeoJSON.Geometry, anillos: number[][][]): number | null {
  const lineas = g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : null;
  if (!lineas) return null;
  let total = 0, dentro = 0;
  for (const l of lineas) {
    for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1];
      // Cada segmento se revisa en pasos de ~20 m (como recortarLinea): cuenta el paso si su punto medio cae dentro.
      const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.0002)));
      const largo = metros(a, b) / n;
      for (let k = 0; k < n; k++) {
        const t = (k + 0.5) / n;
        total += largo;
        if (dentroDe([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], anillos)) dentro += largo;
      }
    }
  }
  return total > 0 ? dentro / total : null;
}

const cache = new Map<string, number | null>();
/** Parte de la obra que corresponde a la alcaldía (1 = toda). Solo se calcula para líneas que tocan 2+ alcaldías. */
export function parteEnAlcaldia(o: Obra, alcaldia: string, anillos: number[][][] | undefined, geometrias: Map<string, GeoJSON.Geometry>): number {
  if (o.alcaldias.length < 2) return 1;
  const k = `${o.id}@${alcaldia}`;
  if (!cache.has(k)) {
    const g = geometrias.get(o.id);
    cache.set(k, g && anillos ? fraccionDentro(g, anillos) : null);
  }
  return cache.get(k) ?? 1;
}
/** Parte de cada obra dentro de las alcaldías elegidas (la suma de sus tramos en cada una; 1 = toda). */
export function parteEnAlcaldias(alcaldias: string[], anillosDe: (a: string) => number[][][] | undefined, geometrias: Map<string, GeoJSON.Geometry>): (o: Obra) => number {
  return (x) => Math.min(1, alcaldias.reduce((t, a) => t + (x.alcaldias.includes(a) ? parteEnAlcaldia(x, a, anillosDe(a), geometrias) : 0), 0));
}
