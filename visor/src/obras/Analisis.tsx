import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import type { Capa } from './capas';
import { TEMAS, capaEncendida, capasDelTema, temaDisponible, type Tema } from './temas';

// Controles del mapa, en una columna estable arriba a la derecha:
//   1. Calles | Satélite (no se mueve nunca);
//   2. «Inteligencia territorial»: un solo botón que despliega los temas. Los temas
//      se combinan sin cerrar el panel; cerrarlo (botón o Escape) los conserva;
//      el botón cuenta cuántos hay activos. Sin datos → «Próximamente».
//      Cada tema activo despliega sus capas como casillas con su simbología:
//      al activarlo se encienden todas y la persona apaga las que no necesita
//      (una por una o con «Apagar todas» / «Encender todas»).
//   3. Con el panel cerrado y temas activos, una leyenda compacta.

interface Props {
  capas: Capa[];
  activos: string[];
  onCambiar: (ids: string[]) => void;
  subcapas: Record<string, boolean>;
  onSubcapas: (s: Record<string, boolean>) => void;
  basemap: 'calles' | 'satelite';
  onBasemap: (b: 'calles' | 'satelite') => void;
}

export const ControlesMapa: React.FC<Props> = ({ capas, activos, onCambiar, subcapas, onSubcapas, basemap, onBasemap }) => {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  const alternar = (t: Tema) => {
    if (activos.includes(t.id)) return onCambiar(activos.filter((x) => x !== t.id));
    // Activar un tema vuelve a su estado de origen: encendidas las predeterminadas, apagadas las demás.
    restaurar(t);
    onCambiar([...activos, t.id]);
  };
  const todas = (t: Tema, encender: boolean) => {
    const s = { ...subcapas };
    for (const c of capasDelTema(t, capas)) s[c.id] = encender;
    onSubcapas(s);
  };
  const restaurar = (t: Tema) => {
    const s = { ...subcapas };
    for (const c of capasDelTema(t, capas)) delete s[c.id];
    onSubcapas(s);
  };
  const temasActivos = TEMAS.filter((t) => activos.includes(t.id) && temaDisponible(t, capas));

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setAbierto(false);
      boton.current?.focus();
    };
    window.addEventListener('keydown', tecla, true);
    return () => window.removeEventListener('keydown', tecla, true);
  }, [abierto]);

  const delTema = (t: Tema) => capasDelTema(t, capas).filter((c) => c.estado === 'disponible');
  const encendidas = temasActivos.flatMap((t) => delTema(t).filter((c) => capaEncendida(c, subcapas)).map((c) => ({ t, c })));
  const restablecer = () => {
    onCambiar([]);
    onSubcapas({});
  };

  return (
    <div className="ut-controles">
      <div className="ut-base" role="radiogroup" aria-label="Mapa base">
        {(['calles', 'satelite'] as const).map((b) => (
          <button key={b} type="button" role="radio" aria-checked={basemap === b} onClick={() => onBasemap(b)}>
            {b === 'calles' ? 'Calles' : 'Satélite'}
          </button>
        ))}
      </div>

      <div className="ut-analisis">
      <button
        ref={boton}
        type="button"
        className="ut-analisis-btn"
        aria-expanded={abierto}
        aria-controls="ut-analisis-panel"
        onClick={() => setAbierto(!abierto)}
      >
        <span className="ut-analisis-puntos" aria-hidden="true">
          {TEMAS.map((t) => <i key={t.id} style={{ background: t.color }} data-activo={activos.includes(t.id)} />)}
        </span>
        Inteligencia territorial
        {temasActivos.length > 0 && <span className="ut-analisis-cuenta" aria-label={`${temasActivos.length} activos`}>{temasActivos.length}</span>}
        <ChevronDown size={16} aria-hidden="true" className="ut-analisis-flecha" />
      </button>

      {abierto && (
        <section id="ut-analisis-panel" className="ut-analisis-panel" aria-label="Temas de inteligencia territorial">
          <div className="ut-temas">
            {TEMAS.map((t) => {
              const disponible = temaDisponible(t, capas);
              const activo = disponible && activos.includes(t.id);
              return (
                <button
                  key={t.id}
                  type="button"
                  className="ut-tema"
                  data-estado={!disponible ? 'pendiente' : activo ? 'activo' : 'disponible'}
                  style={{ '--tema': t.color, '--tema-tinta': t.tinta } as React.CSSProperties}
                  aria-pressed={disponible ? activo : undefined}
                  aria-disabled={!disponible || undefined}
                  aria-describedby={`ut-tema-${t.id}-estado`}
                  onClick={() => disponible && alternar(t)}
                >
                  <span className="ut-tema-picto"><t.Pictograma /></span>
                  <span className="ut-tema-nombre">
                    {t.nombre}
                    {t.sigla && <small>{t.sigla}</small>}
                  </span>
                  {t.fuente && disponible && <span className="ut-tema-fuente">{t.fuente}</span>}
                  <span className="ut-tema-estado" id={`ut-tema-${t.id}-estado`} data-oculto={(t.fuente && disponible) || undefined}>
                    {!disponible ? 'Pendiente de datos' : activo ? 'Activo' : 'Disponible'}
                  </span>
                  {activo && (
                    <span className="ut-tema-check" aria-hidden="true"><Check size={12} strokeWidth={3.5} /></span>
                  )}
                </button>
              );
            })}
          </div>
          {temasActivos.map((t) => {
            const fuente = fuenteComun(delTema(t));
            const prendidas = delTema(t).filter((c) => capaEncendida(c, subcapas)).length;
            return (
              <section key={t.id} className="ut-subcapas" style={{ '--tema': t.color, '--tema-tinta': t.tinta } as React.CSSProperties} aria-label={`Capas de ${t.nombre}`}>
                <div className="ut-subcapas-cabeza">
                  <h3>{t.nombre}</h3>
                  <span className="ut-subcapas-cuenta">{prendidas} de {delTema(t).length}</span>
                  <div className="ut-subcapas-todas" role="group" aria-label={`Capas de ${t.nombre}`}>
                    <button type="button" disabled={prendidas === delTema(t).length} onClick={() => todas(t, true)}>Encender todas</button>
                    <button type="button" disabled={prendidas === 0} onClick={() => todas(t, false)}>Apagar todas</button>
                  </div>
                </div>
                <ul>
                  {delTema(t).map((c) => {
                    const on = capaEncendida(c, subcapas);
                    return (
                      <li key={c.id} data-encendida={on}>
                        <label>
                          <input type="checkbox" checked={on} onChange={() => onSubcapas({ ...subcapas, [c.id]: !on })} />
                          <Muestra capa={c} />
                          <span>
                            <b>{c.nombre}</b>
                            {c.descripcion && <small>{c.descripcion}</small>}
                            {c.fuente !== fuente && (c.fuente || c.fecha) && <small>{[c.fuente, c.fecha].filter(Boolean).join(' · ')}</small>}
                          </span>
                        </label>
                        {on && <Clases capa={c} />}
                      </li>
                    );
                  })}
                </ul>
                {fuente && <p className="ut-subcapas-fuente">Fuente: {fuente}</p>}
              </section>
            );
          })}
          {temasActivos.length > 0 && (
            <button type="button" className="ut-restablecer" onClick={restablecer}>
              <RotateCcw size={14} aria-hidden="true" /> Restablecer análisis
            </button>
          )}
        </section>
      )}
      </div>

      {!abierto && encendidas.length > 0 && (
        <ul className="ut-leyenda" aria-label="Capas activas">
          {encendidas.map(({ c }) => (
            <li key={c.id} title={[c.fuente, c.fecha].filter(Boolean).join(' · ')}>
              <Muestra capa={c} />
              {c.nombre}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Muestra de la simbología de una capa: una franja con sus clases o su color. */
const Muestra: React.FC<{ capa: Capa }> = ({ capa: c }) => {
  const colores = c.clases?.length ? c.clases.map((x) => x.color) : [c.color ?? '#3e6777'];
  const fondo = colores.length > 1 ? `linear-gradient(90deg, ${colores.map((x, i) => `${x} ${(i / colores.length) * 100}% ${((i + 1) / colores.length) * 100}%`).join(', ')})` : colores[0];
  const forma = c.tipo === 'linea' ? 'linea' : c.tipo === 'poligono' ? 'contorno' : c.tipo === 'punto' || c.tipo === 'simbolo' ? 'punto' : c.tipo ?? 'area';
  return <i className="ut-muestra" data-forma={forma} data-solida={c.colorLinea ? 'true' : undefined} style={{ '--c': colores[0], '--fondo': fondo, '--borde': c.borde ?? c.centro ?? '#ffffff' } as React.CSSProperties} aria-hidden="true" />;
};

/** Texto legible sobre un color (insignias de línea). */
const tintaSobre = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.55 ? '#1d0b24' : '#ffffff';
};

/**
 * Leyenda de una capa encendida, en una columna: las clases agrupadas se leen
 * como rampa (de menor a mayor), las líneas del Metro como insignias, el resto
 * como lista. Avisa si sus colores son propuesta.
 */
const Clases: React.FC<{ capa: Capa }> = ({ capa: c }) => {
  if (!c.clases?.length && !c.nota && !c.propuesta) return null;
  const clases = c.clases ?? [];
  const grupos = [...new Set(clases.map((x) => x.grupo).filter((g): g is string => !!g))];
  const sueltas = clases.filter((x) => !x.grupo);
  const forma = c.tipo === 'linea' ? 'linea' : c.tipo === 'punto' ? 'punto' : 'area';
  return (
    <div className="ut-clases">
      {c.leyenda === 'insignias' ? (
        <div className="ut-insignias">
          {clases.map((x) => (
            <span key={String(x.valor)} title={x.etiqueta} style={{ background: x.color, color: tintaSobre(x.color) }}>{x.valor}</span>
          ))}
        </div>
      ) : (
        <>
          {grupos.map((g) => {
            const del = clases.filter((x) => x.grupo === g);
            return (
              <div key={g} className="ut-rampa">
                <b>{g}</b>
                <div className="ut-rampa-barra" style={{ gridTemplateColumns: `repeat(${del.length}, 1fr)` }}>
                  {del.map((x) => <i key={String(x.valor)} style={{ background: x.color }} title={x.etiqueta} />)}
                </div>
                <div className="ut-rampa-etiquetas" style={{ gridTemplateColumns: `repeat(${del.length}, 1fr)` }}>
                  {del.map((x) => <span key={String(x.valor)}>{x.etiqueta}</span>)}
                </div>
              </div>
            );
          })}
          {sueltas.length > 0 && (
            <ul>
              {sueltas.map((x) => (
                <li key={String(x.valor)}>
                  <i data-forma={forma} style={{ '--c': x.color, '--t': x.tamano ? `${Math.max(6, x.tamano * 1.6)}px` : undefined } as React.CSSProperties} aria-hidden="true" />
                  {x.etiqueta}
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {c.nota && <p>{c.nota}</p>}
      {c.propuesta && <p className="ut-propuesta">Colores propuestos: el catálogo oficial aún no los define.</p>}
    </div>
  );
};

/** La fuente que comparten las capas de un tema (si se repite), para citarla una sola vez. */
function fuenteComun(capas: Capa[]): string | undefined {
  const cuenta = new Map<string, number>();
  for (const c of capas) if (c.fuente && !c.fecha) cuenta.set(c.fuente, (cuenta.get(c.fuente) ?? 0) + 1);
  const [f, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0] ?? [];
  return f && n! > 1 ? f : undefined;
}
