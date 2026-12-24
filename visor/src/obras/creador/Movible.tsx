// Elementos de la hoja del mapa que se mueven o se quitan (19 nov 2026): logo, título, total de obras, simbología,
// ubicación en la Ciudad y créditos del mapa. En «Mover elementos» (paso 2 › Hoja del mapa) cada uno se arrastra
// en la vista previa y la «×» lo quita (los créditos solo se mueven). La posición se guarda como fracción del ancho
// y alto útiles de la hoja (--cw, --ch), así cae en el mismo lugar en pantalla, al imprimir y si cambia el tamaño.

import React, { useRef } from 'react';
import { X } from 'lucide-react';
import type { ElementoMapa } from './opciones';

export interface Acomodar {
  mover: (id: ElementoMapa, pos: [number, number]) => void;
  quitar: (id: ElementoMapa) => void;
}

/** Valor en pulgadas de una variable CSS de la hoja («25.6in» → 25.6). */
const pulgadas = (el: Element, v: string) => parseFloat(getComputedStyle(el).getPropertyValue(v)) || 0;

export const Movible: React.FC<{
  id: ElementoMapa; nombre: string; pos?: [number, number]; acomodar?: Acomodar; quitable?: boolean; className?: string; children: React.ReactNode;
}> = ({ id, nombre, pos, acomodar, quitable = true, className, children }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [fx, fy] = pos ?? [0, 0];
  const movido = !!(fx || fy);

  const presionar = (ev: React.PointerEvent<HTMLDivElement>) => {
    if (!acomodar || ev.button !== 0 || (ev.target as HTMLElement).closest('.cr-quitar')) return;
    const el = ref.current, hoja = el?.closest<HTMLElement>('.rp-hoja-h');
    if (!el || !hoja) return;
    ev.preventDefault();
    ev.stopPropagation();
    // Los créditos se quedan dentro del mapa; lo demás, dentro de la hoja.
    const caja = (id === 'creditos' ? el.closest<HTMLElement>('.rp-mapa') : null) ?? hoja;
    const rh = hoja.getBoundingClientRect(), rc = caja.getBoundingClientRect(), re = el.getBoundingClientRect();
    // Píxeles de pantalla → fracción del ancho y alto útiles (las mismas medidas con que el CSS lo traslada).
    const pxW = rh.width * (pulgadas(hoja, '--cw') / (pulgadas(hoja, '--hw') || 1)) || 1;
    const pxH = rh.height * (pulgadas(hoja, '--ch') / (pulgadas(hoja, '--hh') || 1)) || 1;
    const x0 = ev.clientX, y0 = ev.clientY;
    let fin: [number, number] | null = null;
    el.setPointerCapture(ev.pointerId);
    el.dataset.arrastrando = '';
    // Límites: no sale de la caja; si ya se salía (una simbología muy larga), no se saca más, pero tampoco se jala de golpe.
    const entre = (v: number, lo: number, hi: number) => Math.min(Math.max(hi, 0), Math.max(Math.min(lo, 0), v));
    const mover = (m: PointerEvent) => {
      const dx = entre(m.clientX - x0, rc.left - re.left, rc.right - re.right);
      const dy = entre(m.clientY - y0, rc.top - re.top, rc.bottom - re.bottom);
      fin = [+(fx + dx / pxW).toFixed(4), +(fy + dy / pxH).toFixed(4)];
      el.dataset.movido = '';
      el.style.setProperty('--dx', String(fin[0]));
      el.style.setProperty('--dy', String(fin[1]));
    };
    const soltar = () => {
      el.removeEventListener('pointermove', mover);
      el.removeEventListener('pointerup', soltar);
      el.removeEventListener('pointercancel', soltar);
      delete el.dataset.arrastrando;
      if (fin) acomodar.mover(id, fin);
    };
    el.addEventListener('pointermove', mover);
    el.addEventListener('pointerup', soltar);
    el.addEventListener('pointercancel', soltar);
  };

  return (
    <div ref={ref} className={className ? `cr-movible ${className}` : 'cr-movible'} data-mover={id} data-movido={movido || undefined}
      style={movido ? ({ '--dx': fx, '--dy': fy } as React.CSSProperties) : undefined}
      onPointerDown={acomodar ? presionar : undefined} title={acomodar ? `Arrastra para mover: ${nombre}` : undefined}>
      {children}
      {acomodar && (
        <span className="cr-movible-etiqueta">
          {nombre}
          {quitable && (
            <button type="button" className="cr-quitar" aria-label={`Quitar ${nombre}`} title={`Quitar ${nombre}`}
              onPointerDown={(e) => e.stopPropagation()} onClick={(e) => { e.stopPropagation(); acomodar.quitar(id); }}>
              <X size={11} aria-hidden="true" />
            </button>
          )}
        </span>
      )}
    </div>
  );
};
