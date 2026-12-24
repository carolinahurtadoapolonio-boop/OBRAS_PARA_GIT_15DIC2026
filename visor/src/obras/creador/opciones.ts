// «Crear reporte» del visor de Obras (9 nov 2026): el reporte completo y configurable, aparte de la
// ficha rápida (botón «Reporte», Reporte.tsx). Toma como modelo el «Crear reporte» del SIG SOBSE
// (módulo de predios: src/utils/pdf/obras/opcionesReporte.ts) adaptado a los datos del visor.
// Módulo puro (sin React): lo usan la pantalla, la ficha, el Excel y las pruebas.
//
// Reglas que se conservan:
//   · una obra entra solo si pasa todos los filtros a la vez; sin marcar = entran todas
//     (Programas es la excepción: arrancan marcados y desmarcar quita);
//   · «Otras acciones» (programas fuera de los ejes) no entran al total; arrancan desmarcadas; prendidas, las que tienen DG salen en su DG;
//   · una obra cuenta en cada alcaldía que toca; en el listado va bajo la alcaldía elegida;
//   · nunca se inventa un dato: lo que falta se dice («Sin dato», «Sin colonia», «sin monto registrado»).

import { ligarComentario, type Liga } from './ligarComentario';
import { EJES, ETAPA, OTRAS, PROGRAMA, dgDe, esOtraAccion, lugarDe, porDefinir, porDg, type Etapa, type Obra, type PorDefinir, claveTexto, separarColonias } from '../modelo';

/* ── Tipo de ficha: cambia los filtros, las hojas, los formatos y los textos ─ */

export type TipoFicha = 'ciudad' | 'alcaldia' | 'programa' | 'ut' | 'sector' | 'colonia' | 'obra';
export const TIPOS: { id: TipoFicha; nombre: string; ficha: string; nota: string }[] = [
  // Toda la Ciudad (13 nov 2026): todas las obras, sin elegir alcaldía; con las metas «por definir», como el número del visor.
  { id: 'ciudad', nombre: 'Toda la Ciudad', ficha: 'Ficha de la Ciudad', nota: 'Todas las obras de la Ciudad de México, sin elegir alcaldía. Puedes acotar por año, estatus, Dirección General o programa' },
  { id: 'alcaldia', nombre: 'Alcaldía', ficha: 'Ficha de alcaldía', nota: 'Las obras de una o varias alcaldías' },
  { id: 'programa', nombre: 'Programa', ficha: 'Ficha de programa', nota: 'Uno o varios programas, en toda la Ciudad o en las alcaldías que elijas' },
  { id: 'ut', nombre: 'UT', ficha: 'Ficha de Unidad Territorial', nota: 'Obras cuyo trazo cae en la Unidad Territorial (IECM 2024), por su ubicación' },
  // Sector (25 nov 2026): los 72 sectores de la capa de cuadrantes; la obra entra por su trazo, como en UT.
  { id: 'sector', nombre: 'Cuadrante', ficha: 'Ficha de cuadrante', nota: 'Obras cuyo trazo cae en el cuadrante, por su ubicación' },
  { id: 'colonia', nombre: 'Colonia', ficha: 'Ficha de colonia', nota: 'Obras por la colonia que capturó el área en SIG SOBSE o SICOPS' },
  { id: 'obra', nombre: 'Obra', ficha: 'Ficha de obra', nota: 'Una obra: datos y avance, información general, alcances y obras cercanas' }
];
export const fichaDe = (t: TipoFicha) => TIPOS.find((x) => x.id === t)!.ficha;

/* ── Filtros: qué obras entran ───────────────────────────────────────────── */

export interface FiltroReporte {
  /** Alcaldías (nombre oficial). Vacío = todas. Entra la obra que toca alguna. */
  alcaldias: string[];
  /** Unidades Territoriales IECM 2024 que toca el trazo (clave de texto; `SIN_UT` = sin ubicación). Vacío = todas. */
  uts: string[];
  /** Sectores de los cuadrantes que toca el trazo (clave de texto; `SIN_SECTOR` = sin ubicación). Vacío = todos. */
  sectores: string[];
  /** Colonias capturadas en la base (clave de texto; `SIN_COLONIA` = sin colonia registrada). Vacío = todas. */
  coloniasReg: string[];
  /** Ejes 1–7; 0 = «Otras acciones». Vacío = todos. */
  ejes: number[];
  /** Vacío = todos, también las obras sin año. */
  anios: number[];
  /** Vacío = todos los estatus. */
  etapas: Etapa[];
  /** Direcciones Generales (clave: DGCOP, ILIFE…). Vacío = todas, también las obras sin DG (13 nov 2026). */
  dgs: string[];
  /** Programas DESMARCADOS (en las fichas territoriales arrancan todos marcados salvo «Otras acciones»;
   *  en la de programa arrancan desmarcados y se eligen). */
  programasFuera: string[];
  /** Obras quitadas una por una (id). */
  quitadas: string[];
  /** Ficha de obra: la obra elegida (id). */
  obra: string | null;
  /** Solo las obras sin alcances de obra registrados (7 dic 2026), para saber cuáles faltan. Sin el campo = todas. */
  sinAlcances?: boolean;
}
export type ClaveFiltro = 'alcaldias' | 'uts' | 'sectores' | 'coloniasReg' | 'ejes' | 'anios' | 'etapas' | 'dgs' | 'programas' | 'quitadas' | 'alcances';

export interface Desde { alcaldia?: string | null; etapas?: Etapa[]; anios?: number[]; dgs?: string[]; programas?: string[]; obra?: string | null }
/** Filtro inicial de cada tipo, con lo que se ve en el visor al abrir (estatus, años, programas, alcaldía u obra). */
export function filtroInicial(obras: Obra[], tipo: TipoFicha = 'alcaldia', desde: Desde = {}): FiltroReporte {
  const todos = [...new Set(obras.map((o) => o.programa))];
  const elegidos = desde.programas?.length ? new Set(desde.programas) : null;
  return {
    alcaldias: desde.alcaldia ? [desde.alcaldia] : [],
    uts: [], sectores: [], coloniasReg: [], ejes: [],
    anios: [...(desde.anios ?? [])],
    etapas: [...(desde.etapas ?? [])],
    dgs: [...(desde.dgs ?? [])],
    // Programa: solo los elegidos en el visor (o ninguno, para elegir). Los demás tipos: todos menos «Otras acciones».
    programasFuera: todos.filter((p) => (elegidos ? !elegidos.has(p) : tipo === 'programa' ? true : esOtraAccion({ programa: p }))),
    quitadas: [],
    obra: desde.obra ?? null,
    sinAlcances: false
  };
}
/** Qué falta elegir para que la ficha tenga sentido (null = lista). */
export function faltaElegir(tipo: TipoFicha, f: FiltroReporte, programasPresentes: string[]): string | null {
  if (tipo === 'obra' && !f.obra) return 'Elige la obra en el paso 1.';
  if (tipo === 'alcaldia' && !f.alcaldias.length) return 'Elige una o varias alcaldías en el paso 1.';
  if ((tipo === 'ut' || tipo === 'sector' || tipo === 'colonia') && !f.alcaldias.length) return 'Elige primero la alcaldía en el paso 1.';
  if (tipo === 'ut' && !f.uts.length) return 'Ahora elige una o varias Unidades Territoriales (en la lista o en el mapa).';
  if (tipo === 'sector' && !f.sectores.length) return 'Ahora elige uno o varios cuadrantes (en la lista o en el mapa).';
  if (tipo === 'colonia' && !f.coloniasReg.length) return 'Ahora elige una o varias colonias (en la lista o en el mapa).';
  if (tipo === 'programa' && programasPresentes.every((p) => f.programasFuera.includes(p))) return 'Elige uno o varios programas en el paso 1.';
  return null;
}

/** Eje de una obra para el filtro (0 = Otras acciones). */
export const ejeDe = (o: Obra) => lugarDe(o.programa).eje?.n ?? 0;

/* Territorio: UT 2024 por ubicación (lo que trae la API en ut2024) y colonia tal como se capturó. */
export const SIN_COLONIA = '__sin_colonia__';
export const SIN_UT = '__sin_ut__';
export const SIN_SECTOR = '__sin_sector__';
// 9 dic 2026: claveTexto y separarColonias viven en modelo.ts (también las usa el buscador del visor).
export { claveTexto, separarColonias };
const unicos = (lista: string[]) => { const m = new Map<string, string>(); for (const n of lista) { const k = claveTexto(n); if (k && !m.has(k)) m.set(k, n); } return [...m].map(([clave, nombre]) => ({ clave, nombre })); };
/** Colonia que se muestra (columna «Colonia (UT)»): sus UT 2024 o, sin ubicación, la colonia registrada. */
export function coloniasDe(o: Obra): { clave: string; nombre: string }[] {
  const l = unicos(o.uts?.length ? o.uts : separarColonias(o.coloniaRegistrada));
  return l.length ? l : [{ clave: SIN_COLONIA, nombre: 'Sin colonia' }];
}
/** UT 2024 por ubicación (sin ubicación: «Sin ubicación»). */
export function utsDe(o: Obra): { clave: string; nombre: string }[] {
  const l = unicos(o.uts ?? []);
  return l.length ? l : [{ clave: SIN_UT, nombre: 'Sin ubicación' }];
}
/** Sectores por ubicación (25 nov 2026; sin ubicación o sin calcular: «Sin ubicación»). */
export function sectoresDe(o: Obra): { clave: string; nombre: string }[] {
  const l = unicos(o.sectores ?? []);
  return l.length ? l : [{ clave: SIN_SECTOR, nombre: 'Sin ubicación' }];
}
/** Colonia capturada en la base (sin colonia: «Sin colonia registrada»). */
export function coloniaRegDe(o: Obra): { clave: string; nombre: string }[] {
  const l = unicos(separarColonias(o.coloniaRegistrada));
  return l.length ? l : [{ clave: SIN_COLONIA, nombre: 'Sin colonia registrada' }];
}

/** ¿Pasa la obra el filtro? `excepto` ignora un filtro (para contar las opciones de ese mismo filtro). */
export function pasa(o: Obra, f: FiltroReporte, excepto?: ClaveFiltro): boolean {
  if (excepto !== 'alcaldias' && f.alcaldias.length && !o.alcaldias.some((a) => f.alcaldias.includes(a))) return false;
  if (excepto !== 'uts' && f.uts.length && !utsDe(o).some((c) => f.uts.includes(c.clave))) return false;
  if (excepto !== 'sectores' && f.sectores?.length && !sectoresDe(o).some((c) => f.sectores.includes(c.clave))) return false;
  if (excepto !== 'coloniasReg' && f.coloniasReg.length && !coloniaRegDe(o).some((c) => f.coloniasReg.includes(c.clave))) return false;
  if (excepto !== 'ejes' && f.ejes.length && !f.ejes.includes(ejeDe(o))) return false;
  if (excepto !== 'anios' && f.anios.length && (o.anio == null || !f.anios.includes(o.anio))) return false;
  if (excepto !== 'etapas' && f.etapas.length && (!o.etapa || !f.etapas.includes(o.etapa))) return false;
  if (excepto !== 'dgs' && f.dgs.length && (!o.dg || !f.dgs.includes(o.dg))) return false;
  if (excepto !== 'programas' && f.programasFuera.includes(o.programa)) return false;
  if (excepto !== 'quitadas' && f.quitadas.includes(o.id)) return false;
  if (excepto !== 'alcances' && f.sinAlcances && o.alcances.length) return false;
  return true;
}
export const filtrar = (obras: Obra[], f: FiltroReporte) => obras.filter((o) => pasa(o, f));
/** Las obras de la ficha: la obra elegida (ficha de obra) o las que pasan los filtros. */
export function obrasDeFicha(tipo: TipoFicha, obras: Obra[], f: FiltroReporte): Obra[] {
  if (tipo === 'obra') return obras.filter((o) => o.id === f.obra);
  if (faltaElegir(tipo, f, [...new Set(obras.map((o) => o.programa))])) return [];
  return filtrar(obras, f);
}

/** Cuántas obras hay de cada valor de un filtro, respetando los DEMÁS filtros (no el propio). */
export function contarPor<K extends string | number>(obras: Obra[], f: FiltroReporte, clave: ClaveFiltro, valores: (o: Obra) => K[]): Map<K, number> {
  const c = new Map<K, number>();
  for (const o of obras) if (pasa(o, f, clave)) for (const v of new Set(valores(o))) c.set(v, (c.get(v) ?? 0) + 1);
  return c;
}

/** UT o colonias que se pueden elegir: las de las obras de las alcaldías elegidas (o de toda la Ciudad). */
/** UT o colonias para elegir, con cuántas obras tiene cada una.
 *  `capa`: clave de UT → alcaldía, de la capa UT 2024 de las alcaldías elegidas (10 nov 2026). Con ella:
 *  · UT: solo las que están en esas alcaldías (una obra de línea que pasa por Coyoacán también toca UT de Benito Juárez
 *    o Iztapalapa; esas no se listan) y cada una con su alcaldía de la capa;
 *  · colonias: de las obras que tocan otras alcaldías, solo las que llevan nombre de una UT de las elegidas
 *    (las demás son de la otra alcaldía); las de obras que caen solo en las elegidas van todas. */
export function territoriosDisponibles(obras: Obra[], f: FiltroReporte, cual: 'uts' | 'sectores' | 'coloniasReg', capa?: Map<string, string>): { clave: string; nombre: string; n: number; alcaldia: string }[] {
  const de = cual === 'uts' ? utsDe : cual === 'sectores' ? sectoresDe : coloniaRegDe;
  const conCapa = !!capa?.size && f.alcaldias.length > 0;
  const nombres = new Map<string, { nombre: string; alcaldias: Set<string> }>();
  for (const o of obras) {
    if (f.alcaldias.length && !o.alcaldias.some((a) => f.alcaldias.includes(a))) continue;
    const soloElegidas = o.alcaldias.every((a) => f.alcaldias.includes(a));
    for (const c of de(o)) {
      const enCapa = capa?.get(c.clave);
      if (conCapa && !c.clave.startsWith('__')) {
        if ((cual === 'uts' || cual === 'sectores') && !enCapa) continue;
        if (cual === 'coloniasReg' && !soloElegidas && !enCapa) continue;
      }
      const x = nombres.get(c.clave) ?? { nombre: c.nombre, alcaldias: new Set<string>() };
      const alc = enCapa ?? (soloElegidas || !f.alcaldias.length ? o.alcaldias[0] : o.alcaldias.find((a) => f.alcaldias.includes(a)));
      if (alc) x.alcaldias.add(alc);
      nombres.set(c.clave, x);
    }
  }
  const n = contarPor(obras, f, cual, (o) => de(o).map((c) => c.clave));
  return [...nombres].map(([clave, x]) => ({ clave, nombre: x.nombre, n: n.get(clave) ?? 0, alcaldia: [...x.alcaldias].sort().join(', ') }))
    .sort((a, b) => Number(a.clave.startsWith('__')) - Number(b.clave.startsWith('__')) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
}
/** Al cambiar de alcaldía, las UT o colonias que ya no están en la lista se sueltan (nada queda filtrado sin verse). */
export function soltarColonias(obras: Obra[], f: FiltroReporte): FiltroReporte {
  let g = f;
  for (const cual of ['uts', 'sectores', 'coloniasReg'] as const) {
    if (!g[cual]?.length) continue;
    // Sectores aún sin calcular (se calculan al cargar la capa de cuadrantes): no se suelta nada.
    if (cual === 'sectores' && !obras.some((o) => o.sectores !== undefined)) continue;
    const hay = new Set(territoriosDisponibles(obras, g, cual).map((c) => c.clave));
    const quedan = g[cual].filter((c) => hay.has(c));
    if (quedan.length !== g[cual].length) g = { ...g, [cual]: quedan };
  }
  return g;
}

/* ── Ficha de obra: obras cercanas ───────────────────────────────────────── */

/** Distancia en metros entre dos puntos [lng, lat] (fórmula del haversine). */
export function distanciaM(a: [number, number], b: [number, number]): number {
  const r = Math.PI / 180, R = 6371008.8;
  const dLat = (b[1] - a[1]) * r, dLng = (b[0] - a[0]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
/** Obras a menos de `radio` metros del punto de referencia de la obra (en línea recta, entre puntos de referencia).
 *  Radio 0 = análisis sin búfer (23 nov 2026): solo la obra, ninguna cercana. */
export function cercanas(obra: Obra, todas: Obra[], radio: number, mismoPrograma = false): { obra: Obra; m: number }[] {
  if (!obra.coordenadas || !(radio > 0)) return [];
  return todas
    .filter((o) => o.id !== obra.id && o.coordenadas && !(obra.pueblo && o.pueblo?.clave === obra.pueblo.clave) && (!mismoPrograma || o.programa === obra.programa))
    .map((o) => ({ obra: o, m: distanciaM(obra.coordenadas!, o.coordenadas!) }))
    .filter((x) => x.m <= radio)
    .sort((a, b) => a.m - b.m);
}
export const RADIOS = [250, 500, 1000, 2000];
/** Barra del búfer (23 nov 2026): de 0 (sin búfer) a 5 km, de 50 en 50 m. */
export const BUFER_MAX = 5000, BUFER_PASO = 50;
export const sinBufer = (o: Pick<OpcionesReporte, 'radio'>) => !(o.radio > 0);
export const textoRadio = (m: number) => (!(m > 0) ? 'sin búfer' : m >= 1000 ? `${(m / 1000).toLocaleString('es-MX')} km` : `${m} m`);

/** Búsqueda: ignora acentos, pide todas las palabras y entiende abreviaturas (sto, pblo, u hab, ampl). */
export function coincide(texto: string, busqueda: string): boolean {
  const palabras = claveTexto(busqueda).split(' ').filter(Boolean);
  if (!palabras.length) return true;
  const t = claveTexto(texto);
  return palabras.every((p) => t.includes(p));
}

/* ── Correcciones solo para este reporte (la base no se toca) ────────────── */

/** `monto` (18 nov 2026): el monto de la obra escrito a mano, como texto («1500000», «$1,500,000.50»); vacío = el registrado. */
/** Comentario de una obra (30 nov 2026): se escribe en el reporte y se elige si sale. */
export interface ComentarioObra { texto: string; visible: boolean; /** Comentario de programa: la obra elegida (null = ninguna, va al programa; sin dato = la propuesta). */ obra?: string | null }
/** El comentario que sale impreso, o null. */
export const comentarioDe = (o: { comentarios: ComentariosObras }, id: string): string | null => {
  if (!o.comentarios.activo) return null;
  const c = o.comentarios.obras[id];
  return [c?.visible ? c.texto.trim() : '', ...(o.comentarios.impresosObra?.[id] ?? [])].filter(Boolean).join('\n') || null;
};
export interface ComentariosObras {
  activo: boolean;
  obras: Record<string, ComentarioObra>;
  /** Comentarios por programa (1 dic 2026): los de SICOPS por su id y el propio de cada programa («propio:<programa>»). */
  programas: Record<string, ComentarioObra>;
  /** Los que salen impresos, por programa del visor (se calcula; no se guarda). */
  impresos?: Record<string, ComentarioImpreso[]>;
  /** Los de programa ligados a una obra (se calcula; no se guarda). */
  impresosObra?: Record<string, string[]>;
}
export interface ComentarioImpreso { texto: string; dg: string | null; semana: string | null }
/** Un comentario de SICOPS ya ubicado en un programa del visor. */
export interface ComentarioPrograma { id: string; programa: string; texto: string; dg: string | null; semana: string | null; /** Obra que nombra el texto (ligarComentario.ts). */ liga: Liga }
/** La obra de un comentario: la elegida o la propuesta. */
export const obraDeComentario = (c: ComentariosObras, x: ComentarioPrograma): string | null => { const e = c.programas[x.id]?.obra; return e === undefined ? x.liga.obra : e; };
export const propioDe = (programa: string) => `propio:${programa}`;
export const fechaSemana = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? new Date(`${s.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
export const comentariosDe = (o: { comentarios: ComentariosObras }, programa: string): ComentarioImpreso[] => (o.comentarios.activo ? o.comentarios.impresos?.[programa] ?? [] : []);
/** Programa del visor de cada comentario: el que más obras de ese programa de SICOPS reúne. Los que traen obra van con su obra. */
export function comentariosPorPrograma(obras: Obra[], base: { programas: { id: string; programaId: number; semana: string | null; dg: string | null; texto: string; clave: string | null }[]; claves: Record<string, string[]> }): ComentarioPrograma[] {
  const programaDe = new Map(obras.map((o) => [(o.clave ?? '').trim(), o.programa]));
  const destino = new Map<number, string | null>();
  for (const [id, claves] of Object.entries(base.claves)) {
    const n = new Map<string, number>();
    for (const c of claves) { const p = programaDe.get(c); if (p) n.set(p, (n.get(p) ?? 0) + 1); }
    destino.set(Number(id), [...n].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null);
  }
  const obrasDe = new Map<string, Obra[]>();
  for (const o of obras) obrasDe.set(o.programa, [...(obrasDe.get(o.programa) ?? []), o]);
  return base.programas.flatMap((x) => {
    if (x.clave && programaDe.has(x.clave)) return [];
    const programa = destino.get(x.programaId);
    return programa ? [{ id: x.id, programa, texto: x.texto, dg: x.dg, semana: x.semana, liga: ligarComentario(x.texto, x.dg, obrasDe.get(programa) ?? []) }] : [];
  });
}
/** Comentario de la base de cada obra, por su clave. Un pueblo de Yólotl son varias obras con la misma clave: solo lo lleva la UT que
 *  se llama como el pueblo (o la primera), para no repetirlo. */
export function comentariosPorObra(obras: Obra[], lista: { clave: string; texto: string }[]): Record<string, string> {
  const textos = new Map<string, string>();
  for (const x of lista) textos.set(x.clave.trim(), [textos.get(x.clave.trim()), x.texto.trim()].filter(Boolean).join('\n'));
  const r: Record<string, string> = {};
  const pueblos = new Map<string, Obra[]>();
  for (const o of obras) {
    const t = textos.get((o.clave ?? '').trim());
    if (!t) continue;
    if (o.pueblo) pueblos.set(o.pueblo.clave, [...(pueblos.get(o.pueblo.clave) ?? []), o]);
    else r[o.id] = t;
  }
  for (const l of pueblos.values()) {
    const x = l.find((o) => claveTexto(o.nombre) === claveTexto(o.pueblo!.nombre)) ?? l[0];
    r[x.id] = textos.get((x.clave ?? '').trim())!;
  }
  return r;
}
/** Los marcados sin texto propio toman el de la base. */
export function conComentariosBase(c: ComentariosObras, base: Record<string, string>, programas: ComentarioPrograma[] = []): ComentariosObras {
  const impresos: Record<string, ComentarioImpreso[]> = {}, impresosObra: Record<string, string[]> = {};
  for (const x of programas) {
    const v = c.programas[x.id];
    if (!v?.visible) continue;
    const texto = v.texto.trim() || x.texto, obra = obraDeComentario(c, x), cuando = [x.dg, fechaSemana(x.semana) && `semana del ${fechaSemana(x.semana)}`].filter(Boolean).join(' · ');
    if (obra) (impresosObra[obra] ??= []).push(cuando ? `${texto} (${cuando})` : texto);
    else (impresos[x.programa] ??= []).push({ texto, dg: x.dg, semana: x.semana });
  }
  for (const [k, v] of Object.entries(c.programas)) {
    if (k.startsWith('propio:') && v.visible && v.texto.trim()) (impresos[k.slice(7)] ??= []).push({ texto: v.texto.trim(), dg: null, semana: null });
  }
  return { ...c, obras: Object.fromEntries(Object.entries(c.obras).map(([id, v]) => [id, v.texto.trim() || !base[id] ? v : { ...v, texto: base[id] }])), impresos, impresosObra };
}
function limpiarComentarios(x: unknown): ComentariosObras {
  const c = (x && typeof x === 'object' ? x : {}) as Partial<ComentariosObras>;
  const limpios = (m: unknown) => Object.fromEntries(Object.entries((m && typeof m === 'object' ? m : {}) as Record<string, ComentarioObra>).filter(([, v]) => v && typeof v.texto === 'string').map(([k, v]) => [k, { texto: v.texto, visible: v.visible !== false, ...(v.obra === null || typeof v.obra === 'string' ? { obra: v.obra } : {}) }] as const));
  return { activo: c.activo === true, obras: limpios(c.obras), programas: limpios(c.programas) };
}

export interface EdicionObra { nombre?: string; colonia?: string; alcaldia?: string; monto?: string }
export const hayEdicion = (e?: EdicionObra | null) => !!e && !!((e.nombre ?? '').trim() || (e.colonia ?? '').trim() || (e.alcaldia ?? '').trim() || leerMonto(e.monto) != null);

/** Monto escrito a mano → número (acepta «$», comas y espacios; hasta dos decimales). Vacío o algo que no es monto → null. */
export function leerMonto(t: string | null | undefined): number | null {
  const s = (t ?? '').replace(/[$\s,]/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  return Number(s);
}
/** ¿El texto escrito no se entiende como monto? (vacío no es error: es «el registrado»). */
export const montoInvalido = (t: string | null | undefined) => !!(t ?? '').trim() && leerMonto(t) == null;

/* ── Hojas, listado, textos y estilo ─────────────────────────────────────── */

export type HojaId = 'portada' | 'presentacion' | 'resumen' | 'programas' | 'listado' | 'mapa' | 'alcances' | 'porobra' | 'datos' | 'info' | 'cercanas' | 'observaciones';
export const HOJAS: { id: HojaId; nombre: string; nota: string }[] = [
  { id: 'portada', nombre: 'Portada', nota: 'Título, lugar, fecha y cifras clave' },
  { id: 'presentacion', nombre: 'Presentación', nota: 'Tu texto de introducción (paso 4)' },
  { id: 'resumen', nombre: 'Resumen', nota: 'Identificación, estatus y Direcciones Generales' },
  { id: 'programas', nombre: 'Obras por eje y programa', nota: 'Se omite si el reporte trae un solo programa' },
  { id: 'listado', nombre: 'Listado de obras', nota: 'Tabla de obras (paso 3)' },
  { id: 'mapa', nombre: 'Mapa', nota: 'Hoja horizontal con simbología' },
  { id: 'alcances', nombre: 'Alcances e información general', nota: 'Sumados por programa (si hay registro)' },
  // 19 nov 2026: como la «Ficha territorial ejecutiva» del SIG SOBSE (obra exacta), una tarjeta por obra.
  { id: 'porobra', nombre: 'Indicadores y alcances por obra', nota: 'Una tarjeta por obra: longitud, luminarias, monto, población beneficiada… y alcances ejecutados' },
  { id: 'datos', nombre: 'Datos y avance', nota: 'Programa, eje, Dirección General, estatus, avance, ubicación y clave' },
  { id: 'info', nombre: 'Información general y alcances', nota: 'Indicadores y alcances registrados de la obra' },
  { id: 'cercanas', nombre: 'Obras cercanas', nota: 'Las obras dentro del radio elegido (paso 3)' },
  { id: 'observaciones', nombre: 'Observaciones', nota: 'Tu texto de cierre y «Elaboró» (paso 4)' }
];
/** Orden automático: el de la ficha que ya aprobó el área (resumen y listado, luego mapa) con portada y textos alrededor. */
export const ORDEN_HOJAS: HojaId[] = ['portada', 'presentacion', 'resumen', 'programas', 'listado', 'mapa', 'alcances', 'porobra', 'observaciones'];
/** Ficha de obra: sus propias hojas. */
export const ORDEN_HOJAS_OBRA: HojaId[] = ['portada', 'presentacion', 'datos', 'info', 'mapa', 'cercanas', 'observaciones'];
export const hojasDe = (t: TipoFicha) => (t === 'obra' ? ORDEN_HOJAS_OBRA : ORDEN_HOJAS);

export type Agrupar = 'auto' | 'programa' | 'alcaldia' | 'alcaldia-programa' | 'dg' | 'dg-programa' | 'anio' | 'estatus' | 'ninguno' | 'varios';
/** Niveles de agrupación del listado (13 nov 2026): uno solo o varios, uno dentro de otro («varios», en el orden que elija el usuario). */
export type Nivel = 'programa' | 'alcaldia' | 'dg' | 'anio' | 'estatus';
export const NIVELES: { id: Nivel; nombre: string }[] = [
  { id: 'programa', nombre: 'Programa' }, { id: 'alcaldia', nombre: 'Alcaldía' }, { id: 'dg', nombre: 'Dirección General' }, { id: 'anio', nombre: 'Año' }, { id: 'estatus', nombre: 'Estatus' }
];
/** Niveles válidos y sin repetir (de lo guardado en el equipo o en un reporte .json). */
export const limpiarNiveles = (x: unknown): Nivel[] => (Array.isArray(x) ? [...new Set(x.filter((n): n is Nivel => NIVELES.some((v) => v.id === n)))] : []);
export type Columna = 'numero' | 'numeroGrupo' | 'programa' | 'calle' | 'colonia' | 'alcaldia' | 'dg' | 'anio' | 'fase' | 'avanceProyecto' | 'estatus' | 'avance' | 'monto' | 'clave';
/** Datos del proyecto (SIPRO): se prenden y apagan aparte, en «Proyecto» (1 dic 2026). */
export const COLUMNAS_PROYECTO: readonly Columna[] = ['fase', 'avanceProyecto'];
export const COLUMNAS: { id: Columna; nombre: string; soloMonto?: boolean }[] = [
  { id: 'numero', nombre: 'Número (CONS)' }, { id: 'numeroGrupo', nombre: 'Número dentro del grupo (#)' }, { id: 'programa', nombre: 'Programa' }, { id: 'calle', nombre: 'Calle' }, { id: 'colonia', nombre: 'Colonia (UT)' },
  { id: 'alcaldia', nombre: 'Alcaldía' }, { id: 'dg', nombre: 'Dirección General' }, { id: 'anio', nombre: 'Año' },
  { id: 'fase', nombre: 'Fase del proyecto' }, { id: 'avanceProyecto', nombre: 'Avance del proyecto' },
  { id: 'estatus', nombre: 'Estatus' }, { id: 'avance', nombre: 'Avance' }, { id: 'monto', nombre: 'Monto', soloMonto: true }, { id: 'clave', nombre: 'Clave' }
];
export type OrdenObras = 'auto' | 'nombre' | 'avance' | 'anio' | 'monto';
export type OrdenProgramas = 'indice' | 'obras' | 'alfabetico';
export type OrdenAlcaldias = 'alfabetico' | 'obras';
export type Caja = 'titulo' | 'base' | 'mayusculas';
export type Limites = [[number, number], [number, number]];
export type Grafica = 'no' | 'estatus' | 'programa' | 'alcaldia' | 'dg' | 'anio';
export const GRAFICAS: { id: Grafica; nombre: string; nota?: string }[] = [
  { id: 'no', nombre: 'Sin gráfica' }, { id: 'estatus', nombre: 'Obras por estatus' },
  { id: 'programa', nombre: 'Obras por programa', nota: 'los 12 con más obras' }, { id: 'alcaldia', nombre: 'Obras por alcaldía' },
  { id: 'dg', nombre: 'Obras por Dirección General' }, { id: 'anio', nombre: 'Obras por año' }
];

export interface OpcionesListado {
  agrupar: Agrupar;
  /** Con agrupar = «varios»: los niveles, de afuera hacia adentro (p. ej. Dirección General › Año › Programa). */
  niveles: Nivel[];
  columnas: Record<Columna, boolean>;
  orden: OrdenObras;
  /** Cada grupo empieza en hoja nueva. auto: sí al agrupar por programa, Dirección General o año, o en dos niveles o más (grupos de 8 o más). */
  hojaPorGrupo: 'auto' | 'si' | 'no';
  /** Dato bajo el nombre: nivel escolar, luminarias, km. */
  complemento: boolean;
  /** Metas «por definir» (Parques Alegría, Puentes peatonales) al final del listado, una fila «Por definir» cada una (13 nov 2026, opcional). */
  porDefinir: boolean;
  /** Estatus «En proyecto» (SIPRO): apagado, esas obras van como en la base, «Sin iniciar» (1 dic 2026). */
  enProyecto: boolean;
  /** …y si se distinguen en el mapa por estatus. */
  enProyectoMapa: boolean;
}
export interface OpcionesReporte {
  hojas: Record<HojaId, boolean>;
  ordenHojas: HojaId[];
  /** Con dos o más alcaldías en el reporte: un mapa con todas, uno por alcaldía o los dos. */
  mapas: 'uno' | 'por-alcaldia' | 'ambos';
  /** De cerca (lo elegido), zoom a las obras, toda la Ciudad con lo elegido resaltado, o ajustado a mano. */
  encuadre: 'cerca' | 'ciudad' | 'obras' | 'manual';
  /** Encuadres ajustados a mano, por mapa (clave: la alcaldía del mapa o «todas»). [[oeste, sur], [este, norte]]. */
  encuadresManual: Record<string, Limites>;
  /** Número de cada obra en el mapa, el mismo de su fila en el listado (10 nov 2026, opcional). */
  numerarMapa: boolean;
  /** Gráfica de barras en el resumen (10 nov 2026, opcional). */
  grafica: Grafica;
  colorMapa: 'programa' | 'estatus';
  listado: OpcionesListado;
  conMontos: boolean;
  titulo: string; subtitulo: string; rotulo: string; lugar: string; fecha: string;
  presentacion: string; observaciones: string; elaboro: string; cargo: string;
  color: string;
  caja: Caja;
  ordenProgramas: OrdenProgramas;
  ordenAlcaldias: OrdenAlcaldias;
  ediciones: Record<string, EdicionObra>;
  comentarios: ComentariosObras;
  /** Montos totales escritos a mano (18 nov 2026; solo con «Con montos»): el del reporte y el de cada programa. Vacío = la suma de las obras. */
  totalesMonto: TotalesMontoEscritos;
  /** Ficha de obra: radio de las obras cercanas (m; 0 = sin búfer, solo la obra) y si solo cuentan las del mismo programa. */
  radio: number;
  mismoPrograma: boolean;
  /** Mapa base de los mapas impresos. */
  baseMapa: BaseMapa;
  /** Tamaño de la hoja y orientación (mixta = hojas de texto verticales y mapa horizontal, como la ficha rápida). */
  papel: Papel;
  orientacion: Orientacion;
  /** Hoja del mapa (19 nov 2026): su propio tamaño (p. ej. 90 × 60 cm para plotter), leyenda al lado o encima del mapa,
   *  y los elementos (logo, título, simbología…) que se movieron o se quitaron. */
  hojaMapa: HojaMapa;
  /** Hojas que agrega el usuario (texto, imágenes, videos) y notas libres. Duran lo que la sesión (no se recuerdan). */
  extras: HojaExtra[];
  notaResumen: string;
  notasPrograma: Record<string, string>;
}

/* ── Mapa base y tipo de hoja ────────────────────────────────────────────── */

export type BaseMapa = 'gris' | 'calles' | 'topo' | 'satelite' | 'ninguno';
/** Mapas base de Esri (sin llave; la atribución es obligatoria y va al pie del mapa). */
export const BASES_MAPA: { id: BaseMapa; nombre: string; nota: string; atribucion: string }[] = [
  { id: 'gris', nombre: 'Gris claro', nota: 'el del visor; resalta las obras', atribucion: 'Mapa base: Esri, HERE, Garmin, © OpenStreetMap' },
  { id: 'calles', nombre: 'Calles a color', nota: 'nombres de calles y colonias', atribucion: 'Mapa base: Esri, HERE, Garmin, © OpenStreetMap' },
  { id: 'topo', nombre: 'Topográfico', nota: 'relieve, áreas verdes y cuerpos de agua', atribucion: 'Mapa base: Esri, HERE, Garmin, FAO, NOAA, USGS, © OpenStreetMap' },
  { id: 'satelite', nombre: 'Satélite', nota: 'imagen aérea', atribucion: 'Imagen: Esri, Maxar, Earthstar Geographics' },
  { id: 'ninguno', nombre: 'Sin mapa base', nota: 'solo límites y obras; ahorra tinta', atribucion: '' }
];

export type Papel = 'carta' | 'oficio' | 'tabloide';
/** Medidas en pulgadas, en vertical. Oficio mexicano: 21.6 × 34 cm. */
export const PAPELES: { id: Papel; nombre: string; nota: string; ancho: number; alto: number }[] = [
  { id: 'carta', nombre: 'Carta', nota: '21.6 × 27.9 cm', ancho: 8.5, alto: 11 },
  { id: 'oficio', nombre: 'Oficio', nota: '21.6 × 34 cm', ancho: 8.5, alto: 13.4 },
  { id: 'tabloide', nombre: 'Doble carta (tabloide)', nota: '27.9 × 43.2 cm', ancho: 11, alto: 17 }
];
export type Orientacion = 'mixta' | 'vertical' | 'horizontal';
export const ORIENTACIONES: { id: Orientacion; nombre: string; nota: string }[] = [
  { id: 'mixta', nombre: 'Texto vertical, mapa horizontal', nota: 'como la ficha rápida' },
  { id: 'vertical', nombre: 'Todo vertical', nota: 'el mapa va arriba y la leyenda abajo' },
  { id: 'horizontal', nombre: 'Todo horizontal', nota: 'el listado gana columnas a lo ancho' }
];
/* ── Hoja del mapa (19 nov 2026): tamaño propio y elementos que se mueven o se quitan ── */
export type PapelMapa = 'igual' | 'tabloide' | 'a2' | '90x60' | 'a1' | '120x90' | 'a0' | 'otra';
/** Medidas en cm (lado largo × lado corto). «Igual» usa la hoja del reporte; «Otra», la que escriba el usuario. */
export const PAPELES_MAPA: { id: PapelMapa; nombre: string; nota: string; largo: number; corto: number }[] = [
  { id: 'igual', nombre: 'Igual que el reporte', nota: 'la hoja elegida arriba', largo: 0, corto: 0 },
  { id: 'tabloide', nombre: 'Doble carta', nota: '43.2 × 27.9 cm', largo: 43.18, corto: 27.94 },
  { id: 'a2', nombre: 'A2', nota: '59.4 × 42 cm', largo: 59.4, corto: 42 },
  { id: 'a1', nombre: 'A1', nota: '84.1 × 59.4 cm', largo: 84.1, corto: 59.4 },
  { id: '90x60', nombre: '90 × 60 cm', nota: 'plotter', largo: 90, corto: 60 },
  { id: '120x90', nombre: '120 × 90 cm', nota: 'plotter', largo: 120, corto: 90 },
  { id: 'a0', nombre: 'A0', nota: '118.9 × 84.1 cm', largo: 118.9, corto: 84.1 },
  { id: 'otra', nombre: 'Otra medida', nota: 'escribe ancho y alto en cm', largo: 0, corto: 0 }
];
/** Límites de «Otra medida» (cm). */
export const MEDIDA_MAPA = { min: 20, max: 200 };
export type ElementoMapa = 'logo' | 'titulo' | 'total' | 'simbologia' | 'ubicacion' | 'creditos';
/** Elementos de la hoja del mapa. Los créditos del mapa base y los límites son obligatorios: se mueven, no se quitan. */
export const ELEMENTOS_MAPA: { id: ElementoMapa; nombre: string; quitable: boolean }[] = [
  { id: 'logo', nombre: 'Logo', quitable: true },
  { id: 'titulo', nombre: 'Título', quitable: true },
  { id: 'total', nombre: 'Total de obras', quitable: true },
  { id: 'simbologia', nombre: 'Simbología', quitable: true },
  { id: 'ubicacion', nombre: 'Ubicación en la Ciudad', quitable: true },
  { id: 'creditos', nombre: 'Créditos del mapa', quitable: false }
];
export interface HojaMapa {
  papel: PapelMapa;
  orientacion: 'horizontal' | 'vertical';
  /** «Otra medida»: ancho y alto en cm. */
  medida: { ancho: number; alto: number };
  /** Leyenda en su columna, al lado del mapa (como siempre), o encima del mapa (el mapa ocupa toda la hoja). */
  leyenda: 'lado' | 'encima';
  ocultos: ElementoMapa[];
  /** Desplazamiento de cada elemento movido, en fracción del ancho y del alto útiles de la hoja. */
  mover: Partial<Record<ElementoMapa, [number, number]>>;
}
export const HOJA_MAPA_INICIAL: HojaMapa = { papel: 'igual', orientacion: 'horizontal', medida: { ancho: 90, alto: 60 }, leyenda: 'lado', ocultos: [], mover: {} };
/** Hoja del mapa de un reporte .json (o nada, en los de antes): solo valores válidos. */
export function limpiarHojaMapa(x: unknown): HojaMapa {
  const h = (x && typeof x === 'object' ? x : {}) as Partial<HojaMapa>;
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(MEDIDA_MAPA.max, Math.max(MEDIDA_MAPA.min, v)) : d);
  const ids = ELEMENTOS_MAPA.map((e) => e.id);
  const mover = Object.fromEntries(Object.entries(h.mover && typeof h.mover === 'object' ? h.mover : {})
    .filter(([k, v]) => ids.includes(k as ElementoMapa) && Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= 1))) as HojaMapa['mover'];
  return {
    papel: PAPELES_MAPA.some((p) => p.id === h.papel) ? h.papel! : 'igual',
    orientacion: h.orientacion === 'vertical' ? 'vertical' : 'horizontal',
    medida: { ancho: num(h.medida?.ancho, 90), alto: num(h.medida?.alto, 60) },
    leyenda: h.leyenda === 'encima' ? 'encima' : 'lado',
    ocultos: Array.isArray(h.ocultos) ? h.ocultos.filter((e): e is ElementoMapa => ELEMENTOS_MAPA.some((x) => x.id === e && x.quitable)) : [],
    mover
  };
}
/** Medidas de la hoja del mapa en pulgadas (null = igual que el reporte). */
export function hojaMapaPulgadas(h: Pick<HojaMapa, 'papel' | 'orientacion' | 'medida'>): { w: number; h: number } | null {
  if (h.papel === 'igual') return null;
  // «Otra medida»: tal cual la escribió (ancho × alto); las demás, en la orientación elegida.
  if (h.papel === 'otra') return { w: h.medida.ancho / 2.54, h: h.medida.alto / 2.54 };
  const p = PAPELES_MAPA.find((x) => x.id === h.papel);
  const largo = (p?.largo ?? 90) / 2.54, corto = (p?.corto ?? 60) / 2.54;
  return h.orientacion === 'vertical' ? { w: corto, h: largo } : { w: largo, h: corto };
}

/** Márgenes de página al imprimir (pulgadas): arriba, lados, abajo. */
export const MARGEN = { arriba: 0.4, lado: 0.45, abajo: 0.55 };
/** Medidas de las hojas de texto y de mapa, y el tamaño (px) del mapa dibujado para llenar su recuadro. */
export function medidasHoja(papel: Papel, orientacion: Orientacion, hm: Pick<HojaMapa, 'papel' | 'orientacion' | 'medida' | 'leyenda'> = HOJA_MAPA_INICIAL) {
  const p = PAPELES.find((x) => x.id === papel) ?? PAPELES[0];
  const vertical = { w: p.ancho, h: p.alto }, horizontal = { w: p.alto, h: p.ancho };
  const texto = orientacion === 'horizontal' ? horizontal : vertical;
  // Hoja del mapa: la del reporte o la suya (19 nov 2026). En hojas grandes, la leyenda crece en proporción
  // (`escala`: lado corto de la hoja frente a los 8.5 in de la carta) y el dibujo, √escala.
  const propia = hojaMapaPulgadas(hm);
  const mapaVertical = propia ? propia.h > propia.w : orientacion === 'vertical';
  const mapa = propia ?? (mapaVertical ? vertical : horizontal);
  const escala = propia ? +Math.max(1, Math.min(mapa.w, mapa.h) / 8.5).toFixed(3) : 1;
  const encima = hm.leyenda === 'encima';
  // Alto útil de la hoja del mapa al imprimir (le quita márgenes y la franja de colores).
  const util = +(mapa.h - MARGEN.arriba - MARGEN.abajo - 0.1).toFixed(2);
  // Recuadro del mapa: en horizontal, a la izquierda de la leyenda (2.9 in + 0.3 de separación);
  // en vertical, arriba de la leyenda (que se lleva 2.7 in del alto). Con la leyenda encima, toda la hoja.
  const anchoIn = mapaVertical || encima ? mapa.w - 2 * MARGEN.lado : mapa.w - 2 * MARGEN.lado - 3.2 * escala;
  const altoIn = mapaVertical && !encima ? util - 2.7 * escala : util;
  const PX = 104, s = Math.sqrt(escala);
  return { texto, mapa, mapaVertical, util, escala, propia: !!propia, mapaPx: { ancho: Math.round((anchoIn * PX) / s), alto: Math.round((altoIn * PX) / s), escala: +s.toFixed(3) } };
}

/** Color base del reporte (encabezados, filetes, cifras). Sin verde, amarillo, rojo ni azul claro: son del estatus. */
export const PALETAS: { id: string; nombre: string; base: string }[] = [
  { id: 'morado', nombre: 'Morado SOBSE', base: '#672c7b' },
  { id: 'guinda', nombre: 'Guinda institucional', base: '#691c32' },
  { id: 'marino', nombre: 'Azul marino', base: '#1f3a5f' },
  { id: 'grafito', nombre: 'Grafito', base: '#3a3f47' },
  { id: 'terracota', nombre: 'Terracota', base: '#8a3b1f' }
];

export const LISTADO_INICIAL: OpcionesListado = {
  agrupar: 'auto',
  niveles: [],
  columnas: { numero: true, numeroGrupo: true, programa: true, calle: false, colonia: true, alcaldia: true, dg: true, anio: true, fase: true, avanceProyecto: true, estatus: true, avance: true, monto: true, clave: false },
  orden: 'auto',
  hojaPorGrupo: 'auto',
  complemento: true,
  porDefinir: false,
  enProyecto: true,
  enProyectoMapa: true
};
export const OPCIONES_INICIALES: OpcionesReporte = {
  hojas: { portada: false, presentacion: true, resumen: true, programas: true, listado: true, mapa: true, alcances: false, porobra: false, datos: true, info: true, cercanas: true, observaciones: true },
  ordenHojas: [],
  mapas: 'uno', encuadre: 'cerca', colorMapa: 'programa',
  encuadresManual: {}, numerarMapa: false, grafica: 'no',
  listado: LISTADO_INICIAL,
  conMontos: false,
  titulo: '', subtitulo: '', rotulo: '', lugar: '', fecha: '', presentacion: '', observaciones: '', elaboro: '', cargo: '',
  color: PALETAS[0].base, caja: 'titulo', ordenProgramas: 'indice', ordenAlcaldias: 'alfabetico',
  ediciones: {}, comentarios: { activo: false, obras: {}, programas: {} }, totalesMonto: { activo: false, total: '', programas: {} },
  radio: 500, mismoPrograma: false,
  baseMapa: 'gris', papel: 'carta', orientacion: 'mixta', hojaMapa: HOJA_MAPA_INICIAL,
  extras: [], notaResumen: '', notasPrograma: {}
};

/* ── Formatos: formas de generar la ficha con un clic ─────────────────────
   Acomodan hojas, mapa y listado; NO tocan los filtros, los textos ni el estilo. Después se puede ajustar
   cualquier opción a mano (el formato pasa a «Personalizado»). */
export type FormatoId = 'ciudad' | 'territorial' | 'ejecutiva' | 'completa' | 'programa' | 'revision' | 'avance' | 'obra' | 'obra-breve' | 'obra-sin-bufer';
const TODAS_HOJAS = [...new Set([...ORDEN_HOJAS, ...ORDEN_HOJAS_OBRA])];
const H = (on: HojaId[]): Record<HojaId, boolean> => Object.fromEntries(TODAS_HOJAS.map((h) => [h, on.includes(h)])) as Record<HojaId, boolean>;
const TERRITORIALES: TipoFicha[] = ['ciudad', 'alcaldia', 'programa', 'ut', 'sector', 'colonia'];
export const FORMATOS: { id: FormatoId; nombre: string; nota: string; tipos: TipoFicha[]; aplicar: (o: OpcionesReporte) => OpcionesReporte }[] = [
  { id: 'ciudad', nombre: 'Ficha de la Ciudad', nota: 'Portada, resumen, obras por eje, programa y alcaldía, mapa de toda la Ciudad y listado por programa', tipos: ['ciudad'],
    aplicar: (o) => ({ ...o, hojas: H(['portada', 'presentacion', 'resumen', 'programas', 'mapa', 'listado', 'observaciones']), ordenHojas: [], mapas: 'uno', encuadre: 'ciudad', colorMapa: 'programa', listado: { ...o.listado, agrupar: 'auto', hojaPorGrupo: 'auto', orden: 'auto' } }) },
  { id: 'territorial', nombre: 'Ficha territorial', nota: 'Resumen, obras por programa, listado y mapa (la de siempre)', tipos: ['alcaldia', 'ut', 'sector', 'colonia'],
    aplicar: (o) => ({ ...o, hojas: OPCIONES_INICIALES.hojas, ordenHojas: [], mapas: 'uno', encuadre: 'cerca', colorMapa: 'programa', listado: { ...LISTADO_INICIAL, columnas: o.listado.columnas, enProyecto: o.listado.enProyecto, enProyectoMapa: o.listado.enProyectoMapa } }) },
  { id: 'programa', nombre: 'Ficha de programa', nota: 'Portada, reparto por alcaldía, mapa de toda la Ciudad y listado por alcaldía', tipos: ['programa'],
    aplicar: (o) => ({ ...o, hojas: H(['portada', 'presentacion', 'resumen', 'programas', 'mapa', 'listado', 'observaciones']), ordenHojas: [], mapas: 'uno', encuadre: 'ciudad', colorMapa: 'estatus', listado: { ...o.listado, agrupar: 'auto', hojaPorGrupo: 'no', orden: 'auto' } }) },
  { id: 'ejecutiva', nombre: 'Ficha ejecutiva', nota: 'Para el Secretario: resumen, obras por programa y mapa, sin listado', tipos: TERRITORIALES,
    aplicar: (o) => ({ ...o, hojas: H(['presentacion', 'resumen', 'programas', 'mapa', 'observaciones']), ordenHojas: [], mapas: 'uno', encuadre: 'cerca', colorMapa: 'programa' }) },
  { id: 'completa', nombre: 'Ficha completa', nota: 'Portada, todo lo anterior, alcances y un mapa por alcaldía', tipos: TERRITORIALES,
    aplicar: (o) => ({ ...o, hojas: H(ORDEN_HOJAS.filter((h) => h !== 'porobra')), ordenHojas: [], mapas: 'ambos', encuadre: 'cerca', colorMapa: 'programa', listado: { ...o.listado, agrupar: 'auto', hojaPorGrupo: 'auto', complemento: true } }) },
  { id: 'revision', nombre: 'Listado para revisión del área', nota: 'Solo resumen y listado por alcaldía y programa, con clave, para que el área corrija', tipos: TERRITORIALES,
    aplicar: (o) => ({ ...o, hojas: H(['resumen', 'listado', 'observaciones']), ordenHojas: [], listado: { ...o.listado, agrupar: 'alcaldia-programa', hojaPorGrupo: 'no', orden: 'nombre', complemento: true, columnas: { ...o.listado.columnas, numero: true, colonia: true, dg: true, anio: true, estatus: true, avance: true, clave: true } } }) },
  { id: 'avance', nombre: 'Seguimiento de avance', nota: 'Listado por estatus, de mayor a menor avance, y mapa coloreado por estatus', tipos: TERRITORIALES,
    aplicar: (o) => ({ ...o, hojas: H(['resumen', 'listado', 'mapa', 'observaciones']), ordenHojas: [], mapas: 'uno', encuadre: 'cerca', colorMapa: 'estatus', listado: { ...o.listado, agrupar: 'estatus', hojaPorGrupo: 'no', orden: 'avance', complemento: true, columnas: { ...o.listado.columnas, avance: true, estatus: true, programa: true } } }) },
  { id: 'obra', nombre: 'Ficha de obra', nota: 'Datos y avance, información general y alcances, mapa y obras cercanas', tipos: ['obra'],
    aplicar: (o) => ({ ...o, hojas: H(['presentacion', 'datos', 'info', 'mapa', 'cercanas', 'observaciones']), ordenHojas: [], colorMapa: 'programa', radio: o.radio > 0 ? o.radio : 500 }) },
  { id: 'obra-breve', nombre: 'Ficha breve de obra', nota: 'Una hoja de datos y avance, y el mapa con su entorno', tipos: ['obra'],
    aplicar: (o) => ({ ...o, hojas: H(['datos', 'mapa']), ordenHojas: [], colorMapa: 'programa', radio: o.radio > 0 ? o.radio : 500 }) },
  // Sin búfer (23 nov 2026): la obra sola, sin círculo ni obras cercanas; el mapa se acerca a ella.
  { id: 'obra-sin-bufer', nombre: 'Ficha de obra sin búfer', nota: 'Datos y avance, información general y alcances, y el mapa de cerca a la obra, sin obras cercanas', tipos: ['obra'],
    aplicar: (o) => ({ ...o, hojas: H(['presentacion', 'datos', 'info', 'mapa', 'observaciones']), ordenHojas: [], colorMapa: 'programa', radio: 0 }) }
];
export const formatosDe = (t: TipoFicha) => FORMATOS.filter((f) => f.tipos.includes(t));
export const formatoInicial = (t: TipoFicha): FormatoId => (t === 'obra' ? 'obra' : t === 'programa' ? 'programa' : t === 'ciudad' ? 'ciudad' : 'territorial');

/** Hojas acomodadas según `orden` (las que no acomodó el usuario entran detrás de la que les antecede). La portada, primero. */
export function ordenarHojas(orden: readonly HojaId[], disponibles: readonly HojaId[] = ORDEN_HOJAS): HojaId[] {
  const quedan = new Set(disponibles);
  const r = [...new Set(orden)].filter((h) => quedan.has(h) && h !== 'portada');
  disponibles.forEach((h, i) => {
    if (h === 'portada' || r.includes(h)) return;
    const antes = disponibles.slice(0, i).reverse().find((x) => r.includes(x));
    r.splice(antes ? r.indexOf(antes) + 1 : 0, 0, h);
  });
  return quedan.has('portada') ? ['portada', ...r] : r;
}
/** Sube (-1) o baja (+1) una hoja en el orden; la portada no se mueve. */
export function moverHoja(orden: readonly HojaId[], hoja: HojaId, paso: -1 | 1, disponibles: readonly HojaId[] = ORDEN_HOJAS): HojaId[] {
  const lista = ordenarHojas(orden, disponibles);
  const i = lista.indexOf(hoja), j = i + paso;
  if (hoja === 'portada' || i < 0 || j < 1 || j >= lista.length) return lista;
  [lista[i], lista[j]] = [lista[j], lista[i]];
  return lista;
}

/* ── Lo que decide el modo automático ────────────────────────────────────── */

export interface Contexto {
  obras: Obra[];
  programas: string[];
  alcaldias: string[];
  /** Direcciones Generales presentes (clave; null = sin DG registrada), en el orden de `dgsDe`. */
  dgs: (string | null)[];
  etapas: Etapa[];
  /** Direcciones Generales elegidas en el filtro (con una sola, la columna DG se esconde, como Estatus). */
  dgsElegidas: string[];
}
/** Programas, alcaldías y Direcciones Generales presentes en las obras del reporte. */
export function contexto(obras: Obra[], f: FiltroReporte): Contexto {
  const programas = [...new Set(obras.map((o) => o.programa))];
  const alcaldias = [...new Set(obras.map((o) => alcaldiaDeGrupo(o, f.alcaldias)).filter((a) => a !== 'Sin alcaldía'))];
  return { obras, programas, alcaldias, dgs: dgsDe(obras), etapas: f.etapas, dgsElegidas: f.dgs };
}
/** Direcciones Generales de las obras (clave; null = sin DG registrada): de más a menos obras, «sin DG» al final.
 *  Es el orden de los grupos al agrupar el listado por Dirección General (13 nov 2026). */
export const dgsDe = (obras: Obra[]): (string | null)[] => porDg(obras).map((x) => x.dg?.clave ?? null);

/** Alcaldía bajo la que se lista una obra: la primera elegida que toca o, si no, la principal. */
export function alcaldiaDeGrupo(o: Obra, elegidas: readonly string[]): string {
  return o.alcaldias.find((a) => elegidas.includes(a)) ?? o.alcaldias[0] ?? 'Sin alcaldía';
}
/** Alcaldías por las que pasa la obra (14 dic 2026: las líneas cruzan varias), con la de su grupo primero. */
export function alcaldiasQueToca(o: Obra, elegidas: readonly string[]): string {
  const a = alcaldiaDeGrupo(o, elegidas);
  return [a, ...o.alcaldias.filter((x) => x !== a)].join(', ');
}
export const cruzaAlcaldias = (o: Obra) => o.alcaldias.length > 1;
/** ¿La columna Alcaldía va en todas las tablas? Si no (agrupado por alcaldía o una sola), solo en las que traen una obra que cruza a otra. */
export const alcaldiaEnTodas = (o: OpcionesReporte, ctx: Contexto) => !nivelesEfectivos(o.listado, ctx).includes('alcaldia') && ctx.alcaldias.length > 1;
/** Agrupación efectiva: auto = por alcaldía si todo es de un programa (y hay varias alcaldías); si no, por programa. */
export function agruparEfectivo(a: Agrupar, ctx: Contexto): Exclude<Agrupar, 'auto'> {
  if (a !== 'auto') return a;
  if (ctx.programas.length <= 1) return ctx.alcaldias.length > 1 ? 'alcaldia' : 'ninguno';
  return 'programa';
}
const NIVELES_DE: Record<Exclude<Agrupar, 'auto' | 'varios'>, Nivel[]> = {
  programa: ['programa'], alcaldia: ['alcaldia'], 'alcaldia-programa': ['alcaldia', 'programa'], dg: ['dg'], 'dg-programa': ['dg', 'programa'],
  anio: ['anio'], estatus: ['estatus'], ninguno: []
};
/** Niveles del listado, de afuera hacia adentro: los de la opción elegida o, con «varios», los que eligió el usuario. */
export function nivelesEfectivos(l: OpcionesListado, ctx: Contexto): Nivel[] {
  const ag = agruparEfectivo(l.agrupar, ctx);
  return ag === 'varios' ? limpiarNiveles(l.niveles) : NIVELES_DE[ag];
}
/** Columnas que se ven: se esconde la del dato por el que se agrupa, Programa con uno solo, Alcaldía con una sola (salvo que alguna obra cruce a otra),
 *  Estatus con un solo estatus elegido, DG con una sola Dirección General elegida y Monto sin montos. Con orden por monto, la columna Monto sale siempre. */
export function columnasEfectivas(o: OpcionesReporte, ctx: Contexto): Columna[] {
  const nv = nivelesEfectivos(o.listado, ctx);
  return COLUMNAS.map((c) => c.id).filter((c) => {
    if (c === 'monto') return o.conMontos && (o.listado.columnas.monto || o.listado.orden === 'monto');
    if (!o.listado.columnas[c]) return false;
    // Número dentro del grupo (23 nov 2026): sin grupos sería igual al número del listado.
    if (c === 'numeroGrupo') return nv.length > 0;
    if (c === 'programa') return !nv.includes('programa') && ctx.programas.length > 1;
    if (c === 'alcaldia') return alcaldiaEnTodas(o, ctx) || ctx.obras.some(cruzaAlcaldias);
    if (c === 'estatus') return !nv.includes('estatus') && ctx.etapas.length !== 1;
    if (c === 'dg') return !nv.includes('dg') && ctx.dgsElegidas.length !== 1;
    if (c === 'anio') return !nv.includes('anio');
    if (COLUMNAS_PROYECTO.includes(c)) return ctx.obras.some((x) => x.sipro);
    return true;
  });
}
/** ¿Cada grupo de afuera empieza en hoja nueva? auto: sí por programa, Dirección General o año, o con dos niveles o más. */
export const hojaPorGrupoEfectiva = (o: OpcionesListado, niveles: readonly Nivel[]) =>
  o.hojaPorGrupo === 'auto' ? niveles.length >= 2 || niveles[0] === 'programa' || niveles[0] === 'dg' || niveles[0] === 'anio' : o.hojaPorGrupo === 'si';

/* ── Grupos del listado (13 nov 2026): un nivel a la vez; el listado los anida ─ */

export type ClaveGrupo = string | number | null;
export interface Grupo { clave: ClaveGrupo; obras: Obra[] }
const ESTATUS_GRUPO: (Etapa | null)[] = ['inaugurada', 'terminada', 'obra', 'proyecto', 'planeacion', null];
/** Grupos de un nivel, en su orden: programas (orden elegido), alcaldías (orden elegido), Direcciones Generales (de más
 *  a menos obras, «sin DG» al final), años (del más antiguo al más reciente, «sin año» al final) o estatus. Sin grupos vacíos. */
export function gruposDe(nivel: Nivel, lista: Obra[], f: FiltroReporte, o: Pick<OpcionesReporte, 'ordenProgramas' | 'ordenAlcaldias'>): Grupo[] {
  const por = (claves: ClaveGrupo[], de: (x: Obra) => ClaveGrupo) => claves.map((clave) => ({ clave, obras: lista.filter((x) => de(x) === clave) })).filter((g) => g.obras.length > 0);
  switch (nivel) {
    case 'programa': return por(ordenarProgramas([...new Set(lista.map((x) => x.programa))], lista, o.ordenProgramas), (x) => x.programa);
    case 'alcaldia': {
      const de = (x: Obra) => alcaldiaDeGrupo(x, f.alcaldias);
      return por(ordenarAlcaldias([...new Set(lista.map(de))], lista, f.alcaldias, o.ordenAlcaldias), de);
    }
    case 'dg': return por(dgsDe(lista), (x) => x.dg);
    case 'anio': return por([...new Set(lista.map((x) => x.anio))].sort((a, b) => (a ?? Infinity) - (b ?? Infinity)), (x) => x.anio);
    case 'estatus': return por(ESTATUS_GRUPO, (x) => x.etapa);
  }
}
/** Nombre de un grupo (`corto`: el que va en la ruta «DGCOP › Año 2025 › …»). */
export function nombreGrupo(nivel: Nivel, clave: ClaveGrupo, corto = false): string {
  switch (nivel) {
    case 'programa': { const p = PROGRAMA.get(String(clave)); return (corto ? p?.corto : p?.nombre) ?? String(clave); }
    case 'alcaldia': return String(clave);
    case 'dg': { const g = dgDe(clave as string | null); return g ? (corto ? g.corto : g.nombre) : 'Sin Dirección General registrada'; }
    case 'anio': return clave == null ? 'Sin año registrado' : `Año ${clave}`;
    case 'estatus': return clave ? ETAPA.get(clave as Etapa)!.nombre : 'Sin clasificar (sin estatus de SICOPS)';
  }
}
/** Obras del listado en el orden en que salen (mismos grupos y orden que la tabla). De aquí sale el número de cada
 *  obra, que comparten el listado, el mapa («Números en el mapa») y la hoja «Obras» del Excel. */
export const ordenListado = (obras: Obra[], filtro: FiltroReporte, o: OpcionesReporte): Obra[] => tablasListado(obras, filtro, o).flat();
/** Las tablas del listado (los grupos del último nivel), en orden y cada una con sus obras ordenadas. Sin grupos, una sola. */
export function tablasListado(obras: Obra[], filtro: FiltroReporte, o: OpcionesReporte): Obra[][] {
  const nombre = (x: Obra) => o.ediciones[x.id]?.nombre?.trim() || conCaja(x.titulo, x.nombre, o.caja);
  const monto = montosDelReporte(obras, o.ediciones).de;
  const recorrer = (lista: Obra[], nv: readonly Nivel[]): Obra[][] =>
    nv.length ? gruposDe(nv[0], lista, filtro, o).flatMap((g) => recorrer(g.obras, nv.slice(1))) : [ordenarObras(lista, o.listado.orden, o.conMontos, nombre, monto)];
  return recorrer(obras, nivelesEfectivos(o.listado, contexto(obras, filtro)));
}
/** id → número de la obra en el listado (1, 2, 3…). */
export const numerosListado = (obras: Obra[], filtro: FiltroReporte, o: OpcionesReporte): Record<string, number> =>
  Object.fromEntries(ordenListado(obras, filtro, o).map((x, i) => [x.id, i + 1]));
/** id → número de la obra dentro de su grupo (23 nov 2026): 1, 2, 3… y vuelve a empezar en el grupo siguiente
 *  (el del último nivel: si se agrupa por alcaldía y, dentro, por programa, cuenta dentro de cada programa). */
export const numerosEnGrupo = (obras: Obra[], filtro: FiltroReporte, o: OpcionesReporte): Record<string, number> =>
  Object.fromEntries(tablasListado(obras, filtro, o).flatMap((t) => t.map((x, i) => [x.id, i + 1] as [string, number])));
/** Encabezados de los números (30 nov 2026, para ocupar menos): el del listado es «CONS» y el de dentro del grupo, «#». */
export const ENCABEZADO_CONS = 'CONS';
export const ENCABEZADO_GRUPO = '#';

const ORDEN_ETAPA: Record<Etapa, number> = { inaugurada: 0, terminada: 1, obra: 2, proyecto: 3, planeacion: 4 };
/** Orden de las obras dentro de cada grupo. auto: estatus (inaugurada → en planeación) y, dentro, de mayor a menor avance. */
export function ordenarObras(lista: Obra[], orden: OrdenObras, conMontos: boolean, nombre: (o: Obra) => string, monto: (o: Obra) => number | null = montoDe): Obra[] {
  const porNombre = (a: Obra, b: Obra) => nombre(a).localeCompare(nombre(b), 'es');
  const efectivo = orden === 'monto' && !conMontos ? 'auto' : orden;
  const c = [...lista];
  switch (efectivo) {
    case 'nombre': return c.sort(porNombre);
    case 'avance': return c.sort((a, b) => (b.avance ?? -1) - (a.avance ?? -1) || porNombre(a, b));
    case 'anio': return c.sort((a, b) => (b.anio ?? 0) - (a.anio ?? 0) || porNombre(a, b));
    case 'monto': return c.sort((a, b) => (monto(b) ?? -1) - (monto(a) ?? -1) || porNombre(a, b));
    default: return c.sort((a, b) => (a.etapa ? ORDEN_ETAPA[a.etapa] : 9) - (b.etapa ? ORDEN_ETAPA[b.etapa] : 9) || (b.avance ?? b.sipro?.avance ?? -1) - (a.avance ?? a.sipro?.avance ?? -1) || porNombre(a, b));
  }
}

/** Programas (ids) en el orden elegido: índice del informe, de más a menos obras o A–Z. «Otras acciones» al final. */
export function ordenarProgramas(ids: string[], obras: Obra[], orden: OrdenProgramas): string[] {
  const n = new Map<string, number>();
  for (const o of obras) n.set(o.programa, (n.get(o.programa) ?? 0) + 1);
  const nombre = (id: string) => PROGRAMA.get(id)?.nombre ?? id;
  const otra = (id: string) => Number(esOtraAccion({ programa: id }));
  return [...ids].sort((a, b) => otra(a) - otra(b) || (
    orden === 'obras' ? (n.get(b) ?? 0) - (n.get(a) ?? 0) || nombre(a).localeCompare(nombre(b), 'es')
      : orden === 'alfabetico' ? nombre(a).localeCompare(nombre(b), 'es')
        : lugarDe(a).orden - lugarDe(b).orden || nombre(a).localeCompare(nombre(b), 'es')));
}
export function ordenarAlcaldias(nombres: string[], obras: Obra[], elegidas: readonly string[], orden: OrdenAlcaldias): string[] {
  const n = new Map<string, number>();
  for (const o of obras) { const a = alcaldiaDeGrupo(o, elegidas); n.set(a, (n.get(a) ?? 0) + 1); }
  return [...nombres].sort((a, b) => Number(a === 'Sin alcaldía') - Number(b === 'Sin alcaldía') || (orden === 'obras' ? (n.get(b) ?? 0) - (n.get(a) ?? 0) : 0) || a.localeCompare(b, 'es'));
}

/* ── Montos (opción «Con montos», apagada al abrir) ──────────────────────── */

/** ¿Es el monto de la obra? «MONTO DE INVERSION» o, en Repavimentación (14 dic 2026), «MONTO DE LA OBRA». */
export const esMontoInversion = (i: { indicador: string }) => /MONTO DE (INVERSI|LA OBRA)/i.test(i.indicador);
/** Monto registrado en la información general. Si una obra trajera los dos, manda el de inversión. null si no hay. */
export function montoDe(o: Obra): number | null {
  const l = o.info.filter((i) => esMontoInversion(i) && i.valor != null && i.valor > 0);
  return (l.find((i) => /INVERSI/i.test(i.indicador)) ?? l[0])?.valor ?? null;
}
/** Clave para contar una sola vez: las UT de Yólotl repiten el monto y los alcances del polígono (pueblo) completo. */
export const claveUnica = (o: Obra) => (o.pueblo ? `pueblo:${o.pueblo.clave}` : o.id);

/** Montos del reporte (18 nov 2026): el corregido a mano en «Corregir» o, si no, el registrado. En Yólotl el monto es del
 *  pueblo completo: corregirlo en una de sus UT lo corrige en todas (y se sigue contando una vez). */
export interface MontosReporte {
  de: (o: Obra) => number | null; corregida: (o: Obra) => boolean; hay: boolean;
  /** ¿Se cuenta solo la parte del tramo dentro de la alcaldía? (monto registrado × parte < 1) */
  recortada: (o: Obra) => boolean;
}
/** `parte` (19 nov 2026, ficha de alcaldía): la fracción de cada obra que se cuenta; en las líneas que cruzan a otra alcaldía
 *  (Camina libre, Repavimentación) el monto registrado se cuenta en proporción a su tramo dentro, como los km. Lo corregido a
 *  mano en el reporte se usa tal cual. */
export function montosDelReporte(obras: Obra[], ediciones: Record<string, EdicionObra>, parte?: (o: Obra) => number): MontosReporte {
  const escritos = new Map<string, number>();
  for (const o of obras) { const v = leerMonto(ediciones[o.id]?.monto); if (v != null) escritos.set(claveUnica(o), v); }
  const fr = (o: Obra) => (parte ? parte(o) : 1);
  return {
    de: (o) => { const e = escritos.get(claveUnica(o)); if (e != null) return e; const m = montoDe(o); return m == null ? null : m * fr(o); },
    corregida: (o) => escritos.has(claveUnica(o)),
    recortada: (o) => !escritos.has(claveUnica(o)) && montoDe(o) != null && fr(o) < 1,
    hay: escritos.size > 0
  };
}

/** Totales escritos a mano de un reporte .json (o nada, en los de antes): solo textos. */
export function limpiarTotalesMonto(x: unknown): TotalesMontoEscritos {
  const t = (x && typeof x === 'object' ? x : {}) as Partial<TotalesMontoEscritos>;
  const programas = t.programas && typeof t.programas === 'object' ? Object.fromEntries(Object.entries(t.programas).filter(([, v]) => typeof v === 'string')) : {};
  return { activo: t.activo === true, total: typeof t.total === 'string' ? t.total : '', programas };
}
/** Totales escritos a mano (opción «Cambiar los montos totales»). */
export interface TotalesMontoEscritos { activo: boolean; total: string; programas: Record<string, string> }
export interface MontoSuma { total: number; conMonto: number; sinMonto: number; escrito: boolean }
/** Monto de un programa en el reporte: el escrito a mano (si se activó) o la suma de sus obras (con lo corregido). */
export function montoDePrograma(o: Pick<OpcionesReporte, 'totalesMonto'>, programa: string, lista: Obra[], de: (x: Obra) => number | null = montoDe): MontoSuma {
  const s = sumaMontos(lista, de);
  const escrito = o.totalesMonto.activo ? leerMonto(o.totalesMonto.programas[programa]) : null;
  return escrito != null ? { ...s, total: escrito, escrito: true } : { ...s, escrito: false };
}
/** Monto total del reporte (obras sin «Otras acciones»): el escrito a mano; si no, la suma por programa
 *  (con los totales de programa escritos a mano) o, sin nada escrito, la suma de las obras. */
export function montoTotalReporte(o: Pick<OpcionesReporte, 'totalesMonto'>, contadas: Obra[], de: (x: Obra) => number | null = montoDe): MontoSuma {
  const s = sumaMontos(contadas, de);
  const t = o.totalesMonto;
  const escrito = t.activo ? leerMonto(t.total) : null;
  if (escrito != null) return { ...s, total: escrito, escrito: true };
  const programas = [...new Set(contadas.map((x) => x.programa))];
  if (!t.activo || !programas.some((p) => leerMonto(t.programas[p]) != null)) return { ...s, escrito: false };
  const porPrograma = programas.map((p) => montoDePrograma(o, p, contadas.filter((x) => x.programa === p), de));
  return { ...s, total: porPrograma.reduce((x, m) => x + m.total, 0), conMonto: Math.max(s.conMonto, porPrograma.some((m) => m.escrito) ? 1 : 0), escrito: true };
}

/** Suma de montos contando cada obra (o pueblo de Yólotl) una sola vez. `de`: el monto de cada obra (el corregido, si lo hay). */
export function sumaMontos(obras: Obra[], de: (o: Obra) => number | null = montoDe): { total: number; conMonto: number; sinMonto: number } {
  const vistos = new Set<string>();
  let total = 0, conMonto = 0, sinMonto = 0;
  for (const o of obras) {
    const k = claveUnica(o);
    if (vistos.has(k)) continue;
    vistos.add(k);
    const m = de(o);
    if (m == null) sinMonto++; else { total += m; conMonto++; }
  }
  return { total, conMonto, sinMonto };
}
/** Avisos de monto por obra: sin monto, menor a $50,000 o el mismo monto repetido en el programa. */
export function avisosMonto(obras: Obra[], de: (o: Obra) => number | null = montoDe): Map<string, string> {
  const avisos = new Map<string, string>();
  const repetidos = new Map<string, Set<string>>();
  for (const o of obras) {
    const m = de(o);
    if (m == null) continue;
    const k = `${o.programa}|${m}`;
    repetidos.set(k, (repetidos.get(k) ?? new Set()).add(claveUnica(o)));
  }
  for (const o of obras) {
    const m = de(o);
    if (m == null) avisos.set(o.id, 'Sin monto registrado');
    else if (m < 50000) avisos.set(o.id, 'Monto menor a $50,000');
    else if ((repetidos.get(`${o.programa}|${m}`)?.size ?? 0) > 1) avisos.set(o.id, 'Mismo monto que otra obra del programa');
    if (o.pueblo && m != null) avisos.set(o.id, `Monto del pueblo completo (${o.pueblo.nombre}); se cuenta una vez`);
  }
  return avisos;
}

/* ── Indicadores y alcances por obra (hoja «porobra», 19 nov 2026) ─────────── */

/** ¿La obra tiene indicadores (información general) o alcances registrados? */
export const tieneDetalle = (o: Obra) => o.info.length > 0 || o.alcances.some((a) => a.cantidad != null && !!a.concepto);
export interface IndicadorObra { indicador: string; valor: number | null; texto: string | null; unidad: string; fuente: string; fecha: string | null; corregido?: boolean }
/** Indicadores de una obra para la tarjeta, con el monto de inversión siempre primero (19 nov 2026: como en la ficha
 *  ejecutiva del SIG, va aunque el reporte no lleve «Con montos»). El monto corregido a mano en este reporte (si lo hay)
 *  reemplaza al registrado. */
export function indicadoresDeObra(x: Obra, montos?: MontosReporte): IndicadorObra[] {
  const lista: IndicadorObra[] = x.info.map((i) => ({ ...i, unidad: i.unidad ?? '' }));
  const i = lista.findIndex(esMontoInversion);
  const registrado = i >= 0 ? lista.splice(i, 1)[0] : null;
  const m = montos?.corregida(x) ? montos.de(x) : null;
  if (m != null) lista.unshift({ indicador: registrado?.indicador ?? 'MONTO DE INVERSION', valor: m, texto: null, unidad: registrado?.unidad || 'PESOS', fuente: 'Corregido en este reporte', fecha: null, corregido: true });
  else if (registrado) lista.unshift(registrado);
  return lista;
}
/** «1,610,148 pesos (con IVA)» → «$1,610,148 con IVA»; lo demás, la cifra y su unidad en minúsculas («63 luminarias»). */
export function valorIndicador(i: Pick<IndicadorObra, 'valor' | 'texto' | 'unidad'>): string {
  if (i.valor == null) return i.texto ?? 'Sin dato';
  if (/PESOS/i.test(i.unidad)) return `$${i.valor.toLocaleString('es-MX', { maximumFractionDigits: 2 })}${/CON IVA/i.test(i.unidad) ? ' con IVA' : /SIN IVA/i.test(i.unidad) ? ' sin IVA' : ''}`;
  return `${i.valor.toLocaleString('es-MX', { maximumFractionDigits: 2 })} ${i.unidad.toLowerCase()}`.trim();
}

/* ── Metas «por definir» ─────────────────────────────────────────────────── */

/**
 * Obras que faltan para la meta de un programa y aún no están registradas (METAS de modelo.ts: Parques Alegría,
 * Puentes peatonales). El visor las suma a su marcador; el reporte NO las lista (no tienen nombre, estatus ni
 * ubicación), pero las menciona para que las cifras cuadren con el visor (fichas de programa y de toda la Ciudad). Sin ubicación, no aplican si se
 * filtra por alcaldía o colonia; tampoco con filtro de estatus (no tienen) ni si se quitó su programa o su eje.
 */
export function porDefinirReporte(todas: Obra[], f: FiltroReporte, tipo: TipoFicha = 'programa'): PorDefinir[] {
  if (tipo === 'obra' || f.alcaldias.length || f.uts.length || f.sectores?.length || f.coloniasReg.length) return [];
  return porDefinir(todas, { etapas: f.etapas, anios: f.anios, programas: [], dgs: f.dgs })
    .filter((x) => !f.programasFuera.includes(x.programa) && (!f.ejes.length || f.ejes.includes(lugarDe(x.programa).eje?.n ?? 0)));
}
/** «Además, 49 obras por definir (sin referencia geográfica; cuentan para la meta): Parques Alegría 15 y Puentes peatonales 34.» */
export function textoPorDefinir(lista: { programa: string; faltan: number }[], alFinal = false): string | null {
  if (!lista.length) return null;
  const total = lista.reduce((t, x) => t + x.faltan, 0);
  return `Incluye ${total.toLocaleString('es-MX')} ${total === 1 ? 'obra' : 'obras'} por definir, sin referencia geográfica, que cuentan para la meta de su programa y ${alFinal ? 'van al final del listado como «Por definir»' : 'no se listan'}: ${unir(lista.map((x) => `${PROGRAMA.get(x.programa)?.corto ?? x.programa} ${x.faltan.toLocaleString('es-MX')}`))}.`;
}

/* ── Textos automáticos ──────────────────────────────────────────────────── */

export const unir = (xs: readonly string[], y = 'y') => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${y} ${xs[xs.length - 1]}` : xs[0] ?? '');
const nombreEtapa = (e: Etapa, n: number) => (n === 1 ? ETAPA.get(e)!.singular : ETAPA.get(e)!.nombre).toLowerCase();

/** Título automático de una ficha de programa: los programas si son hasta 3; si no, «N programas». */
export function tituloAuto(programas: string[]): string {
  const nombres = programas.filter((p) => !esOtraAccion({ programa: p })).map((p) => PROGRAMA.get(p)?.nombre ?? p);
  return nombres.length >= 1 && nombres.length <= 3 ? unir(nombres) : nombres.length ? `${nombres.length} programas` : 'Obras y programas';
}
/** Nombres legibles de las UT o colonias elegidas, en orden alfabético. */
function nombresElegidos(obras: Obra[], claves: string[], de: (o: Obra) => { clave: string; nombre: string }[]): string[] {
  const m = new Map<string, string>();
  for (const o of obras) for (const c of de(o)) if (claves.includes(c.clave) && !c.clave.startsWith('__')) m.set(c.clave, c.nombre);
  return [...m.values()].sort((a, b) => a.localeCompare(b, 'es'));
}
export interface Autos { ficha: string; titulo: string; lugar: string }
/**
 * Textos automáticos de cada tipo de ficha (cada campo vacío del paso 4 toma estos):
 *   ciudad → título: Ciudad de México; lugar: las alcaldías con obras («Las 16 alcaldías»)
 *   alcaldía → título: las alcaldías; lugar: Ciudad de México
 *   programa → título: los programas; lugar: las alcaldías elegidas o la Ciudad de México
 *   UT / colonia → título: las UT o colonias elegidas; lugar: sus alcaldías
 *   obra → título: el nombre de la obra; lugar: su colonia (UT) y alcaldía
 */
export function autos(tipo: TipoFicha, obras: Obra[], f: FiltroReporte): Autos {
  const ficha = fichaDe(tipo);
  const alcElegidas = f.alcaldias.length ? f.alcaldias : null;
  const alcObras = [...new Set(obras.map((o) => alcaldiaDeGrupo(o, f.alcaldias)).filter((a) => a !== 'Sin alcaldía'))].sort((a, b) => a.localeCompare(b, 'es'));
  const textoAlc = (xs: string[]) => (xs.length <= 3 ? unir(xs) : `${xs.length} alcaldías`);
  const cuantos = (xs: string[], uno: string, varios: string) => (xs.length <= 2 ? unir(xs) : `${xs.length} ${xs.length === 1 ? uno : varios}`);
  switch (tipo) {
    case 'obra': {
      const o = obras[0];
      return { ficha, titulo: o ? o.titulo : 'Obra', lugar: o ? [o.colonia, o.alcaldias.join(' y ')].filter(Boolean).join(' · ') || 'Sin ubicación registrada' : '' };
    }
    case 'programa':
      return { ficha, titulo: tituloAuto([...new Set(obras.map((o) => o.programa))]), lugar: alcElegidas ? textoAlc(alcElegidas) : 'Ciudad de México' };
    case 'ciudad':
      return { ficha, titulo: 'Ciudad de México', lugar: alcObras.length === 1 ? alcObras[0] : alcObras.length === 16 ? 'Las 16 alcaldías' : alcObras.length ? `${alcObras.length} alcaldías` : 'Ciudad de México' };
    case 'alcaldia':
      return { ficha, titulo: alcElegidas ? textoAlc(alcElegidas) : 'Ciudad de México', lugar: 'Ciudad de México' };
    case 'ut': {
      const n = nombresElegidos(obras, f.uts, utsDe);
      return { ficha, titulo: n.length ? cuantos(n, 'Unidad Territorial', 'Unidades Territoriales') : 'Unidades Territoriales', lugar: textoAlc(alcElegidas ?? alcObras) || 'Ciudad de México' };
    }
    case 'sector': {
      const n = nombresElegidos(obras, f.sectores, sectoresDe);
      return { ficha, titulo: n.length ? cuantos(n, 'cuadrante', 'cuadrantes') : 'Cuadrantes', lugar: textoAlc(alcElegidas ?? alcObras) || 'Ciudad de México' };
    }
    case 'colonia': {
      const n = nombresElegidos(obras, f.coloniasReg, coloniaRegDe);
      return { ficha, titulo: n.length ? cuantos(n, 'colonia', 'colonias') : 'Colonias', lugar: textoAlc(alcElegidas ?? alcObras) || 'Ciudad de México' };
    }
  }
}
/** Fecha larga en hora de la Ciudad de México. */
export const fechaHoy = (d = new Date()) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'America/Mexico_City' });
/** AAAA-MM-DD en hora de la Ciudad de México (para nombres de archivo). */
export const fechaArchivo = (d = new Date()) => d.toLocaleDateString('en-CA', { timeZone: 'America/Mexico_City' });

/** «Vas a generar la ficha de alcaldía de Coyoacán: 225 obras · 20 programas · sin montos». */
/** `faltan`: metas «por definir»; se suman a la cifra de obras, como en el visor (13 nov 2026). `detalleFaltan` = false
 *  cuando el detalle ya va aparte (la ficha impresa lo da por programa con `textoPorDefinir`). */
export function frase(tipo: TipoFicha, obras: Obra[], f: FiltroReporte, conMontos: boolean, faltan = 0, cerca?: { n: number; radio: number }, detalleFaltan = true): string {
  const a = autos(tipo, obras, f);
  if (tipo === 'obra') {
    if (!obras.length) return 'Elige la obra en el paso 1.';
    return [`Vas a generar la ficha de la obra «${a.titulo}»`, cerca ? (cerca.radio > 0 ? `${cerca.n.toLocaleString('es-MX')} ${cerca.n === 1 ? 'obra cercana' : 'obras cercanas'} a ${textoRadio(cerca.radio)}` : 'sin búfer') : null, conMontos ? 'con monto' : 'sin monto'].filter(Boolean).join(' · ');
  }
  const contadas = obras.filter((o) => !esOtraAccion(o));
  const otras = obras.length - contadas.length;
  const n = contadas.length + faltan;
  const etapas = f.etapas.length ? ` ${unir(f.etapas.map((e) => nombreEtapa(e, n)), 'o')}` : '';
  const programas = new Set(obras.map((o) => o.programa)).size;
  const donde = tipo === 'programa' || tipo === 'ut' || tipo === 'sector' || tipo === 'colonia' ? ` (${a.lugar})` : '';
  // «ficha de alcaldía de Tlalpan», «ficha de programa de Mercados», «ficha de la Unidad Territorial X» o «ficha de 9 Unidades Territoriales».
  const uno = (tipo === 'ut' ? f.uts : tipo === 'sector' ? f.sectores : f.coloniasReg).length === 1;
  const que = tipo === 'ciudad' ? 'ficha de toda la Ciudad de México' : tipo === 'ut' ? `ficha de ${uno ? 'la Unidad Territorial ' : ''}${a.titulo}` : tipo === 'sector' ? `ficha ${uno ? 'del ' : 'de '}${a.titulo}` : tipo === 'colonia' ? `ficha de ${uno ? 'la colonia ' : ''}${a.titulo}` : `${a.ficha.toLowerCase()} de ${a.titulo}`;
  const partes = [
    `Vas a generar la ${que}${donde}: ${n.toLocaleString('es-MX')} ${n === 1 ? 'obra' : 'obras'}${etapas}`,
    `${programas} ${programas === 1 ? 'programa' : 'programas'}`,
    f.anios.length ? `de ${unir([...f.anios].sort().map(String))}` : null,
    f.dgs.length ? `${f.dgs.length === 1 ? 'Dirección General' : 'Direcciones Generales'} ${unir([...f.dgs].sort().map((d) => dgDe(d)!.corto))}` : null,
    f.ejes.length ? (f.ejes.length === 1 ? (f.ejes[0] ? `eje ${f.ejes[0]}` : OTRAS.nombre.toLowerCase()) : `${f.ejes.length} ejes`) : null,
    faltan && detalleFaltan ? `incluye ${faltan.toLocaleString('es-MX')} por definir (metas sin ubicación; no se listan)` : null,
    otras ? `+ ${otras} ${otras === 1 ? 'obra adicional' : 'obras adicionales'}` : null,
    f.quitadas.length ? `${f.quitadas.length} ${f.quitadas.length === 1 ? 'obra quitada' : 'obras quitadas'}` : null,
    f.sinAlcances ? 'solo obras sin alcances de obra registrados' : null,
    conMontos ? 'con montos' : 'sin montos'
  ];
  return partes.filter(Boolean).join(' · ');
}

/** Nombre según el estilo: título (como en el visor), como viene en la base o en MAYÚSCULAS. */
export function conCaja(titulo: string, base: string, caja: Caja): string {
  if (caja === 'base') return base;
  if (caja === 'mayusculas') return titulo.toLocaleUpperCase('es-MX');
  return titulo;
}

/** Párrafos de un texto libre (separados por una línea en blanco). */
export const parrafos = (t: string) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);

/* ── Hojas extra y notas libres (pedido del 10 nov 2026) ─────────────────────
   El usuario agrega hojas con título y bloques de texto, imagen o video, y elige después de qué hoja van.
   Un PDF no reproduce video: el bloque de video lleva su liga (se abre con clic en el PDF) y una imagen de portada. */
export type TipoBloque = 'texto' | 'imagen' | 'video';
export interface BloqueExtra {
  id: string;
  tipo: TipoBloque;
  /** Texto del bloque (párrafos separados por una línea en blanco). */
  texto: string;
  /** Imagen (data URL ya reducida) o portada del video. */
  imagen: string | null;
  /** Pie de la imagen o título del video. */
  pie: string;
  /** Liga del video. */
  liga: string;
  ancho: 'completo' | 'mitad';
}
export interface HojaExtra { id: string; titulo: string; despues: HojaId | 'inicio'; bloques: BloqueExtra[] }
const idNuevo = () => `x${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
export const nuevoBloque = (tipo: TipoBloque): BloqueExtra => ({ id: idNuevo(), tipo, texto: '', imagen: null, pie: '', liga: '', ancho: 'completo' });
export const nuevaHojaExtra = (despues: HojaId | 'inicio'): HojaExtra => ({ id: idNuevo(), titulo: '', despues, bloques: [nuevoBloque('texto')] });
/** Liga utilizable (http o https); sin esquema se le pone https://. null si no parece liga. */
export function ligaValida(l: string): string | null {
  const t = l.trim();
  if (!t) return null;
  const conEsquema = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  try {
    const u = new URL(conEsquema);
    return (u.protocol === 'https:' || u.protocol === 'http:') && u.hostname.includes('.') ? u.href : null;
  } catch {
    return null;
  }
}
/** El bloque tiene algo que mostrar. */
export const bloqueConContenido = (b: BloqueExtra) => (b.tipo === 'texto' ? !!b.texto.trim() : b.tipo === 'imagen' ? !!b.imagen : !!ligaValida(b.liga) || !!b.imagen);
export const hojaExtraConContenido = (h: HojaExtra) => !!h.titulo.trim() || h.bloques.some(bloqueConContenido);
export type PiezaReporte = { hoja: HojaId } | { extra: HojaExtra };
/** Intercala las hojas extra entre las hojas activas: cada una va después de la hoja elegida; si esa hoja no sale,
 *  después de la última activa que la antecede en el orden; si no hay ninguna, al principio (después de la portada). */
export function colocarExtras(activas: readonly HojaId[], ordenCompleto: readonly HojaId[], extras: readonly HojaExtra[]): PiezaReporte[] {
  const ancla = (e: HojaExtra): HojaId | 'inicio' => {
    if (e.despues === 'inicio' || activas.includes(e.despues)) return e.despues;
    const i = ordenCompleto.indexOf(e.despues);
    return ordenCompleto.slice(0, Math.max(0, i)).reverse().find((h) => activas.includes(h)) ?? 'inicio';
  };
  const validas = extras.filter(hojaExtraConContenido);
  const tras = (a: HojaId | 'inicio') => validas.filter((e) => ancla(e) === a).map((extra) => ({ extra }));
  const r: PiezaReporte[] = [];
  const conPortada = activas[0] === 'portada';
  if (!conPortada) r.push(...tras('inicio'));
  activas.forEach((h, i) => {
    r.push({ hoja: h });
    if (i === 0 && conPortada) r.push(...tras('inicio'));
    r.push(...tras(h));
  });
  return r;
}

/* ── Lo que se recuerda en este equipo: solo el estilo y el listado ───────── */

const CLAVE_ESTILO = 'obras-crear-reporte-estilo-v1';
export function leerEstilo(): OpcionesReporte {
  try {
    const c = JSON.parse(localStorage.getItem(CLAVE_ESTILO) ?? 'null') as Partial<OpcionesReporte> | null;
    if (!c || typeof c !== 'object') return OPCIONES_INICIALES;
    const uno = <T extends string>(v: unknown, validos: readonly T[], defecto: T): T => (validos.includes(v as T) ? (v as T) : defecto);
    const l = (c.listado ?? {}) as Partial<OpcionesListado>;
    return {
      ...OPCIONES_INICIALES,
      color: PALETAS.some((p) => p.base === c.color) ? c.color! : OPCIONES_INICIALES.color,
      caja: uno(c.caja, ['titulo', 'base', 'mayusculas'] as const, 'titulo'),
      ordenProgramas: uno(c.ordenProgramas, ['indice', 'obras', 'alfabetico'] as const, 'indice'),
      ordenAlcaldias: uno(c.ordenAlcaldias, ['alfabetico', 'obras'] as const, 'alfabetico'),
      colorMapa: uno(c.colorMapa, ['programa', 'estatus'] as const, 'programa'),
      baseMapa: uno(c.baseMapa, BASES_MAPA.map((b) => b.id), 'gris'),
      papel: uno(c.papel, PAPELES.map((b) => b.id), 'carta'),
      orientacion: uno(c.orientacion, ORIENTACIONES.map((b) => b.id), 'mixta'),
      numerarMapa: c.numerarMapa === true,
      grafica: uno(c.grafica, GRAFICAS.map((g) => g.id), 'no'),
      listado: {
        agrupar: uno(l.agrupar, ['auto', 'programa', 'alcaldia', 'alcaldia-programa', 'dg', 'dg-programa', 'anio', 'estatus', 'ninguno', 'varios'] as const, 'auto'),
        niveles: limpiarNiveles(l.niveles),
        columnas: { ...LISTADO_INICIAL.columnas, ...Object.fromEntries(Object.entries(l.columnas ?? {}).filter(([k, v]) => k in LISTADO_INICIAL.columnas && typeof v === 'boolean')) },
        orden: uno(l.orden, ['auto', 'nombre', 'avance', 'anio'] as const, 'auto'),
        hojaPorGrupo: uno(l.hojaPorGrupo, ['auto', 'si', 'no'] as const, 'auto'),
        complemento: typeof l.complemento === 'boolean' ? l.complemento : true,
        porDefinir: l.porDefinir === true,
        enProyecto: l.enProyecto !== false,
        enProyectoMapa: l.enProyectoMapa !== false
      }
    };
  } catch {
    return OPCIONES_INICIALES;
  }
}
export function guardarEstilo(o: OpcionesReporte) {
  try {
    // El orden por monto no se recuerda: «Con montos» siempre arranca apagado.
    const listado = { ...o.listado, orden: o.listado.orden === 'monto' ? 'auto' : o.listado.orden };
    localStorage.setItem(CLAVE_ESTILO, JSON.stringify({ color: o.color, caja: o.caja, ordenProgramas: o.ordenProgramas, ordenAlcaldias: o.ordenAlcaldias, colorMapa: o.colorMapa, baseMapa: o.baseMapa, papel: o.papel, orientacion: o.orientacion, numerarMapa: o.numerarMapa, grafica: o.grafica, listado }));
  } catch {
    /* sin almacenamiento: el estilo dura lo que la página */
  }
}

/** Ejes para el filtro (con «Otras acciones» al final como eje 0). */
export const EJES_FILTRO = [...EJES.map((e) => ({ n: e.n, nombre: e.corto, color: e.color })), { n: 0, nombre: OTRAS.nombre, color: OTRAS.color }];

/* ── Guardar y abrir un reporte (10 nov 2026) ─────────────────────────────
   Se guarda como archivo .json en el equipo del usuario: tipo, filtros, formato y todas las opciones (textos,
   hojas extra con sus imágenes, notas). Al abrirlo, el reporte se arma con los datos del día. */
export interface ReporteGuardado { version: 1; guardado: string; tipo: TipoFicha; formato: string; filtro: FiltroReporte; o: OpcionesReporte }
export function reporteAArchivo(tipo: TipoFicha, formato: string, filtro: FiltroReporte, o: OpcionesReporte): string {
  const r: ReporteGuardado = { version: 1, guardado: new Date().toISOString(), tipo, formato, filtro, o };
  return JSON.stringify(r);
}
/** Lee un reporte guardado; lo que falte o no se reconozca toma el valor inicial. null si el archivo no es un reporte. */
export function leerReporteGuardado(texto: string, obras: Obra[]): { tipo: TipoFicha; formato: string; filtro: FiltroReporte; o: OpcionesReporte } | null {
  try {
    const r = JSON.parse(texto) as Partial<ReporteGuardado>;
    if (!r || r.version !== 1 || !TIPOS.some((t) => t.id === r.tipo) || typeof r.o !== 'object' || typeof r.filtro !== 'object') return null;
    const tipo = r.tipo as TipoFicha;
    const base = filtroInicial(obras, tipo);
    const filtro = { ...base, ...Object.fromEntries(Object.entries(r.filtro!).filter(([k, v]) => k in base && (Array.isArray(v) || v === null || typeof v === 'string' || (k === 'sinAlcances' && typeof v === 'boolean')))) } as FiltroReporte;
    // Estatus del modelo anterior (en_proceso, sin_iniciar, en_proyecto) en reportes guardados antes del 7 dic 2026: se quitan.
    filtro.etapas = (Array.isArray(filtro.etapas) ? filtro.etapas : []).filter((e) => ETAPA.has(e));
    const oo = r.o as Partial<OpcionesReporte>;
    const o: OpcionesReporte = {
      ...OPCIONES_INICIALES, ...oo,
      hojas: { ...OPCIONES_INICIALES.hojas, ...(oo.hojas ?? {}) },
      listado: { ...LISTADO_INICIAL, ...(oo.listado ?? {}), columnas: { ...LISTADO_INICIAL.columnas, ...(oo.listado?.columnas ?? {}) }, niveles: limpiarNiveles(oo.listado?.niveles) },
      encuadresManual: oo.encuadresManual ?? {}, ediciones: oo.ediciones ?? {}, extras: Array.isArray(oo.extras) ? oo.extras : [], notasPrograma: oo.notasPrograma ?? {},
      totalesMonto: limpiarTotalesMonto(oo.totalesMonto),
      comentarios: limpiarComentarios(oo.comentarios),
      hojaMapa: limpiarHojaMapa(oo.hojaMapa)
    };
    return { tipo, formato: typeof r.formato === 'string' ? r.formato : 'personalizado', filtro, o };
  } catch {
    return null;
  }
}
