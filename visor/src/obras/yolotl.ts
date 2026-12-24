// Yólotl Anáhuac en las fichas (30 nov 2026): creador de reportes y ficha rápida.
import { tituloDe, type Obra } from './modelo';

const limpio = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
/** Yólotl Anáhuac en el reporte (30 nov 2026): cada polígono de un pueblo con varias UT lleva el pueblo antes de su nombre
 *  (si no lo dice ya) y como colonia solo su UT. `uts` no cambia (filtros y mapas). */
export const conPueblo = (obras: Obra[]): Obra[] => obras.map((o) => {
  if (!o.pueblo || o.pueblo.uts < 2) return o;
  const pueblo = o.pueblo.nombre.replace(/\s*\([^)]*\)\s*$/, '').replace(/\s+[IVX]+\s*-\s*[IVX]+$/, '').trim();
  const titulo = limpio(o.titulo).startsWith(limpio(pueblo)) ? o.titulo : `${tituloDe(pueblo)} - ${o.titulo}`;
  return { ...o, titulo, nombre: titulo === o.titulo ? o.nombre : `${pueblo} - ${o.nombre}`, colonia: o.coloniaRegistrada ?? o.colonia };
});
