// Liga los comentarios de programa de SICOPS con la obra que nombran al inicio («GAMBIA. El día…»; 1 dic 2026).
// Es una propuesta: quien arma el reporte la confirma al marcar el comentario, o elige otra obra o ninguna.
import type { Obra } from '../modelo';

export interface Liga { /** La obra propuesta: solo si hay una clara. */ obra: string | null; /** Las que coinciden, para elegir. */ candidatas: string[]; /** exacta: mismo nombre o CCT; parecida: con alguna letra distinta. */ tipo: 'exacta' | 'parecida' | 'varias' | 'posible' | 'ninguna' }

const limpio = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();
const TRATO = new Set(['PROF', 'PROFR', 'PROFRA', 'PROFA', 'PROFESOR', 'PROFESORA', 'DR', 'DRA', 'LIC', 'ING', 'MTRO', 'MTRA', 'MAESTRO', 'MAESTRA', 'GRAL', 'ESC', 'ESCUELA', 'PRIMARIA', 'SECUNDARIA']);
/** Palabras que cuentan del nombre: sin tratamientos; «Centro de Atención Múltiple No. 97» = «CAM 97». */
export const palabrasNombre = (t: string): string[] => limpio(t)
  .replace(/\bCENTRO DE ATENCION MULTIPLE\b|\bC A M\b/g, 'CAM').replace(/\b(NO|NUM|NUMERO)\b(?= \d)/g, ' ').replace(/\b0+(?=\d)/g, '')
  .split(' ').filter((w) => w && !TRATO.has(w));

/** Letras de diferencia (hasta 2; más = 3). */
function distancia(a: string, b: string): number {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > 2) return 3;
  let fila = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const nueva = [i];
    for (let j = 1; j <= b.length; j++) nueva[j] = Math.min(nueva[j - 1] + 1, fila[j] + 1, fila[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    fila = nueva;
  }
  return Math.min(3, fila[b.length]);
}

export function ligarComentario(texto: string, dg: string | null, obras: Obra[]): Liga {
  const deDg = (l: Obra[]) => { const x = dg ? l.filter((o) => o.dg === dg) : []; return x.length ? x : l; };
  const cerrar = (l: Obra[], tipo: 'exacta' | 'parecida'): Liga => {
    const u = deDg(l);
    return u.length === 1 ? { obra: u[0].id, candidatas: l.map((o) => o.id), tipo } : { obra: null, candidatas: u.map((o) => o.id), tipo: 'varias' };
  };
  // La CCT manda.
  const cct = texto.toUpperCase().match(/\b09[A-Z]{3}\d{4}[A-Z]\b/)?.[0];
  if (cct) {
    const l = obras.filter((o) => o.identificador?.toUpperCase() === cct || (o.clave ?? '').toUpperCase().includes(cct));
    if (l.length) return cerrar(l, 'exacta');
  }
  // El nombre va al inicio y en mayúsculas: solo se compara ese tramo.
  const tramo: string[] = [];
  for (const w of texto.trim().split(/\s+/)) {
    if (!/[A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9]/.test(w)) continue;
    const esFin = w !== w.toUpperCase();
    if (esFin) break;
    tramo.push(w);
    if (tramo.length >= 14) break;
  }
  const ini = palabrasNombre(tramo.join(' '));
  if (!ini.length) return { obra: null, candidatas: [], tipo: 'ninguna' };
  const exactas: { o: Obra; n: number }[] = [], parecidas: { o: Obra; n: number; d: number }[] = [];
  for (const o of obras) {
    const p = palabrasNombre(o.nombre);
    if (!p.length) continue;
    // «TÉCNICA 54» = «ESCUELA SECUNDARIA TÉCNICA NO. 54 …»: el tramo completo al inicio del nombre también vale, si trae número.
    const corto = ini.length < p.length && ini.length >= 2 && /\d/.test(ini[ini.length - 1]) && ini.every((w, i) => w === p[i]);
    if (corto) { exactas.push({ o, n: ini.length }); continue; }
    if (p.length > ini.length) continue;
    const ds = p.map((w, i) => (/\d/.test(w) ? (w === ini[i] ? 0 : 3) : distancia(w, ini[i])));
    const total = ds.reduce((t, d) => t + d, 0);
    if (total === 0) exactas.push({ o, n: p.length });
    else if (p.length >= 2 && total <= 2 && ds.every((d, i) => d === 0 || p[i].length >= 4)) parecidas.push({ o, n: p.length, d: total });
  }
  // El nombre más largo que coincide («JUAN RUIZ DE ALARCON Y MENDOZA» antes que «JUAN RUIZ»).
  const largo = (l: { n: number }[]) => Math.max(...l.map((x) => x.n));
  if (exactas.length) return cerrar(exactas.filter((x) => x.n === largo(exactas)).map((x) => x.o), 'exacta');
  if (parecidas.length) {
    const m = parecidas.filter((x) => x.n === largo(parecidas)), d = Math.min(...m.map((x) => x.d));
    return cerrar(m.filter((x) => x.d === d).map((x) => x.o), 'parecida');
  }
  // El nombre de la base es más largo («GERTRUDIS BOCANEGRA» ⊂ «GERTRUDIS BOCANEGRA DE LAZO DE LA VEGA»): solo se sugiere.
  const claveIni = ini.filter((w) => w.length >= 4);
  if (claveIni.length >= 2) {
    const l = deDg(obras.filter((o) => { const p = new Set(palabrasNombre(o.nombre)); return claveIni.every((w) => p.has(w)); }));
    if (l.length) return { obra: null, candidatas: l.map((o) => o.id), tipo: 'posible' };
  }
  return { obra: null, candidatas: [], tipo: 'ninguna' };
}
