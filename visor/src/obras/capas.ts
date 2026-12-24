// Capas de «Inteligencia territorial» (mismo catálogo y archivos que el visor de UTOPÍAS).

const BASE = import.meta.env?.BASE_URL ?? '/';
export const RUTA_DATOS = `${BASE}datos/`;
export const RUTA_CAPAS = `${BASE}capas/`;

export interface Capa {
  id: string;
  grupo: string;
  nombre: string;
  descripcion?: string;
  estado: 'disponible' | 'pendiente';
  /**
   * poligono: contorno punteado con rótulo · area: relleno por clase · linea · punto ·
   * simbolo: punto con borde · icono: pictograma por elemento (propiedad «i») ·
   * anillo: polígono con contorno grueso y un punto al centro (encharcamiento).
   */
  tipo?: 'linea' | 'poligono' | 'area' | 'punto' | 'simbolo' | 'icono' | 'anillo';
  archivo?: string;
  color?: string;
  /** Borde de los símbolos y centro de los anillos. */
  borde?: string;
  centro?: string;
  /** Simbología por clase: cada elemento trae su clase en la propiedad «c». */
  clases?: Clase[];
  opacidad?: number;
  ancho?: number;
  tamano?: number;
  /** Otras geometrías que se encienden y apagan con esta capa (p. ej. estaciones de una línea). */
  partes?: Parte[];
  /** «insignias»: clases como círculos con su valor (líneas del Metro). */
  leyenda?: 'insignias';
  /** Zoom desde el que se dibuja. */
  desde?: number;
  /** Colores propuestos: el catálogo oficial no los define todavía. */
  propuesta?: boolean;
  nota?: string;
  /** Encendida al activar su tema (por omisión, sí). */
  predeterminada?: boolean;
  /** Color del contorno (tipo «poligono»), si es distinto del de los rótulos. */
  colorLinea?: string;
  /** Propiedad cuyo valor rotula cada elemento (ej. número de distrito). */
  etiqueta?: string;
  fuente?: string;
  fecha?: string;
}

export type Parte = Pick<Capa, 'tipo' | 'archivo' | 'color' | 'borde' | 'centro' | 'clases' | 'opacidad' | 'ancho' | 'tamano' | 'desde'>;

export interface Clase {
  valor: string | number;
  etiqueta: string;
  color: string;
  /** Las clases de un mismo grupo se leen como una rampa (p. ej. margen de una coalición). */
  grupo?: string;
  tamano?: number;
  propuesta?: boolean;
}

const geojson = new Map<string, Promise<GeoJSON.FeatureCollection>>();
export function cargarCapa(archivo: string): Promise<GeoJSON.FeatureCollection> {
  if (!geojson.has(archivo)) {
    const p = fetch(`${RUTA_CAPAS}${archivo}`).then((r) => {
      if (!r.ok) throw new Error(`${archivo}: ${r.status}`);
      return r.json();
    });
    p.catch(() => geojson.delete(archivo));
    geojson.set(archivo, p);
  }
  return geojson.get(archivo)!;
}
