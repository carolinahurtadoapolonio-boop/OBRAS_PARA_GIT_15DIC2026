// Hojas extra y notas libres del «Crear reporte» (pedido del 10 nov 2026).
// · Editor (paso 4): hojas con título y bloques de texto, imagen o video; cada hoja elige después de cuál va.
// · Vista: la hoja tal como sale en el PDF.
// Un PDF no reproduce video: el bloque lleva la liga (se abre con clic en el PDF) y una imagen de portada.
// Las imágenes se reducen en el navegador (lado mayor 1800 px) y no salen del equipo: viven en la sesión.

import React, { useState } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Play, Plus, Trash2, Type, Video } from 'lucide-react';
import {
  bloqueConContenido, hojaExtraConContenido, ligaValida, nuevaHojaExtra, nuevoBloque, parrafos,
  type BloqueExtra, type HojaExtra, type HojaId, type TipoBloque, fechaSemana, type ComentarioImpreso } from './opciones';

/** Lee una imagen del equipo y la deja como data URL, con el lado mayor de `max` px como mucho. */
export async function leerImagen(file: File, max = 1800): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('imagen')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const g = c.getContext('2d')!;
    const png = file.type === 'image/png' || file.type === 'image/gif' || file.type === 'image/webp';
    if (!png) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); }
    g.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL(png ? 'image/png' : 'image/jpeg', 0.86);
  } finally {
    URL.revokeObjectURL(url);
  }
}

const mover = <T,>(xs: T[], i: number, paso: -1 | 1): T[] => {
  const j = i + paso;
  if (j < 0 || j >= xs.length) return xs;
  const r = [...xs];
  [r[i], r[j]] = [r[j], r[i]];
  return r;
};

const NOMBRE_BLOQUE: Record<TipoBloque, string> = { texto: 'Texto', imagen: 'Imagen', video: 'Video' };

/** Botón para elegir una imagen del equipo. */
const ElegirImagen: React.FC<{ valor: string | null; onCambio: (v: string | null) => void; texto: string }> = ({ valor, onCambio, texto }) => {
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="cr-extra-imagen-campo">
      {valor && <img src={valor} alt="" className="cr-extra-miniatura" />}
      <label className="ut-btn cr-extra-subir">
        <ImagePlus size={15} aria-hidden="true" /> {leyendo ? 'Leyendo…' : valor ? 'Cambiar imagen' : texto}
        <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (!f) return;
          setLeyendo(true); setError(null);
          try { onCambio(await leerImagen(f)); } catch { setError('No se pudo leer esa imagen. Prueba con JPG o PNG.'); } finally { setLeyendo(false); }
        }} />
      </label>
      {valor && <button type="button" className="cr-link" onClick={() => onCambio(null)}>Quitar imagen</button>}
      {error && <p className="cr-aviso">{error}</p>}
    </div>
  );
};

const EditorBloque: React.FC<{ b: BloqueExtra; onCambio: (b: BloqueExtra) => void }> = ({ b, onCambio }) => {
  const c = (x: Partial<BloqueExtra>) => onCambio({ ...b, ...x });
  const ancho = (
    <label className="cr-campo cr-campo-corto"><span>Ancho</span>
      <select value={b.ancho} onChange={(e) => c({ ancho: e.target.value as BloqueExtra['ancho'] })}>
        <option value="completo">Todo el ancho</option>
        <option value="mitad">Media hoja (dos lado a lado)</option>
      </select>
    </label>
  );
  switch (b.tipo) {
    case 'texto':
      return <label className="cr-campo"><span>Texto <small>(separa párrafos con una línea en blanco)</small></span><textarea rows={4} value={b.texto} onChange={(e) => c({ texto: e.target.value })} /></label>;
    case 'imagen':
      return (
        <>
          <ElegirImagen valor={b.imagen} onCambio={(imagen) => c({ imagen })} texto="Elegir imagen" />
          <label className="cr-campo"><span>Pie de foto <small>(opcional)</small></span><input value={b.pie} onChange={(e) => c({ pie: e.target.value })} /></label>
          {ancho}
        </>
      );
    case 'video': {
      const liga = ligaValida(b.liga);
      return (
        <>
          <label className="cr-campo"><span>Liga del video</span><input type="url" inputMode="url" placeholder="https://…" value={b.liga} onChange={(e) => c({ liga: e.target.value })} /></label>
          {b.liga.trim() && !liga && <p className="cr-aviso">Esa liga no parece válida; revisa que esté completa.</p>}
          <label className="cr-campo"><span>Título del video <small>(opcional)</small></span><input value={b.pie} onChange={(e) => c({ pie: e.target.value })} /></label>
          <ElegirImagen valor={b.imagen} onCambio={(imagen) => c({ imagen })} texto="Elegir imagen de portada" />
          {ancho}
        </>
      );
    }
  }
};

/** Editor de hojas extra (paso 4). `anclas`: las hojas activas en su orden, para «Va después de». */
export const EditorHojasExtra: React.FC<{ extras: HojaExtra[]; onCambio: (x: HojaExtra[]) => void; anclas: { id: HojaId; nombre: string }[] }> = ({ extras, onCambio, anclas }) => {
  const ponerHoja = (i: number, h: HojaExtra) => onCambio(extras.map((x, k) => (k === i ? h : x)));
  const ultima = anclas.filter((a) => a.id !== 'observaciones').at(-1)?.id ?? 'inicio';
  return (
    <div className="cr-extras">
      {extras.map((h, i) => {
        const ponerBloques = (bloques: BloqueExtra[]) => ponerHoja(i, { ...h, bloques });
        return (
          <article key={h.id} className="cr-extra-tarjeta">
            <header>
              <b>Hoja extra {i + 1}</b>
              {!hojaExtraConContenido(h) && <small>vacía: no sale en el PDF</small>}
              <button type="button" className="cr-icono" onClick={() => onCambio(extras.filter((_, k) => k !== i))} aria-label={`Quitar la hoja extra ${i + 1}`} title="Quitar esta hoja"><Trash2 size={15} /></button>
            </header>
            <label className="cr-campo"><span>Título de la hoja <small>(opcional)</small></span><input value={h.titulo} onChange={(e) => ponerHoja(i, { ...h, titulo: e.target.value })} /></label>
            <label className="cr-campo"><span>Va después de</span>
              <select value={h.despues} onChange={(e) => ponerHoja(i, { ...h, despues: e.target.value as HojaExtra['despues'] })}>
                <option value="inicio">Al principio</option>
                {anclas.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                {h.despues !== 'inicio' && !anclas.some((a) => a.id === h.despues) && <option value={h.despues}>(una hoja apagada)</option>}
              </select>
            </label>
            <ol className="cr-extra-bloques-lista">
              {h.bloques.map((b, k) => (
                <li key={b.id} data-vacio={!bloqueConContenido(b) || undefined}>
                  <div className="cr-extra-bloque-cab">
                    <span>{NOMBRE_BLOQUE[b.tipo]}</span>
                    <span className="cr-mover">
                      <button type="button" className="cr-icono" disabled={k === 0} onClick={() => ponerBloques(mover(h.bloques, k, -1))} aria-label="Subir bloque"><ArrowUp size={14} /></button>
                      <button type="button" className="cr-icono" disabled={k === h.bloques.length - 1} onClick={() => ponerBloques(mover(h.bloques, k, 1))} aria-label="Bajar bloque"><ArrowDown size={14} /></button>
                      <button type="button" className="cr-icono" onClick={() => ponerBloques(h.bloques.filter((_, j) => j !== k))} aria-label="Quitar bloque"><Trash2 size={14} /></button>
                    </span>
                  </div>
                  <EditorBloque b={b} onCambio={(nb) => ponerBloques(h.bloques.map((x, j) => (j === k ? nb : x)))} />
                </li>
              ))}
            </ol>
            <div className="cr-extra-agregar">
              <span>Agregar:</span>
              <button type="button" className="ut-btn" onClick={() => ponerBloques([...h.bloques, nuevoBloque('texto')])}><Type size={14} aria-hidden="true" /> Texto</button>
              <button type="button" className="ut-btn" onClick={() => ponerBloques([...h.bloques, nuevoBloque('imagen')])}><ImagePlus size={14} aria-hidden="true" /> Imagen</button>
              <button type="button" className="ut-btn" onClick={() => ponerBloques([...h.bloques, nuevoBloque('video')])}><Video size={14} aria-hidden="true" /> Video</button>
            </div>
          </article>
        );
      })}
      <button type="button" className="ut-btn ut-btn-solido cr-extra-nueva" onClick={() => onCambio([...extras, nuevaHojaExtra(ultima)])}><Plus size={15} aria-hidden="true" /> Agregar hoja extra</button>
    </div>
  );
};

/** Bloques de una hoja extra tal como salen en el PDF. */
const BloqueVista: React.FC<{ b: BloqueExtra }> = ({ b }) => {
  if (!bloqueConContenido(b)) return null;
  switch (b.tipo) {
    case 'texto':
      return <div className="cr-extra-texto">{parrafos(b.texto).map((p, i) => <p key={i} className="cr-parrafo">{p}</p>)}</div>;
    case 'imagen':
      return (
        <figure className="cr-extra-img" data-ancho={b.ancho}>
          <img src={b.imagen!} alt={b.pie || 'Imagen del reporte'} />
          {b.pie.trim() && <figcaption>{b.pie.trim()}</figcaption>}
        </figure>
      );
    case 'video': {
      const liga = ligaValida(b.liga);
      const portada = b.imagen
        ? <span className="cr-extra-portada"><img src={b.imagen} alt="" /><i aria-hidden="true"><Play size={22} fill="currentColor" /></i></span>
        : null;
      return (
        <figure className="cr-extra-video" data-ancho={b.ancho} data-sin-portada={!b.imagen || undefined}>
          {portada && (liga ? <a href={liga} target="_blank" rel="noreferrer">{portada}</a> : portada)}
          <figcaption>
            <span className="cr-extra-video-tag"><Video size={12} aria-hidden="true" /> Video</span>
            {b.pie.trim() && <b>{b.pie.trim()}</b>}
            {liga && <a href={liga} target="_blank" rel="noreferrer">{liga}</a>}
          </figcaption>
        </figure>
      );
    }
  }
};

export const HojaExtraVista: React.FC<{ hoja: HojaExtra; cabecera: React.ReactNode }> = ({ hoja, cabecera }) => (
  <section data-editar="3" className="rp-hoja rp-hoja-flujo cr-extra">
    {cabecera}
    <div className="rp-bloque">
      {hoja.titulo.trim() && <h2 className="rp-h2">{hoja.titulo.trim()}</h2>}
      <div className="cr-extra-cuerpo">{hoja.bloques.map((b) => <BloqueVista key={b.id} b={b} />)}</div>
    </div>
  </section>
);

/** Nota libre (párrafos) bajo el resumen o bajo un programa. */
export const NotaLibre: React.FC<{ texto: string | undefined }> = ({ texto }) => {
  const ps = parrafos(texto ?? '');
  return ps.length ? <div className="cr-nota-libre">{ps.map((p, i) => <p key={i}>{p}</p>)}</div> : null;
};

/** Comentarios del programa (los marcados en «Comentarios»), con la Dirección General y la semana en que se escribieron. */
export const ComentariosPrograma: React.FC<{ lista: ComentarioImpreso[] }> = ({ lista }) => (lista.length
  ? <ul className="cr-comentarios-programa">{lista.map((c, i) => <li key={i}>{(c.dg || c.semana) && <b>{[c.dg, fechaSemana(c.semana) && `semana del ${fechaSemana(c.semana)}`].filter(Boolean).join(' · ')}: </b>}{c.texto}</li>)}</ul>
  : null);
