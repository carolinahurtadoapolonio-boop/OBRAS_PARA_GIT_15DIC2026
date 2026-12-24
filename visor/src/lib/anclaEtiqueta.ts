// Punto donde se escribe el nombre de una obra dibujada como línea o polígono
// (capa de etiquetas de MapEngine). Siempre sobre su propia geometría: en una
// línea, el vértice central de su tramo más largo; en un polígono, el punto
// interior más alejado de sus bordes (búsqueda en rejilla, como polylabel).

type Pos = number[];

const largo = (linea: Pos[]) => linea.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - linea[i - 1][0], p[1] - linea[i - 1][1]) : 0), 0);

function dentro(x: number, y: number, anillos: Pos[][]): boolean {
  let adentro = false;
  for (const anillo of anillos) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [xi, yi] = anillo[i];
      const [xj, yj] = anillo[j];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) adentro = !adentro;
    }
  }
  return adentro;
}

function distanciaABordes(x: number, y: number, anillos: Pos[][]): number {
  let min = Infinity;
  for (const anillo of anillos) {
    for (let i = 0, j = anillo.length - 1; i < anillo.length; j = i++) {
      const [ax, ay] = anillo[j];
      const [bx, by] = anillo[i];
      const dx = bx - ax;
      const dy = by - ay;
      const t = dx || dy ? Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy))) : 0;
      min = Math.min(min, Math.hypot(x - (ax + t * dx), y - (ay + t * dy)));
    }
  }
  return min;
}

function centroPoligono(anillos: Pos[][]): [number, number] {
  const exterior = anillos[0];
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity];
  exterior.forEach(([x, y]) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  });
  let mejor: [number, number] = [exterior[0][0], exterior[0][1]];
  let distancia = -1;
  const PASOS = 16;
  for (let i = 0; i <= PASOS; i++) {
    for (let j = 0; j <= PASOS; j++) {
      const x = minX + ((maxX - minX) * i) / PASOS;
      const y = minY + ((maxY - minY) * j) / PASOS;
      if (!dentro(x, y, anillos)) continue;
      const d = distanciaABordes(x, y, anillos);
      if (d > distancia) {
        distancia = d;
        mejor = [x, y];
      }
    }
  }
  return mejor;
}

/** Ancla de la etiqueta de una línea o polígono; null para otras geometrías. */
export function anclaDeGeometria(geometria: GeoJSON.Geometry): [number, number] | null {
  if (geometria.type === 'LineString' || geometria.type === 'MultiLineString') {
    const partes = geometria.type === 'LineString' ? [geometria.coordinates] : geometria.coordinates;
    const tramo = partes.reduce((a, b) => (largo(b) > largo(a) ? b : a), partes[0]);
    if (!tramo?.length) return null;
    const p = tramo[Math.floor(tramo.length / 2)];
    return [p[0], p[1]];
  }
  if (geometria.type === 'Polygon' || geometria.type === 'MultiPolygon') {
    const poligonos = geometria.type === 'Polygon' ? [geometria.coordinates] : geometria.coordinates;
    // El polígono de mayor extensión (por su caja), si la obra tiene varios.
    const area = (anillos: Pos[][]) => {
      const xs = anillos[0].map((p) => p[0]);
      const ys = anillos[0].map((p) => p[1]);
      return (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
    };
    const mayor = poligonos.reduce((a, b) => (area(b) > area(a) ? b : a), poligonos[0]);
    return mayor?.[0]?.length ? centroPoligono(mayor) : null;
  }
  return null;
}
