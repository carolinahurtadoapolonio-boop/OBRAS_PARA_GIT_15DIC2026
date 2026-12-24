// Confirmación antes de la ficha rápida (pedido del 9 nov 2026): solo los filtros con los que sale el PDF
// —alcaldía, estatus, años y Direcciones Generales (si se eligieron), nombrados uno por uno— y el total de obras (mismas reglas que Reporte.tsx:
// en la ficha de alcaldía, «Otras acciones» no se suma).

import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { FileText, X } from 'lucide-react';
import { ETAPA, dgDe, esOtraAccion, type Filtro, type Obra } from './modelo';
import { ORDEN_ESTATUS, type AlcanceReporte } from './Reporte';

// «terminadas e inauguradas»: «y» cambia a «e» ante palabra que suena con i.
const lista = (xs: string[], y = 'y') => {
  if (xs.length < 2) return xs[0] ?? '';
  const ultima = xs[xs.length - 1];
  return `${xs.slice(0, -1).join(', ')} ${y === 'y' && /^h?i[^aeiou]/i.test(ultima) ? 'e' : y} ${ultima}`;
};
const mayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export const ConfirmarReporte: React.FC<{
  alcance: AlcanceReporte; obras: Obra[]; filtro: Filtro; preparando: boolean; onGenerar: () => void; onCancelar: () => void;
}> = ({ alcance, obras, filtro, preparando, onGenerar, onCancelar }) => {
  const esAlcaldia = alcance.tipo === 'alcaldia';
  const universo = esAlcaldia ? obras.filter((o) => o.alcaldias.includes(alcance.alcaldia)) : obras.filter((o) => alcance.programas.includes(o.programa));
  // 26 nov 2026: las «Otras obras» nunca se cuentan.
  const contadas = universo.filter((o) => !esOtraAccion(o));

  const generar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    generar.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onCancelar(); } };
    window.addEventListener('keydown', esc, true);
    return () => window.removeEventListener('keydown', esc, true);
  }, [onCancelar]);

  // Sin filtro se nombran todos (en el orden de la ficha), no «Todos».
  const etapas = ORDEN_ESTATUS.filter((e) => !filtro.etapas.length || filtro.etapas.includes(e));
  const estatus = mayuscula(lista(etapas.map((e) => ETAPA.get(e)!.nombre.toLowerCase())));
  // Años: los elegidos o, sin filtro, los que tienen las obras de la ficha (y si hay obras sin año, se dice).
  const presentes = [...new Set(contadas.map((o) => o.anio).filter((a): a is number => a != null))].sort();
  const sinAnio = contadas.some((o) => o.anio == null);
  const anios = filtro.anios.length ? lista([...filtro.anios].sort().map(String)) : lista([...presentes.map(String), ...(sinAnio ? ['sin año registrado'] : [])]) || 'Sin obras';

  return createPortal(
    <div className="ob-confirmar-fondo" onClick={(e) => e.target === e.currentTarget && onCancelar()}>
      <div className="ob-confirmar" role="dialog" aria-modal="true" aria-labelledby="ob-confirmar-titulo">
        <header>
          <div>
            <p className="ut-antetitulo">Antes de generar el PDF</p>
            <h2 id="ob-confirmar-titulo">¿Deseas generar este reporte?</h2>
          </div>
          <button type="button" className="ut-cerrar" onClick={onCancelar} aria-label="Cancelar"><X size={20} /></button>
        </header>
        <p className="ob-confirmar-intro">El reporte incluirá únicamente la información correspondiente a los filtros seleccionados, los cuales se detallan a continuación y quedarán registrados para su posterior consulta.</p>
        <dl className="ob-confirmar-datos">
          <div><dt>{esAlcaldia ? 'Alcaldía' : 'Alcance'}</dt><dd><b>{esAlcaldia ? alcance.alcaldia : 'Toda la Ciudad de México'}</b></dd></div>
          {alcance.tipo === 'alcaldia' && alcance.zona && <div><dt>{alcance.zona.tipo === 'colonia' ? 'Colonia' : 'UT'}</dt><dd><b>{alcance.zona.nombre}</b></dd></div>}
          <div><dt>Estatus</dt><dd>{estatus}</dd></div>
          <div><dt>Años</dt><dd>{anios}</dd></div>
          {!!filtro.dgs?.length && <div><dt>{filtro.dgs.length === 1 ? 'Dirección General' : 'Direcciones Generales'}</dt><dd>{lista([...filtro.dgs].sort().map((d) => `${dgDe(d)!.nombre} (${d})`))}</dd></div>}
        </dl>
        {!universo.length && <p className="ob-confirmar-vacio">Ninguna obra cumple estos filtros. Cancela y ajústalos en el panel.</p>}
        <p className="ob-confirmar-nota">Si algo no es lo que quieres, cancela y cambia los filtros del panel (estatus, años, Dirección General).</p>
        <footer>
          <button type="button" className="ut-btn" onClick={onCancelar}>Cancelar</button>
          <button ref={generar} type="button" className="ut-btn ut-btn-solido" onClick={onGenerar} disabled={preparando || !universo.length}>
            <FileText size={16} aria-hidden="true" /> {preparando ? 'Preparando…' : 'Generar ficha'}
          </button>
        </footer>
      </div>
    </div>,
    document.body
  );
};
