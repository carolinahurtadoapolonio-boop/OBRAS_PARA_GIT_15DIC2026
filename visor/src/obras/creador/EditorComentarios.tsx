// Comentarios (30 nov y 1 dic 2026): los de SICOPS por programa y por obra, para leerlos, cambiarlos y elegir cuáles salen.
import React, { useState } from 'react';
import { PROGRAMA, formatoEntero, type Obra } from '../modelo';
import { coincide, fechaSemana, obraDeComentario, propioDe, type ComentarioObra, type ComentarioPrograma, type ComentariosObras } from './opciones';

const MAX = 60;
const VACIO: ComentarioObra = { texto: '', visible: true };
/** El de la base sale solo si se marca. */
const DE_BASE: ComentarioObra = { texto: '', visible: false };

/** De qué obra es un comentario de programa: la que nombra el texto (por confirmar), otra o ninguna. */
const ElegirObra: React.FC<{ x: ComentarioPrograma; elegida: string | null; porNombre: boolean; obras: Obra[]; nombre: (o: Obra) => string; onElegir: (id: string | null) => void }> = ({ x, elegida, porNombre, obras, nombre, onElegir }) => {
  const [buscando, setBuscando] = useState(false);
  const [q, setQ] = useState('');
  const de = new Map<string, Obra>(obras.map((o) => [o.id, o]));
  const rotulo = (o: Obra) => [nombre(o), o.identificador, o.alcaldias[0]].filter(Boolean).join(' · ');
  const opciones = [...new Set<string>([...(elegida ? [elegida] : []), ...x.liga.candidatas])].filter((id) => de.has(id));
  const aviso = !porNombre ? null
    : x.liga.tipo === 'varias' ? 'Hay varias obras con ese nombre: elige cuál.'
      : x.liga.tipo === 'posible' ? 'Podría ser de una obra con nombre más largo: elígela si es.'
      : x.liga.tipo === 'parecida' ? 'El nombre se parece, pero no es igual: confírmalo.'
        : elegida && x.liga.candidatas.length > 1 ? 'Ligado por nombre; hay otra obra con el mismo nombre: confírmalo.'
          : elegida ? 'Ligado por nombre.' : null;
  const halladas = q.trim() ? obras.filter((o) => coincide(`${rotulo(o)} ${o.nombre} ${o.clave ?? ''}`, q)).slice(0, 8) : [];
  return (
    <div className="cr-ligar">
      <label><span>Obra</span>
        <select value={elegida ?? ''} onChange={(e) => (e.target.value === '+' ? setBuscando(true) : onElegir(e.target.value || null))}>
          <option value="">Ninguna (va en el programa)</option>
          {opciones.map((id) => <option key={id} value={id}>{rotulo(de.get(id)!)}</option>)}
          <option value="+">Buscar otra…</option>
        </select>
      </label>
      {aviso && <small data-duda={x.liga.tipo !== 'exacta' || x.liga.candidatas.length > 1 || undefined}>{aviso}</small>}
      {buscando && (
        <div className="cr-buscar">
          <input type="search" autoFocus aria-label="Buscar la obra del comentario" placeholder="Nombre, CCT, alcaldía o clave" value={q} onChange={(e) => setQ(e.target.value)} />
          {halladas.map((o) => <button key={o.id} type="button" className="cr-link" onClick={() => { onElegir(o.id); setBuscando(false); setQ(''); }}>{rotulo(o)}</button>)}
          {q.trim() && !halladas.length && <p className="cr-nota">Ninguna obra del reporte coincide.</p>}
        </div>
      )}
    </div>
  );
};

export const EditorComentarios: React.FC<{ estado: 'leyendo' | 'listo' | 'falla'; /** Los de SICOPS por programa. */ dePrograma: ComentarioPrograma[]; /** Programas del reporte. */ programas: string[]; /** Comentario de la base por obra. */ base: Record<string, string>; obras: Obra[]; valor: ComentariosObras; onCambio: (v: ComentariosObras) => void; nombre: (o: Obra) => string }> = ({ estado, dePrograma, programas, base, obras, valor, onCambio, nombre }) => {
  const [busca, setBusca] = useState('');
  const [solo, setSolo] = useState(false);
  const de = (id: string) => valor.obras[id] ?? (base[id] ? DE_BASE : VACIO);
  const textoDe = (id: string) => de(id).texto.trim() || base[id] || '';
  const con = obras.filter((x) => textoDe(x.id));
  const visibles = con.filter((x) => de(x.id).visible);
  const nBase = con.filter((x) => base[x.id]).length;
  const orden = solo ? con : [...con, ...obras.filter((x) => !textoDe(x.id))];
  const lista = orden.filter((x) => !busca.trim() || coincide(`${nombre(x)} ${x.nombre} ${PROGRAMA.get(x.programa)?.nombre ?? ''} ${x.colonia ?? ''} ${x.alcaldias.join(' ')} ${x.clave ?? ''}`, busca));
  const poner = (id: string, c: Partial<ComentarioObra>) => onCambio({ ...valor, obras: { ...valor.obras, [id]: { ...de(id), ...c } } });
  const todos = (visible: boolean) => onCambio({ ...valor, obras: { ...valor.obras, ...Object.fromEntries(con.map((x) => [x.id, { ...de(x.id), visible }])) } });
  // Por programa: primero los que traen comentario.
  // Los ligados a una obra que no está en este reporte no se ofrecen.
  const enReporte = new Map(obras.map((x) => [x.id, x]));
  const aplica = (x: ComentarioPrograma) => { const id = obraDeComentario(valor, x); if (id) return enReporte.has(id); return !(valor.programas[x.id]?.obra === undefined && (x.liga.tipo === 'varias' || x.liga.tipo === 'posible') && !x.liga.candidatas.some((y) => enReporte.has(y))); };
  const delPrograma = (p: string) => dePrograma.filter((x) => x.programa === p && aplica(x));
  const fuera = (p: string) => dePrograma.filter((x) => x.programa === p && !aplica(x)).length;
  const v = (id: string, def: ComentarioObra) => valor.programas[id] ?? def;
  const ponerP = (id: string, def: ComentarioObra, c: Partial<ComentarioObra>) => onCambio({ ...valor, programas: { ...valor.programas, [id]: { ...v(id, def), ...c } } });
  const todosP = (p: string, visible: boolean) => onCambio({ ...valor, programas: { ...valor.programas, ...Object.fromEntries(delPrograma(p).map((x) => [x.id, { ...v(x.id, DE_BASE), visible }])) } });
  const salenP = (p: string) => delPrograma(p).filter((x) => v(x.id, DE_BASE).visible).length + (v(propioDe(p), VACIO).texto.trim() && v(propioDe(p), VACIO).visible ? 1 : 0);
  const ordenP = [...programas.filter((p) => delPrograma(p).length), ...programas.filter((p) => !delPrograma(p).length)];
  return (
    <>
      <label className="cr-casilla"><input type="checkbox" checked={valor.activo} onChange={(e) => onCambio({ ...valor, activo: e.target.checked })} /><span>Mostrar comentarios en la ficha</span></label>
      {valor.activo && (
        <div className="cr-comentarios">
          <p className="cr-nota">{estado === 'leyendo' ? 'Leyendo los comentarios de SICOPS…' : estado === 'falla' ? 'No se pudieron leer los comentarios de SICOPS. Puedes escribirlos aquí.' : `SICOPS: ${formatoEntero(dePrograma.filter((x) => programas.includes(x.programa) && aplica(x)).length)} de los programas de este reporte y ${formatoEntero(nBase)} de sus obras.`}</p>
          <h4 className="cr-comentarios-h">Por programa</h4>
          {ordenP.map((p) => {
            const l = delPrograma(p), propio = propioDe(p), pv = v(propio, VACIO);
            return (
              <details key={p} className="cr-notas-programa">
                <summary>{PROGRAMA.get(p)?.nombre ?? p} <small>{l.length ? `${formatoEntero(l.length)} de SICOPS` : 'sin comentarios'}{salenP(p) > 0 && ` · ${formatoEntero(salenP(p))} en la ficha`}</small></summary>
                {l.length > 1 && <p className="cr-nota"><button type="button" className="cr-link" onClick={() => todosP(p, true)}>Todos</button> <button type="button" className="cr-link" onClick={() => todosP(p, false)}>Ninguno</button></p>}
                {l.map((x) => {
                  const c = v(x.id, DE_BASE);
                  return (
                    <div key={x.id} className="cr-comentario-obra">
                      <label className="cr-casilla"><input type="checkbox" checked={c.visible} onChange={(e) => ponerP(x.id, DE_BASE, { visible: e.target.checked })} />
                        <span>{[x.dg, fechaSemana(x.semana) && `semana del ${fechaSemana(x.semana)}`].filter(Boolean).join(' · ') || 'SICOPS'}{c.texto.trim() && <small>modificado en este reporte</small>}</span></label>
                      <ElegirObra x={x} elegida={obraDeComentario(valor, x)} porNombre={c.obra === undefined} obras={obras.filter((y) => y.programa === p)} nombre={nombre} onElegir={(obra) => ponerP(x.id, DE_BASE, { obra })} />
                      <div className="cr-campo"><textarea rows={3} aria-label={`Comentario de ${PROGRAMA.get(p)?.nombre ?? p}`} value={c.texto || x.texto} onChange={(e) => ponerP(x.id, DE_BASE, { texto: e.target.value === x.texto ? '' : e.target.value })} /></div>
                      {c.texto.trim() && <button type="button" className="cr-link" onClick={() => ponerP(x.id, DE_BASE, { texto: '' })}>Volver al de SICOPS</button>}
                    </div>
                  );
                })}
                {fuera(p) > 0 && <p className="cr-nota">{formatoEntero(fuera(p))} más son de obras que no están en este reporte.</p>}
                <label className="cr-campo"><span>Agregar un comentario</span><textarea rows={2} value={pv.texto} onChange={(e) => ponerP(propio, VACIO, { texto: e.target.value, visible: true })} /></label>
              </details>
            );
          })}
          <h4 className="cr-comentarios-h">Por obra</h4>
          <p className="cr-nota"><b>{formatoEntero(con.length)}</b> con comentario{nBase > 0 && <> ({formatoEntero(nBase)} de la base)</>} · <b>{formatoEntero(visibles.length)}</b> salen en la ficha
            {con.length > 0 && <> · <button type="button" className="cr-link" onClick={() => todos(true)}>Todos</button> <button type="button" className="cr-link" onClick={() => todos(false)}>Ninguno</button></>}</p>
          <div className="cr-buscar"><input type="search" aria-label="Buscar obra para comentar" placeholder={`Buscar entre ${formatoEntero(obras.length)} obras (nombre, programa, colonia, clave)`} value={busca} onChange={(e) => setBusca(e.target.value)} /></div>
          <label className="cr-casilla"><input type="checkbox" checked={solo} onChange={(e) => setSolo(e.target.checked)} /><span>Ver solo las que tienen comentario</span></label>
          <div className="cr-lista cr-lista-alta">
            {lista.slice(0, MAX).map((x) => {
              const c = de(x.id), hay = !!textoDe(x.id);
              return (
                <div key={x.id} className="cr-comentario-obra">
                  <label className="cr-casilla" data-deshabilitada={!hay || undefined}>
                    <input type="checkbox" checked={hay && c.visible} disabled={!hay} onChange={(e) => poner(x.id, { visible: e.target.checked })} />
                    <span>{nombre(x)}<small>{PROGRAMA.get(x.programa)?.corto ?? x.programa} · {x.alcaldias[0] ?? 'Sin alcaldía'}</small></span>
                  </label>
                  <div className="cr-campo"><textarea rows={2} aria-label={`Comentario de ${nombre(x)}`} placeholder="Escribe el comentario de esta obra" value={c.texto || base[x.id] || ''} onChange={(e) => poner(x.id, { texto: e.target.value === base[x.id] ? '' : e.target.value, ...(valor.obras[x.id] ? {} : { visible: true }) })} /></div>
                </div>
              );
            })}
            {lista.length > MAX && <p className="cr-nota">Se muestran {MAX} de {formatoEntero(lista.length)}. Escribe para encontrar una obra.</p>}
            {!lista.length && <p className="cr-nota">Ninguna obra coincide.</p>}
          </div>
        </div>
      )}
    </>
  );
};
