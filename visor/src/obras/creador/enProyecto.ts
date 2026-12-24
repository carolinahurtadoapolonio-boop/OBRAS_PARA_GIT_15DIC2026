// Proyecto de SIPRO (30 nov 2026): UTOPÍAS y Casa de las 3Rs con proyecto activo en SIPRO. Solo en «Crear reporte» (PDF y Excel).
// Desde el 7 dic 2026 SIPRO ya NO cambia el estatus de la obra: el estatus «En proyecto» lo calcula SICOPS (modelo de estatus
// ejecutivo) y llega en la API. De SIPRO solo salen el proyecto, su fase y su avance (bloque PROYECTO del listado).
// De dónde salen los proyectos (7 dic 2026):
//   · En vivo (con sesión): la API entrega /admin/sipro = avance, fase y estatus que calcula SIPRO (misma fórmula que la
//     tarjeta del Panorama) + las parejas SIPRO–obra que el área confirma en SICOPS (sipro_sicops_correspondencia).
//     Además siguen las parejas del corte fijo que SICOPS aún no confirma (8 Casas de las 3Rs al 7 dic), mientras su id de
//     SIPRO no esté ligado ahí a otra obra.
//   · Sin eso (sin sesión, API anterior o servidor sin el archivo): el corte fijo sipro_proyectos.json («seguras»).
//   Si el servidor tiene las parejas pero todavía no el avance de SIPRO, el avance sale del corte fijo.
//   Solo proyectos activos en SIPRO, como siempre.
import { ETAPAS_SI_HAY, ORDEN_ESTATUS, textoCapturado, type Etapa, type Obra, type ProyectoSipro } from '../modelo';
import type { SiproBase } from '../sesionAdmin';
import sipro from './sipro_proyectos.json';

const deFila = (x: { proyecto: string; estatus: string; fase: string; avance: number | null }): ProyectoSipro => ({ proyecto: x.proyecto, estatus: x.estatus, fase: x.fase, avance: x.avance });
let PROYECTOS = new Map<string, ProyectoSipro>(sipro.seguras.map((x) => [x.clave, deFila(x)]));

/** Origen de lo que se está usando, para decirlo en el creador. */
export interface FuenteSipro { vivo: boolean; corte: string | null }
let fuente: FuenteSipro = { vivo: false, corte: sipro.corteAvance };
export const fuenteSipro = (): FuenteSipro => fuente;
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
/** «Avance de SIPRO al 7 dic 2026, 16:50» (en vivo) o «… del corte fijo del 30 nov 2026, 11:26». */
export function textoFuenteSipro(f: FuenteSipro): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(f.corte ?? '');
  const cuando = m ? `${Number(m[3])} ${MESES[Number(m[2]) - 1]} ${m[1]}, ${m[4]}:${m[5]}` : (f.corte ?? 'sin fecha');
  return f.vivo ? `Avance de SIPRO al ${cuando}` : `Avance de SIPRO del corte fijo del ${cuando}`;
}

const limpiarFase = (f: string | null) => (f ?? '').replace(/^\s*fase\s*\d+\s*[:.-]?\s*/i, '').trim();
const conMayuscula = (s: string | null) => { const x = (s ?? '').trim().toLowerCase(); return x ? x.charAt(0).toUpperCase() + x.slice(1) : ''; };
const esActivo = (s: string | null | undefined) => /^activ/i.test((s ?? '').trim());

/** Pone los datos vivos de SIPRO y SICOPS. Devuelve cuántas obras quedan con proyecto. */
export function ponerSiproVivo(d: SiproBase): number {
  const fijas = new Map<number, (typeof sipro.seguras)[number]>([...sipro.porConfirmar, ...sipro.seguras].map((x) => [x.idSipro, x]));
  const porId = new Map(d.proyectos.map((p) => [Number(p.id), p]));
  const conAvance = d.proyectos.length > 0;
  const parejas = new Map<string, number>();
  for (const x of d.parejas) if (x && x.clave) parejas.set(String(x.clave).trim(), Number(x.id));
  const ligados = new Set(parejas.values());
  for (const x of sipro.seguras) if (!parejas.has(x.clave) && !ligados.has(x.idSipro)) parejas.set(x.clave, x.idSipro);
  const m = new Map<string, ProyectoSipro>();
  for (const [clave, id] of parejas) {
    const p = porId.get(id), f = fijas.get(id);
    const dato: ProyectoSipro | null = conAvance
      ? (p ? { proyecto: p.proyecto ?? f?.proyecto ?? '', estatus: conMayuscula(p.estatus), fase: limpiarFase(p.fase) || f?.fase || '', avance: p.avance } : null)
      : (f ? deFila(f) : null);
    if (dato && esActivo(dato.estatus)) m.set(clave, dato);
  }
  PROYECTOS = m;
  fuente = { vivo: conAvance, corte: conAvance ? d.corte ?? d.leidoSipro : sipro.corteAvance };
  return m.size;
}
const claveDe = (o: Obra) => (o.clave ?? '').trim();
const PROGRAMAS_SIPRO = new Set(['utopias', 'cuidados']);

/** Fase puesta a mano (pedido del usuario, 30 nov 2026): lo que ya está en obra (estatus capturado distinto de SIN INICIAR y
 *  estatus de SICOPS En obra, Terminada o Inaugurada) va en «Proyecto ejecutivo», aunque SIPRO diga otra fase o no tenga el
 *  proyecto. El avance no se inventa: el de SIPRO si lo hay; si no, sin dato. */
export const FASE_EN_OBRA = 'Proyecto ejecutivo';
const enObra = (o: Obra) => (o.etapa === 'obra' || o.etapa === 'terminada' || o.etapa === 'inaugurada') && !/^sin iniciar$/i.test(textoCapturado(o));

/** Las obras con su proyecto de SIPRO (también las que ya están en obra). El estatus no cambia: es el de SICOPS. */
export const conEnProyecto = (obras: Obra[]): Obra[] => obras.map((o) => {
  if (!PROGRAMAS_SIPRO.has(o.programa)) return o;
  const deSipro = PROYECTOS.get(claveDe(o));
  const p: ProyectoSipro | undefined = enObra(o) ? { ...(deSipro ?? { proyecto: '', estatus: '', avance: null }), fase: FASE_EN_OBRA } : deSipro;
  return p ? { ...o, sipro: p } : o;
});

/** Orden de los estatus del reporte: «En proyecto» y «En planeación» solo aparecen si hay obras así. */
export const ordenEstatus = (obras: Obra[]): Etapa[] => ORDEN_ESTATUS.filter((e) => !ETAPAS_SI_HAY.includes(e) || obras.some((o) => o.etapa === e));
