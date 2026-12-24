import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, FilePlus2, FileText, ChevronDown, ChevronLeft, ChevronRight, ExternalLink, Map as MapaIcono, MapPin, MapPinOff, Navigation, RotateCcw, Search, X } from 'lucide-react';
import logoGobierno from '../assets/logo-gobierno-cdmx.png';
import { iconoDe, usePin } from './iconos';
import {
  ALCALDIAS, ETAPA, ETAPAS, OTRAS, PROGRAMA, PROGRAMAS, enlaceGoogleMaps, lugarDe, porEje, formatoEntero, formatoMonto, pasaFiltro, porAlcaldia, tituloDe, SIN_FILTRO, esOtraAccion, porDefinir, porPrograma, porDg, dgDe, textoAvance, SIN_CLASIFICAR, textoEstatus, textoCapturado, etiquetaCapturado,
  claveTexto, separarColonias, clavesColonia, textoZona,
  type ColoniaFiltro, type Etapa, type Eje, type Filtro, type Obra
} from './modelo';
import { indiceUts, type UtIndice } from './colonias';

// Paneles del explorador, con el mismo lenguaje que UTOPÍAS: tarjeta de ciudad
// (con los filtros), carrusel de alcaldías, vista de alcaldía y ficha de obra.
// Lo que el listado o las bases no traen no se rellena: se dice que falta.

const plural = (n: number, uno = 'obra', varias = 'obras') => `${formatoEntero(n)} ${n === 1 ? uno : varias}`;

const Regreso: React.FC<{ destino: string; onRegresar: () => void; onCiudad?: () => void }> = ({ destino, onRegresar, onCiudad }) => (
  <header className="ut-cabeza">
    <nav className="ut-regreso" aria-label="Regresar">
      <button type="button" className="ut-regresar" onClick={onRegresar} aria-label={`Volver a ${destino}`}>
        <ArrowLeft size={18} strokeWidth={2.6} aria-hidden="true" />
        <span>
          <small>Volver a</small>
          {destino}
        </span>
      </button>
      {onCiudad && (
        <button type="button" className="ut-a-ciudad" onClick={onCiudad}>
          <MapaIcono size={15} aria-hidden="true" /> Toda la ciudad
        </button>
      )}
    </nav>
  </header>
);

/** Punto o raya del color del programa (raya para los que se dibujan como calle). */
export const Muestra: React.FC<{ programa: string }> = ({ programa }) => {
  // Programas con icono (iconos.ts): su pin del color del eje, igual que en el mapa.
  const pin = usePin(programa);
  if (iconoDe(programa)) return pin ? <img className="ob-muestra-icono" src={pin} alt="" aria-hidden="true" /> : <i className="ob-muestra-icono ob-muestra-espera" aria-hidden="true" />;
  const p = PROGRAMA.get(programa);
  return <i className="ob-muestra" data-forma={p?.forma} style={{ '--c': p?.color ?? '#64748b' } as React.CSSProperties} aria-hidden="true" />;
};

/** Número del eje con su color («+» para las obras fuera del índice). */
const Insignia: React.FC<{ eje: Eje | null }> = ({ eje }) => (
  <i className="ob-eje-n" style={{ '--c': eje?.color ?? OTRAS.color } as React.CSSProperties} aria-hidden="true">{eje ? eje.n : '+'}</i>
);

function alternarEn<T>(lista: T[], v: T): T[] { return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]; }

/** Obras sin estatus de SICOPS: no se esconden. Si ninguna lo trae, el servidor no lo está mandando (versión anterior o
 *  sin el archivo del estatus) y se dice así, sin volver a clasificar con el estatus capturado. */
/** Obras (sin «Otras obras») que pasan los demás filtros y no traen estatus de SICOPS. */
const sinEstatusDe = (obras: Obra[], filtro: Filtro) => {
  const l = obras.filter((o) => !esOtraAccion(o) && pasaFiltro(o, { ...filtro, etapas: [] }));
  return { n: l.filter((o) => !o.etapa).length, total: l.length };
};
const SinClasificar: React.FC<{ n: number; total: number; hayFiltro: boolean }> = ({ n, total, hayFiltro }) => (n <= 0 ? null : (
  <p className="ob-sin-clasificar" role="status">
    <i className="ob-estatus-punto" style={{ '--e': SIN_CLASIFICAR.color } as React.CSSProperties} aria-hidden="true" />
    {n === total && !hayFiltro
      ? 'El servidor no está entregando el estatus de SICOPS (En planeación, En proyecto, En obra…): las obras salen «Sin clasificar». Avisa al área de sistemas.'
      : `${formatoEntero(n)} ${n === 1 ? 'obra sin clasificar' : 'obras sin clasificar'}: sin estatus de SICOPS${hayFiltro ? ' (no entran al filtro de estatus)' : ''}.`}
  </p>
));

/** Botones de estatus (Todas, Terminadas…) y de año, con cuántas obras quedan al elegir cada uno.
 *  Los usan la Ciudad y la vista de alcaldía (allí cuentan solo las obras de esa alcaldía). */
const EstatusYAnios: React.FC<{ anios: number[]; filtro: Filtro; onFiltro: (f: Filtro) => void; cuenta: (f: Partial<Filtro>) => number; encabezado?: React.ReactNode; sinEstatus?: { n: number; total: number } }> = ({ anios, filtro, onFiltro, cuenta, encabezado, sinEstatus }) => (
  <>
    {/* Con `encabezado` (el total de la alcaldía), total y estatus van en una sola tarjeta (pedido del 9 nov 2026). */}
    <div className={encabezado ? 'ob-total-estatus' : undefined} style={encabezado ? undefined : { display: 'contents' }}>
    {encabezado}
    <div className="ob-segmentos" role="group" aria-label="Estatus (se pueden elegir varios)">
      {([[null, 'Todas'], ...ETAPAS.map((b) => [b.id, b.corto])] as [Etapa | null, string][]).map(([id, nombre]) => {
        const activo = id ? filtro.etapas.includes(id) : !filtro.etapas.length;
        const elegir = () => {
          if (!id) return onFiltro({ ...filtro, etapas: [] });
          const etapas = alternarEn(filtro.etapas, id);
          onFiltro({ ...filtro, etapas: etapas.length === ETAPAS.length ? [] : etapas });
        };
        return (
          <button key={nombre} type="button" role="checkbox" aria-checked={activo} onClick={elegir} style={id ? ({ '--e': ETAPA.get(id)!.color } as React.CSSProperties) : undefined} data-etapa={id ?? undefined}>
            <span>{id && <i className="ob-estatus-punto" aria-hidden="true" />}{nombre}</span> <small>{formatoEntero(cuenta({ etapas: id ? [id] : [] }))}</small>
          </button>
        );
      })}
    </div>
    </div>
    {sinEstatus && <SinClasificar {...sinEstatus} hayFiltro={filtro.etapas.length > 0} />}
    {filtro.etapas.includes('planeacion') && (
      <p className="ob-sin-clasificar" role="status">
        <i className="ob-estatus-punto" style={{ '--e': ETAPA.get('planeacion')!.color } as React.CSSProperties} aria-hidden="true" />
        «En planeación» son las obras sin frente definido (caminos de Camina libre sin lugar y metas por definir de Parques Alegría y Puentes peatonales): todavía no tienen ubicación, por eso no salen en el mapa.
      </p>
    )}
    <div className="ob-anios" role="group" aria-label="Año">
      {anios.map((a) => (
        <button key={a} type="button" aria-pressed={filtro.anios.includes(a)} onClick={() => onFiltro({ ...filtro, anios: alternarEn(filtro.anios, a) })}>
          {a} <small>{formatoEntero(cuenta({ anios: [a] }))}</small>
        </button>
      ))}
    </div>
  </>
);

/** Direcciones Generales, debajo de los años (16 nov 2026): una o varias; el número de cada una respeta los demás filtros.
 *  Siempre en el mismo orden (de más a menos obras en toda la base), aunque alguna quede en 0. */
const FiltroDg: React.FC<{ obras: Obra[]; filtro: Filtro; onFiltro: (f: Filtro) => void; cuenta: (f: Partial<Filtro>) => number }> = ({ obras, filtro, onFiltro, cuenta }) => {
  const dgs = porDg(obras).flatMap((x) => (x.dg ? [x.dg] : []));
  const elegidas = filtro.dgs ?? [];
  if (dgs.length < 2) return null;
  return (
    <div className="ob-dgs" role="group" aria-label="Dirección General (se pueden elegir varias)">
      {dgs.map((d) => (
        <button key={d.clave} type="button" aria-pressed={elegidas.includes(d.clave)} title={d.nombre} style={{ '--c': d.color } as React.CSSProperties}
          onClick={() => onFiltro({ ...filtro, dgs: alternarEn(elegidas, d.clave) })}>
          <i aria-hidden="true" />{d.corto} <small>{formatoEntero(cuenta({ dgs: [d.clave] }))}</small>
        </button>
      ))}
    </div>
  );
};

/** Colonia como resultado del buscador o como opción del desplegable de la alcaldía. */
interface ColoniaOpcion extends ColoniaFiltro { cveut: string | null }
/** Obras que caen en una colonia con los demás filtros (sin «Otras obras», como el resto de los conteos). */
const enColonia = (obras: Obra[], filtro: Filtro, c: ColoniaFiltro) =>
  obras.filter((o) => !esOtraAccion(o) && pasaFiltro(o, { ...filtro, colonia: c })).length;

/**
 * Buscador del panel (9 dic 2026): obras (nombre, CCT o clave), colonias registradas y UT 2024 (nombre o clave IECM).
 * Una obra abre su ficha; una colonia o UT entra a su alcaldía con la colonia elegida.
 */
const Buscador: React.FC<{ obras: Obra[]; filtro: Filtro; onObra?: (id: string) => void; onColonia?: (c: ColoniaFiltro) => void }> = ({ obras, filtro, onObra, onColonia }) => {
  const [q, setQ] = useState('');
  const [uts, setUts] = useState<UtIndice[] | null>(null);
  // Sin la clave única: trae el nombre del programa y el buscador ya no busca programas.
  const textoObra = React.useMemo(() => new Map(obras.map((o) => [o.id, claveTexto([o.titulo, o.nombre, o.identificador].filter(Boolean).join(' '))])), [obras]);
  // Colonias registradas en la base (por la alcaldía principal de cada obra); las que ya son UT no se repiten.
  const registradas = React.useMemo(() => {
    const m = new Map<string, ColoniaOpcion>();
    for (const o of obras) for (const n of separarColonias(o.coloniaRegistrada)) {
      const alcaldia = o.alcaldias[0], clave = claveTexto(n);
      if (alcaldia && clave && !m.has(`${clave}|${alcaldia}`)) m.set(`${clave}|${alcaldia}`, { clave, nombre: tituloDe(n), alcaldia, cveut: null });
    }
    return m;
  }, [obras]);
  const t = claveTexto(q);
  const resultados = React.useMemo(() => {
    if (t.length < 2) return null;
    const empieza = (x: string) => (x.startsWith(t) ? 0 : 1);
    const lasObras = obras.filter((o) => textoObra.get(o.id)!.includes(t))
      .sort((a, b) => empieza(textoObra.get(a.id)!) - empieza(textoObra.get(b.id)!) || a.titulo.localeCompare(b.titulo, 'es')).slice(0, 8);
    const vistas = new Set<string>();
    const colonias: ColoniaOpcion[] = [];
    for (const u of uts ?? []) {
      if (!u.buscar.includes(t) || vistas.has(`${u.clave}|${u.alcaldia}`)) continue;
      vistas.add(`${u.clave}|${u.alcaldia}`);
      colonias.push({ clave: u.clave, nombre: tituloDe(u.nombre), alcaldia: u.alcaldia, cveut: u.cveut });
    }
    for (const [k, c] of registradas) if (!vistas.has(k) && c.clave.includes(t)) { vistas.add(k); colonias.push(c); }
    colonias.sort((a, b) => empieza(a.clave) - empieza(b.clave) || a.nombre.localeCompare(b.nombre, 'es') || a.alcaldia.localeCompare(b.alcaldia, 'es'));
    return { obras: lasObras, colonias: colonias.slice(0, 8) };
  }, [t, obras, textoObra, uts, registradas]);
  const cargar = () => { if (!uts) indiceUts().then(setUts).catch(() => setUts([])); };
  const elegir = (f: () => void) => { setQ(''); f(); };
  return (
    <div className="ob-busca">
      <label>
        <Search size={14} aria-hidden="true" />
        <input type="search" placeholder="Buscar" aria-label="Buscar" value={q} onFocus={cargar} onChange={(e) => { cargar(); setQ(e.target.value); }} />
      </label>
      {resultados && (
        <ul className="ob-busca-res" role="listbox" aria-label="Resultados">
          {resultados.obras.map((o) => (
            <li key={o.id}>
              <button type="button" onClick={() => onObra && elegir(() => onObra(o.id))} disabled={!onObra}>
                <Muestra programa={o.programa} />
                <span><b>{o.titulo}</b><small>{[PROGRAMA.get(o.programa)?.corto, o.alcaldias[0]].filter(Boolean).join(' · ')}</small></span>
              </button>
            </li>
          ))}
          {resultados.colonias.map((c) => {
            const n = enColonia(obras, filtro, c);
            return (
              <li key={`${c.clave}|${c.alcaldia}`}>
                <button type="button" onClick={() => onColonia && elegir(() => onColonia({ clave: c.clave, nombre: c.nombre, alcaldia: c.alcaldia, tipo: c.cveut ? 'ut' : 'colonia' }))} disabled={!onColonia}>
                  <MapPin size={16} aria-hidden="true" className="ob-busca-col" />
                  <span><b>{c.nombre}</b><small>{[c.cveut ? `UT ${c.cveut}` : 'Colonia', c.alcaldia, plural(n)].join(' · ')}</small></span>
                </button>
              </li>
            );
          })}
          {!resultados.obras.length && !resultados.colonias.length && <li className="ob-busca-nada">{uts ? 'Sin resultados' : 'Buscando…'}</li>}
        </ul>
      )}
    </div>
  );
};

/**
 * Desplegables de la alcaldía, junto a sus botones de reporte (9 dic 2026): «Colonia» (como está registrada en la base)
 * y debajo «UT» (Unidades Territoriales IECM 2024). Uno a la vez: elegir en uno suelta el otro. Solo las que tienen obras con los filtros.
 */
const ElegirZona: React.FC<{ tipo: 'ut' | 'colonia'; alcaldia: string; todas: Obra[]; filtro: Filtro; onFiltro: (f: Filtro) => void }> = ({ tipo, alcaldia, todas, filtro, onFiltro }) => {
  const [uts, setUts] = useState<UtIndice[] | null>(null);
  useEffect(() => {
    if (tipo !== 'ut') return;
    let vivo = true; indiceUts().then((l) => vivo && setUts(l)).catch(() => vivo && setUts([])); return () => { vivo = false; };
  }, [tipo]);
  const actual = filtro.colonia?.alcaldia === alcaldia && (filtro.colonia.tipo === 'colonia') === (tipo === 'colonia') ? filtro.colonia : null;
  const opciones = React.useMemo(() => {
    const deAlcaldia = todas.filter((o) => o.alcaldias.includes(alcaldia) && !esOtraAccion(o) && pasaFiltro(o, { ...filtro, colonia: null }));
    const cuenta = new Map<string, number>();
    const nombres = new Map<string, string>();
    for (const o of deAlcaldia) {
      if (tipo === 'ut') for (const k of clavesColonia(o)) cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
      else for (const n of separarColonias(o.coloniaRegistrada)) {
        const k = claveTexto(n);
        if (!k) continue;
        cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
        if (!nombres.has(k)) nombres.set(k, tituloDe(n));
      }
    }
    const vistas = new Set<string>();
    const base = tipo === 'ut'
      ? (uts ?? []).filter((u) => u.alcaldia === alcaldia && !vistas.has(u.clave) && vistas.add(u.clave)).map((u) => ({ clave: u.clave, nombre: tituloDe(u.nombre) }))
      : [...nombres].map(([clave, nombre]) => ({ clave, nombre }));
    return base.map((u) => ({ ...u, n: cuenta.get(u.clave) ?? 0 }))
      .filter((u) => u.n > 0 || u.clave === actual?.clave)
      .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
  }, [tipo, uts, todas, alcaldia, filtro, actual?.clave]);
  // Lo elegido en el buscador que no esté en la lista también sale, para que el desplegable diga qué está elegido.
  const extra = actual && !opciones.some((o) => o.clave === actual.clave) ? actual : null;
  if ((tipo === 'ut' && !uts) || (!opciones.length && !actual)) return null;
  return (
    <label className="ob-alcaldia-cambiar ob-elegir-colonia">
      <select aria-label={tipo === 'ut' ? 'Unidad territorial (UT)' : 'Colonia'} value={actual?.clave ?? ''} onChange={(e) => {
        const o = opciones.find((x) => x.clave === e.target.value);
        onFiltro({ ...filtro, colonia: o ? { clave: o.clave, nombre: o.nombre, alcaldia, tipo } : e.target.value && extra ? extra : null });
      }}>
        <option value="">{tipo === 'ut' ? 'Todas las UT' : 'Todas las colonias'}</option>
        {extra && <option value={extra.clave}>{extra.nombre}</option>}
        {opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre} ({formatoEntero(o.n)})</option>)}
      </select>
      <ChevronDown size={14} aria-hidden="true" />
    </label>
  );
};

/** Filtros del explorador: etapa, año, Dirección General y programa. */
const Filtros: React.FC<{ obras: Obra[]; filtro: Filtro; onFiltro: (f: Filtro) => void; antesDeProgramas?: React.ReactNode; onObra?: (id: string) => void; onColonia?: (c: ColoniaFiltro) => void }> = ({ obras, filtro, onFiltro, antesDeProgramas, onObra, onColonia }) => {
  const anios = Array.from(new Set<number>(obras.flatMap((o) => (o.anio != null ? [o.anio] : [])))).sort((a, b) => a - b);
  // Los conteos de cada opción respetan los otros filtros (así se ve qué queda al elegirla).
  // 26 nov 2026: las «Otras obras» nunca entran en los conteos de estatus, año, DG ni eje (aunque estén a la vista),
  // igual que en el marcador. Solo la lista de programas las cuenta, en su propio renglón.
  const cuenta = (f: Partial<Filtro>) => obras.filter((o) => !esOtraAccion(o) && pasaFiltro(o, { ...filtro, ...f })).length
    + porDefinir(obras, { ...filtro, ...f }).reduce((t, x) => t + x.faltan, 0);
  const cuentaConOtras = (f: Partial<Filtro>) => obras.filter((o) => pasaFiltro(o, { ...filtro, ...f })).length
    + porDefinir(obras, { ...filtro, ...f }).reduce((t, x) => t + x.faltan, 0);
  function alternar<T>(lista: T[], v: T): T[] { return lista.includes(v) ? lista.filter((x) => x !== v) : [...lista, v]; }
  // En teléfono la lista de programas empieza plegada: el mapa necesita el espacio.
  const [programasAbiertos] = useState(() => !window.matchMedia('(max-width: 700px)').matches);
  return (
    <section className="ob-filtros" aria-label="Filtrar obras">
      <EstatusYAnios anios={anios} filtro={filtro} onFiltro={onFiltro} cuenta={cuenta} sinEstatus={sinEstatusDe(obras, filtro)} />
      <FiltroDg obras={obras} filtro={filtro} onFiltro={onFiltro} cuenta={cuenta} />
      {antesDeProgramas}
      <details className="ob-programas" open={programasAbiertos}>
        <summary>
          Programas <span>{filtro.programas.length ? `${filtro.programas.length} de ${PROGRAMAS.length}` : 'todos'}</span>
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        {/* 9 dic 2026: el buscador ya no busca programas: busca obras, colonias y UT (sin leyenda de qué se busca, pedido del usuario). */}
        {(onObra || onColonia) && <Buscador obras={obras} filtro={filtro} onObra={onObra} onColonia={onColonia} />}
        {porEje(PROGRAMAS.map((p) => ({ programa: p }))).map(({ eje, grupos }) => {
          // Un clic en el eje elige (o quita) todos sus programas.
          const ids = grupos.map((g) => g.programa.id);
          const todos = ids.every((id) => filtro.programas.includes(id));
          const n = cuenta({ programas: ids });
          return (
            <div key={eje?.n ?? 0} className="ob-filtro-eje">
              {eje ? (
                <button type="button" className="ob-filtro-eje-cab" aria-pressed={todos} disabled={!n && !todos} title={`Eje ${eje.n}: ${eje.nombre}`}
                  onClick={() => onFiltro({ ...filtro, programas: todos ? filtro.programas.filter((x) => !ids.includes(x)) : [...new Set([...filtro.programas, ...ids])] })}>
                  <Insignia eje={eje} />
                  <span>{eje.corto}</span>
                  <small>{formatoEntero(n)}</small>
                </button>
              ) : (
                // «Otras obras»: ocultas al inicio; el encabezado las muestra u oculta en mapa y conteos.
                <button type="button" className="ob-filtro-eje-cab ob-otras" aria-pressed={!!filtro.otras} title={OTRAS.detalle}
                  onClick={() => onFiltro({ ...filtro, otras: !filtro.otras })}>
                  <Insignia eje={null} />
                  <span>{OTRAS.nombre} <em>{filtro.otras ? 'visibles · ocultar' : 'ocultas · mostrar'}</em></span>
                  <small>{formatoEntero(cuentaConOtras({ otras: true, programas: ids }))}</small>
                </button>
              )}
              <ul>
                {grupos.map(({ programa: p }) => {
                  const n = (eje ? cuenta : cuentaConOtras)({ programas: [p.id] });
                  return (
                    <li key={p.id}>
                      <button type="button" aria-pressed={filtro.programas.includes(p.id)} disabled={!n && !filtro.programas.includes(p.id)} onClick={() => onFiltro({ ...filtro, programas: alternar(filtro.programas, p.id) })} title={p.nombre}>
                        <Muestra programa={p.id} />
                        
                        <span>{p.corto}</span>
                        <small>{formatoEntero(n)}</small>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </details>
    </section>
  );
};

/**
 * Obras que se cuentan pero no se ven en el mapa: no tienen frente (geometría) en las bases.
 * Por programa, con lo que esté a la vista (respeta los filtros).
 */
const SinFrente: React.FC<{ obras: Obra[]; faltan: ReturnType<typeof porDefinir> }> = ({ obras, faltan }) => {
  const sin = obras.filter((o) => !o.coordenadas);
  const total = sin.length + faltan.reduce((t, x) => t + x.faltan, 0);
  if (!total) return null;
  const grupos = porPrograma(sin).sort((a, b) => b.obras.length - a.obras.length);
  return (
    <section className="ob-sinfrente" aria-label="Obras sin frente definido">
      <p className="ob-sinfrente-cab">
        <MapPinOff size={15} aria-hidden="true" />
        <b>{formatoEntero(total)}</b> {total === 1 ? 'obra sin frente definido' : 'obras sin frente definido'}
        <small>se cuentan, pero aún no tienen ubicación para verse en el mapa</small>
      </p>
      <ul>
        {grupos.map(({ programa, obras: lista }) => (
          <li key={programa.id}><Muestra programa={programa.id} /><span title={programa.nombre}>{programa.corto}</span><b>{formatoEntero(lista.length)}</b><small>sin frente definido</small></li>
        ))}
        {faltan.map((x) => (
          <li key={`meta-${x.programa}`} title={`Meta ${x.meta}: ${x.registradas} con frente definido, ${x.faltan} sin referencia geográfica (${x.anio})`}>
            <Muestra programa={x.programa} /><span>{PROGRAMA.get(x.programa)?.corto} <i>meta {formatoEntero(x.meta)}</i></span><b>{formatoEntero(x.faltan)}</b><small>por definir</small>
          </li>
        ))}
      </ul>
    </section>
  );
};

/** Total de obras de lo que está a la vista (la inversión total no se muestra en la tarjeta). */
/** Lista para entrar a una alcaldía desde la pantalla de inicio (pedido del 9 nov 2026); el número respeta los filtros. */
const ElegirAlcaldia: React.FC<{ obras: Obra[]; filtro: Filtro; onAlcaldia: (a: string) => void }> = ({ obras, filtro, onAlcaldia }) => (
  <label className="ob-alcaldia-cambiar">
    <select aria-label="Ir a una alcaldía" value="" onChange={(e) => e.target.value && onAlcaldia(e.target.value)}>
      <option value="">Elige una alcaldía</option>
      {ALCALDIAS.map((a) => {
        const n = obras.filter((o) => o.alcaldias.includes(a) && !esOtraAccion(o) && pasaFiltro(o, filtro)).length;
        return <option key={a} value={a}>{a} ({formatoEntero(n)})</option>;
      })}
    </select>
    <ChevronDown size={17} aria-hidden="true" />
  </label>
);

/** Total de la Ciudad: «2,346 obras en la Ciudad de México» (con la letra de «obras») y, a un lado, la lista de alcaldías. */
const Totales: React.FC<{ obras: Obra[]; faltan: number; otras: number; alLado?: React.ReactNode }> = ({ obras, faltan, otras, alLado }) => {
  const total = obras.length + faltan;
  return (
    <div className="ob-totales ob-totales-ciudad">
      <p className="ut-explorador-total">
        <b>{formatoEntero(total)}</b>
        <span>{total === 1 ? 'obra' : 'obras'} en la <i>Ciudad de México</i></span>
      </p>
      {alLado}
      {otras > 0 && <p className="ob-otras-nota">+ {formatoEntero(otras)} {otras === 1 ? 'otra obra' : 'otras obras'} a la vista (no se cuentan)</p>}
    </div>
  );
};

export const Ciudad: React.FC<{ obras: Obra[]; visibles: Obra[]; filtro: Filtro; onFiltro: (f: Filtro) => void; generado: string | null; colorPor: 'programa' | 'estatus'; onColorPor: (c: 'programa' | 'estatus') => void; onReporte?: () => void; preparandoReporte?: boolean; onCrearReporte?: () => void; onAlcaldia?: (a: string) => void; onObra?: (id: string) => void; onColonia?: (c: ColoniaFiltro) => void }> = ({ obras, visibles, filtro, onFiltro, generado, colorPor, onColorPor, onReporte, preparandoReporte, onCrearReporte, onAlcaldia, onObra, onColonia }) => (
  <div className="ut-explorador ob-ciudad">
    <header className="ob-cab">
      {(() => {
        // Quitar filtros, siempre a la vista arriba (con muchos filtros, el final de la lista queda fuera de pantalla).
        const n = filtro.etapas.length + filtro.anios.length + (filtro.dgs?.length ?? 0) + filtro.programas.length + (filtro.otras ? 1 : 0);
        // Reporte por programa: con uno o más programas elegidos en los filtros.
        const reporte = onReporte && filtro.programas.length > 0 && visibles.length > 0;
        return n > 0 || reporte || onCrearReporte ? (
          <div className="ob-cab-acciones">
            {n > 0 && (
              <button type="button" className="ob-limpiar" onClick={() => onFiltro(SIN_FILTRO)} aria-label={`Quitar ${n} ${n === 1 ? 'filtro' : 'filtros'}`}>
                <RotateCcw size={14} aria-hidden="true" /> Quitar filtros <b>{n}</b>
              </button>
            )}
            {reporte && (
              <button type="button" className="ob-reporte-btn ob-reporte-btn-borde" onClick={onReporte} disabled={preparandoReporte} title="Ficha ejecutiva de los programas elegidos (PDF)">
                <FileText size={15} aria-hidden="true" /> {preparandoReporte ? 'Preparando…' : 'Reporte'}
              </button>
            )}
            {onCrearReporte && (
              <button type="button" className="ob-reporte-btn ob-reporte-btn-borde ob-crear-btn" onClick={onCrearReporte} title="Reporte completo: elige obras, hojas, listado, textos y estilo (PDF y Excel)">
                <FilePlus2 size={15} aria-hidden="true" /> Crear reporte
              </button>
            )}
          </div>
        ) : null;
      })()}
      <img src={logoGobierno} alt="Gobierno de la Ciudad de México" />
      <div>
        <p className="ut-antetitulo">Secretaría de Obras y Servicios</p>
        <h1>Obras <span>2024–2026</span></h1>
      </div>
    </header>
    <Totales obras={visibles.filter((o) => !esOtraAccion(o))} faltan={porDefinir(obras, filtro).reduce((t, x) => t + x.faltan, 0)} otras={visibles.filter(esOtraAccion).length}
      alLado={onAlcaldia && <ElegirAlcaldia obras={obras} filtro={filtro} onAlcaldia={onAlcaldia} />} />
    {/* Obras sin frente definido: debajo de los años (pedido del 9 nov 2026). */}
    <Filtros obras={obras} filtro={filtro} onFiltro={onFiltro} onObra={onObra} onColonia={onColonia}
      antesDeProgramas={<SinFrente obras={visibles.filter((o) => !esOtraAccion(o))} faltan={porDefinir(obras, filtro)} />} />
    <div className="ob-colorpor" role="radiogroup" aria-label="Color de las obras en el mapa">
      <span>Color en el mapa</span>
      {([['programa', 'Programa'], ['estatus', 'Estatus']] as const).map(([id, nombre]) => (
        <button key={id} type="button" role="radio" aria-checked={colorPor === id} onClick={() => onColorPor(id)}>{nombre}</button>
      ))}
    </div>
    {generado && <p className="ob-corte">Fuente: reportes_ps (SIG SOBSE y SICOPS unificadas) · datos al {new Date(generado.length > 10 ? generado : `${generado}T12:00:00`).toLocaleString('es-MX', { day: 'numeric', month: 'long', year: 'numeric', ...(generado.length > 10 ? { hour: '2-digit', minute: '2-digit' } : {}) })}</p>}
  </div>
);

/**
 * Carrusel de alcaldías (vista de ciudad, pantalla amplia): cuatro por bloque, cada
 * una con sus obras por programa. Un clic en la alcaldía o en un programa la abre.
 */
export const CarruselAlcaldias: React.FC<{ obras: Obra[]; onAlcaldia: (a: string) => void }> = ({ obras, onAlcaldia }) => {
  const grupos = porAlcaldia(obras);
  const pista = useRef<HTMLDivElement>(null);
  const POR_BLOQUE = 2;
  const paginas = Math.max(1, Math.ceil(grupos.length / POR_BLOQUE));
  const bloques = Array.from({ length: paginas }, (_, n) => grupos.slice(n * POR_BLOQUE, (n + 1) * POR_BLOQUE));
  const [pagina, setPagina] = useState(0);
  const destinoRef = useRef<number | null>(null);
  const actual = () => destinoRef.current ?? pagina;
  const ir = (n: number) => {
    const t = pista.current;
    if (!t) return;
    const destino = Math.max(0, Math.min(paginas - 1, n));
    destinoRef.current = destino;
    setPagina(destino);
    const reducir = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    t.scrollTo({ left: destino * t.clientWidth, behavior: reducir ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    const t = pista.current;
    if (!t) return;
    const alMover = () => {
      const p = Math.round(t.scrollLeft / Math.max(1, t.clientWidth));
      if (destinoRef.current !== null) {
        if (Math.abs(t.scrollLeft - destinoRef.current * t.clientWidth) < 2) destinoRef.current = null;
        return;
      }
      setPagina(p);
    };
    t.addEventListener('scroll', alMover, { passive: true });
    return () => t.removeEventListener('scroll', alMover);
  }, []);
  useEffect(() => {
    if (pagina > paginas - 1) ir(paginas - 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paginas]);
  if (!grupos.length) return null;
  return (
    <section
      className="ut-carrusel-alcaldias ob-carrusel"
      aria-roledescription="carrusel"
      aria-label="Obras por alcaldía"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); ir(actual() + 1); }
        if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); ir(actual() - 1); }
      }}
    >
      <div className="ut-ca-pista" ref={pista}>
        {bloques.map((bloque, n) => (
          <div key={n} className="ut-ca-bloque" aria-label={`Bloque ${n + 1} de ${paginas}`} inert={n !== pagina || undefined}>
            {bloque.map((g) => (
              <article key={g.alcaldia} className="ut-ca-columna">
                <button type="button" className="ut-ca-alcaldia" onClick={() => onAlcaldia(g.alcaldia)}>
                  {g.alcaldia}
                  <span>{plural(g.obras.filter((o) => !esOtraAccion(o)).length).toUpperCase()}</span>
                </button>
                <ul className="ob-ca-programas">
                  {porEje(porPrograma(g.obras)).map(({ eje, grupos: delEje }) => (
                    <li key={eje?.n ?? 0}>
                      <button type="button" onClick={() => onAlcaldia(g.alcaldia)} title={eje ? `Eje ${eje.n}: ${eje.nombre}` : OTRAS.detalle}>
                        <Insignia eje={eje} />
                        <span>{eje ? eje.corto : OTRAS.nombre}</span>
                        <b>{delEje.reduce((t, x) => t + x.obras.length, 0)}</b>
                      </button>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        ))}
      </div>
      {paginas > 1 && (
        <nav className="ut-ca-mandos" aria-label="Recorrer alcaldías">
          <button type="button" className="ut-ca-flecha" onClick={() => ir(actual() - 1)} disabled={pagina === 0} aria-label="Alcaldías anteriores"><ChevronLeft size={22} /></button>
          <div className="ut-ca-puntos" role="tablist" aria-label="Bloque de alcaldías">
            {Array.from({ length: paginas }, (_, n) => (
              <button key={n} type="button" role="tab" aria-selected={n === pagina} aria-label={`${bloques[n][0].alcaldia} a ${bloques[n][bloques[n].length - 1].alcaldia}`} onClick={() => ir(n)} />
            ))}
          </div>
          <button type="button" className="ut-ca-flecha" onClick={() => ir(actual() + 1)} disabled={pagina >= paginas - 1} aria-label="Siguientes alcaldías"><ChevronRight size={22} /></button>
        </nav>
      )}
    </section>
  );
};

/**
 * Cuántas obras lleva cada Dirección General: barra segmentada y chips. Con `onElegir`, cada chip
 * filtra la lista (otro clic lo quita). Con una sola Dirección solo la nombra.
 */
const DesgloseDg: React.FC<{ obras: Obra[]; elegida?: string | null; onElegir?: (dg: string | null) => void; titulo?: string }> = ({ obras, elegida, onElegir, titulo }) => {
  const grupos = porDg(obras);
  if (!obras.length) return null;
  const total = obras.length;
  return (
    <div className="ob-dg" aria-label="Obras por Dirección General">
      {titulo && <p className="ob-dg-titulo">{titulo}</p>}
      {grupos.length > 1 && (
        <span className="ob-dg-barra" aria-hidden="true">
          {grupos.map(({ dg, n }) => (
            <span key={dg?.clave ?? '—'} style={{ flexGrow: n, background: dg?.color ?? '#b9b0c0', opacity: elegida && elegida !== dg?.clave ? 0.25 : 1 }} />
          ))}
        </span>
      )}
      <span className="ob-dg-chips">
        {grupos.map(({ dg, n }) => {
          const clave = dg?.clave ?? null;
          const activo = !!elegida && elegida === clave;
          const contenido = (
            <>
              <i style={{ background: dg?.color ?? '#b9b0c0' }} aria-hidden="true" />
              {dg?.corto ?? 'Sin dirección'} <b>{formatoEntero(n)}</b>
              {grupos.length > 1 && <small>{Math.round((n / total) * 100)}%</small>}
            </>
          );
          return onElegir && grupos.length > 1 ? (
            <button key={clave ?? '—'} type="button" className="ob-dg-chip" aria-pressed={activo} title={dg?.nombre ?? 'Sin Dirección General en la base'} onClick={() => onElegir(activo ? null : clave)}>{contenido}</button>
          ) : (
            <span key={clave ?? '—'} className="ob-dg-chip" title={dg?.nombre ?? 'Sin Dirección General en la base'}>{contenido}</span>
          );
        })}
      </span>
    </div>
  );
};

export const VistaAlcaldia: React.FC<{
  alcaldia: string;
  obras: Obra[];
  resaltada: string | null;
  onObra: (id: string) => void;
  onCiudad: () => void;
  onResaltar: (id: string | null) => void;
  onReporte?: () => void;
  preparandoReporte?: boolean;
  /** «Crear reporte» (reporte completo y configurable), con esta alcaldía ya elegida. */
  onCrearReporte?: () => void;
  /** Estatus elegidos en los filtros: con uno, el total ya es de ese estatus; con varios, solo se desglosan esos. */
  etapasFiltro?: Etapa[];
  /** Filtros de estatus y año también dentro de la alcaldía (pedido del 9 nov 2026): `todas` son las obras sin filtrar. */
  todas?: Obra[];
  filtro?: Filtro;
  onFiltro?: (f: Filtro) => void;
}> = ({ alcaldia, obras, resaltada, onObra, onCiudad, onResaltar, onReporte, preparandoReporte, onCrearReporte, etapasFiltro = [], todas, filtro, onFiltro }) => {
  const etapaUnica = etapasFiltro.length === 1 ? etapasFiltro[0] : null;
  const propias = obras.filter((o) => o.alcaldias.includes(alcaldia));
  // Dirección General elegida en la cabecera: filtra todas las listas de la alcaldía.
  const [dgAlcaldia, setDgAlcaldia] = useState<string | null>(null);
  const grupos = porPrograma(dgAlcaldia ? propias.filter((o) => o.dg === dgAlcaldia) : propias);
  const variosProgramas = porPrograma(propias).length > 1;
  // Con muchos programas, cada grupo se abre y cierra; al entrar, abiertos los chicos.
  const [cerrados, setCerrados] = useState<Set<string>>(() => new Set(grupos.length > 2 ? grupos.filter((g) => g.obras.length > 12).map((g) => g.programa.id) : []));
  // Dirección General elegida dentro de cada programa (filtra su lista).
  const [dgPorPrograma, setDgPorPrograma] = useState<Record<string, string | null>>({});
  return (
    <div className="ut-nivel">
      <div className="ut-desplazable">
        {/* Encabezado como el de la Ciudad (pedido del 9 nov 2026): logo, Secretaría, volver, «Obras 2024–2026», la alcaldía con
            su reporte, el total en su banner, estatus en un renglón, años y las DG. */}
        <header className="ut-alcaldia-cab ob-alcaldia-cab">
          <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="ob-alcaldia-logo" />
          <p className="ut-antetitulo">Secretaría de Obras y Servicios</p>
          <button type="button" className="ut-regresar ob-alcaldia-volver" onClick={onCiudad} aria-label="Volver a la Ciudad de México">
            <ArrowLeft size={18} strokeWidth={2.6} aria-hidden="true" />
            <span><small>Volver a</small>la Ciudad de México</span>
          </button>
          <p className="ob-alcaldia-obras">Obras <span>2024–2026</span></p>
          <div className="ob-alcaldia-titulo">
            <div>
              <p className="ut-antetitulo">Alcaldía</p>
              <h1 className="ut-titulo">{alcaldia}</h1>
            </div>
            {(propias.length > 0 && (onReporte || onCrearReporte) || (todas && filtro && onFiltro)) && (
              <div className="ob-alcaldia-reportes">
                {propias.length > 0 && onReporte && (
                  <button type="button" className="ob-reporte-btn" onClick={onReporte} disabled={preparandoReporte} title="Ficha rápida de la alcaldía (PDF)">
                    <FileText size={16} aria-hidden="true" /> {preparandoReporte ? 'Preparando…' : 'Reporte'}
                  </button>
                )}
                {propias.length > 0 && onCrearReporte && (
                  <button type="button" className="ob-reporte-btn ob-reporte-btn-borde ob-crear-btn" onClick={onCrearReporte} title="Reporte completo y configurable (PDF y Excel)">
                    <FilePlus2 size={15} aria-hidden="true" /> Crear reporte
                  </button>
                )}
                {todas && filtro && onFiltro && <ElegirZona tipo="colonia" alcaldia={alcaldia} todas={todas} filtro={filtro} onFiltro={onFiltro} />}
                {todas && filtro && onFiltro && <ElegirZona tipo="ut" alcaldia={alcaldia} todas={todas} filtro={filtro} onFiltro={onFiltro} />}
              </div>
            )}
          </div>
          <div className="ob-alcaldia-resumen">
          {todas && filtro && onFiltro && (() => {
            // Mismos botones que en la Ciudad; cuentan las obras de esta alcaldía (sin «Otras acciones», como el total de arriba).
            const deAlcaldia = todas.filter((o) => o.alcaldias.includes(alcaldia) && !esOtraAccion(o));
            // Años: los de todo el visor (2024, 2025, 2026), aunque la alcaldía no tenga obras de alguno (sale con 0).
            const anios = Array.from(new Set<number>(todas.flatMap((o) => (o.anio != null ? [o.anio] : [])))).sort((a, b) => a - b);
            const total = (() => {
            const contadas = propias.filter((o) => !esOtraAccion(o)), otras = propias.length - contadas.length;
            return (
              <div className="ob-totales">
                <p className="ut-explorador-total">
                  <b>{formatoEntero(contadas.length)}</b>
                  <span>{contadas.length === 1 ? 'obra' : 'obras'}{etapaUnica && ` ${(contadas.length === 1 ? ETAPA.get(etapaUnica)!.singular : ETAPA.get(etapaUnica)!.nombre).toLowerCase()}`}</span>
                </p>
                <p className="ut-explorador-cobertura">{filtro?.colonia?.alcaldia === alcaldia ? `en la ${textoZona(filtro.colonia)}, ${alcaldia}` : `en la alcaldía ${alcaldia}`}</p>
                {otras > 0 && <p className="ob-otras-nota">+ {formatoEntero(otras)} {otras === 1 ? 'otra obra' : 'otras obras'} a la vista (no se cuentan)</p>}
              </div>
            );
            })();

            const cuenta = (f: Partial<Filtro>) => deAlcaldia.filter((o) => pasaFiltro(o, { ...filtro, ...f })).length;
            const nProg = filtro.programas.length;
            const dgsFiltro = filtro.dgs ?? [];
            return (
              <section className="ob-filtros ob-filtros-alcaldia" aria-label="Filtrar las obras de la alcaldía">
                <EstatusYAnios anios={anios} filtro={filtro} onFiltro={onFiltro} cuenta={cuenta} encabezado={total} sinEstatus={sinEstatusDe(deAlcaldia, filtro)} />
                {/* Direcciones Generales elegidas en la Ciudad (16 nov 2026): se dice y se pueden quitar desde aquí. */}
                {dgsFiltro.length > 0 && (
                  <p className="ob-filtro-prog">
                    Solo obras de {dgsFiltro.map((d) => dgDe(d)!.corto).join(dgsFiltro.length === 2 ? ' y ' : ', ')}
                    <button type="button" className="ob-limpiar" onClick={() => onFiltro({ ...filtro, dgs: [] })}>Ver todas las Direcciones</button>
                  </p>
                )}
                {nProg > 0 && (
                  <p className="ob-filtro-prog">
                    {nProg === 1 ? `Solo el programa ${PROGRAMA.get(filtro.programas[0])?.corto ?? filtro.programas[0]}` : `Solo ${nProg} programas elegidos`}
                    <button type="button" className="ob-limpiar" onClick={() => onFiltro({ ...filtro, programas: [] })}>Ver todos los programas</button>
                  </p>
                )}
              </section>
            );
          })()}
          <DesgloseDg obras={propias.filter((o) => !esOtraAccion(o))} titulo="Por Dirección General" elegida={dgAlcaldia} onElegir={setDgAlcaldia} />
          </div>
        </header>
        {propias.length > 0 && (
          <h2 className="ob-lista-titulo">
            <span>Listado de obras</span>
            <b>{formatoEntero(grupos.reduce((t, g) => t + g.obras.length, 0))}</b>
          </h2>
        )}
        {propias.length === 0 ? (
          <p className="ut-vacio">No hay obras con estos filtros en esta alcaldía.</p>
        ) : (
          <div className="ob-grupos" onPointerLeave={() => onResaltar(null)}>
            {porEje(grupos).map(({ eje, grupos: delEje }) => (
              <section key={eje?.n ?? 0} className="ob-eje-bloque" aria-label={eje ? `Eje ${eje.n}: ${eje.nombre}` : OTRAS.nombre}>
                <h2 className="ob-eje-cab" style={{ '--c': eje?.color ?? OTRAS.color } as React.CSSProperties}>
                  <Insignia eje={eje} />
                  <span><small>{eje ? `Eje ${eje.n}` : 'Fuera de los ejes del informe'}</small>{eje ? eje.nombre : OTRAS.nombre}</span>
                  <b>{formatoEntero(delEje.reduce((t, g) => t + g.obras.length, 0))}</b>
                </h2>
            {delEje.map(({ programa, obras: lista }) => {
              const abierto = !cerrados.has(programa.id);
              return (
                <section key={programa.id} className="ob-grupo">
                  <button
                    type="button"
                    className="ob-grupo-cab"
                    aria-expanded={abierto}
                    onClick={() => setCerrados((c) => { const n = new Set(c); if (abierto) n.add(programa.id); else n.delete(programa.id); return n; })}
                  >
                    <Muestra programa={programa.id} />
                    <span>{programa.nombre}</span>
                    <b>{lista.length}</b>
                    <ChevronDown size={16} aria-hidden="true" />
                  </button>
                  {abierto && variosProgramas && !dgAlcaldia && new Set(lista.map((o) => o.dg)).size > 1 && (
                    <DesgloseDg obras={lista} elegida={dgPorPrograma[programa.id] ?? null} onElegir={(dg) => setDgPorPrograma((m) => ({ ...m, [programa.id]: dg }))} />
                  )}
                  {abierto && (
                    <ul className="ut-lista">
                      {lista.filter((o) => dgAlcaldia || !dgPorPrograma[programa.id] || o.dg === dgPorPrograma[programa.id]).map((o) => (
                        <li key={o.id}>
                          <button
                            type="button"
                            className="ut-lista-btn"
                            data-resaltada={resaltada === o.id}
                            onClick={() => onObra(o.id)}
                            onPointerEnter={() => onResaltar(o.id)}
                            onFocus={() => onResaltar(o.id)}
                            onBlur={() => onResaltar(null)}
                          >
                            <Muestra programa={o.programa} />
                            <span className="ut-lista-txt">
                              <b>{o.titulo}</b>
                              <small>{[o.anio, o.colonia && `Col. ${o.colonia}`, !o.coordenadas && 'sin frente definido'].filter(Boolean).join(' · ')}{o.dg && <em className="ob-dg-marca" style={{ '--c': dgDe(o.dg)!.color } as React.CSSProperties}>{dgDe(o.dg)!.corto}</em>}</small>
                            </span>
                            <ChevronRight size={18} aria-hidden="true" />
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

/** Ajusta la ficha para que quepa sin scroll en pantalla amplia (igual que UTOPÍAS). */
const AMPLIA = '(min-width: 701px) and (min-height: 501px) and (orientation: landscape)';
function useAjusteSinScroll(caja: React.RefObject<HTMLDivElement | null>, contenido: React.RefObject<HTMLDivElement | null>, clave: string) {
  useLayoutEffect(() => {
    const c = caja.current, d = contenido.current;
    if (!c || !d) return;
    let cuadro = 0;
    const ajustar = () => {
      if (!window.matchMedia(AMPLIA).matches) { d.style.zoom = ''; return; }
      d.style.zoom = '1';
      let z = 1;
      // Como mínimo 92 %: con información general y alcances, mejor desplazar que hacer las cifras ilegibles.
      for (let i = 0; i < 6 && c.scrollHeight > c.clientHeight + 1 && z > 0.92; i++) {
        z = Math.max(0.92, z * (c.clientHeight / c.scrollHeight) * 0.995);
        d.style.zoom = String(z);
      }
    };
    const pedir = () => { cancelAnimationFrame(cuadro); cuadro = requestAnimationFrame(ajustar); };
    ajustar();
    const ro = new ResizeObserver(pedir);
    ro.observe(c);
    ro.observe(d);
    window.addEventListener('resize', pedir);
    return () => { cancelAnimationFrame(cuadro); ro.disconnect(); window.removeEventListener('resize', pedir); };
  }, [caja, contenido, clave]);
}


/** Avance físico: barra con el %, su fecha y de dónde sale; el registro descartado, en nota. */
const Avance: React.FC<{ obra: Obra }> = ({ obra: o }) => {
  const fecha = (f: string | null) => (f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : null);
  return (
    <section className="ut-bloque ob-avance" data-color="proyecto" aria-label="Avance físico">
      <header>
        <h2>Avance físico</h2>
        <p className="ut-bloque-total">{o.avance != null ? <b>{textoAvance(o.avance)}</b> : '—'}</p>
      </header>
      {o.avance != null && <div className="ob-barra" role="img" aria-label={`${o.avance}% de avance`}><i style={{ width: `${Math.max(0, Math.min(100, o.avance))}%` }} /></div>}
      <p className="ut-bloque-nota">
        {o.avancePorEstatus
          ? `100 % por estar ${o.etapa === 'inaugurada' ? 'inaugurada' : 'terminada'}${o.avanceBase != null ? ` · la base registraba ${o.avanceBase.toLocaleString('es-MX', { maximumFractionDigits: 2 })} %${o.avanceDe ? ` (${o.avanceDe}${fecha(o.avanceFecha) ? `, ${fecha(o.avanceFecha)}` : ''})` : ''}` : ' · sin avance capturado en la base'}`
          : o.avance == null ? 'Sin avance capturado.' : [o.avanceDe, fecha(o.avanceFecha) ? `al ${fecha(o.avanceFecha)}` : 'sin fecha de captura'].filter(Boolean).join(' · ')}
      </p>
      {o.tambien.length > 0 && (
        <p className="ob-tambien">
          También registrada en {o.tambien.map((t) => `${t.fuente} (${t.avance != null ? `${t.avance}%` : 'sin avance'}${t.fecha ? `, ${fecha(t.fecha)}` : ''})`).join(', ')}: se muestra el avance que da reportes_ps.
        </p>
      )}
    </section>
  );
};

// ── Información general y alcances (reportes_ps) ───────────────────────────
// Las bases escriben en mayúsculas y a veces sin acentos: solo se ajusta la presentación.
const ACENTOS: [RegExp, string][] = [
  [/\bPOBLACION\b/g, 'POBLACIÓN'], [/\bINVERSION\b/g, 'INVERSIÓN'], [/\bCAPTACION\b/g, 'CAPTACIÓN'], [/\bVOCACION\b/g, 'VOCACIÓN'],
  [/\bUTOPIA\b/g, 'UTOPÍA'], [/\bAREA\b/g, 'ÁREA'], [/\bNUMERO\b/g, 'NÚMERO'], [/\bKILOMETROS\b/g, 'KILÓMETROS'], [/\bNUCLEO\b/g, 'NÚCLEO'],
  [/\bMODULO\b/g, 'MÓDULO'], [/\bSENA\b/g, 'SEÑA'], [/\bILUMINACION\b/g, 'ILUMINACIÓN'], [/\bIMPERMEABILIZACION\b/g, 'IMPERMEABILIZACIÓN'],
  [/\bINTERVENCION\b/g, 'INTERVENCIÓN'], [/\bCONSTRUCCION\b/g, 'CONSTRUCCIÓN'], [/\bREHABILITACION\b/g, 'REHABILITACIÓN'], [/\bINSTALACION\b/g, 'INSTALACIÓN'],
  [/\bAPLICACION\b/g, 'APLICACIÓN'], [/\bCOLOCACION\b/g, 'COLOCACIÓN'], [/\bSUSTITUCION\b/g, 'SUSTITUCIÓN'], [/\bHERRERIA\b/g, 'HERRERÍA'],
  [/\bEXPLORACION\b/g, 'EXPLORACIÓN'], [/\bRECREACION\b/g, 'RECREACIÓN'], [/\bEDUCACION\b/g, 'EDUCACIÓN'], [/\bCANCELERIA\b/g, 'CANCELERÍA'],
  [/\bCERAMIC([OA]S?)\b/g, 'CERÁMIC$1'], [/\bELECTRIC([OA]S?)\b/g, 'ELÉCTRIC$1'], [/\bHIDRAULIC([OA]S?)\b/g, 'HIDRÁULIC$1'], [/\bMETALIC([OA]S?)\b/g, 'METÁLIC$1'],
  [/\bPUBLIC([OA]S?)\b/g, 'PÚBLIC$1'], [/\bTECNIC([OA]S?)\b/g, 'TÉCNIC$1'], [/\bSEÑALETICA\b/g, 'SEÑALÉTICA']
];
// Plurales con acento: NUCLEOS → NÚCLEOS, MODULOS → MÓDULOS, AREAS → ÁREAS…
for (const [sin, con] of [['NUCLEO', 'NÚCLEO'], ['MODULO', 'MÓDULO'], ['AREA', 'ÁREA'], ['NUMERO', 'NÚMERO'], ['UTOPIA', 'UTOPÍA']])
  ACENTOS.push([new RegExp(`\\b${sin}S\\b`, 'g'), `${con}S`]);
const frase = (t: string) => {
  let x = t.toUpperCase();
  for (const [r, s] of ACENTOS) x = x.replace(r, s);
  x = x.toLowerCase();
  return x.charAt(0).toUpperCase() + x.slice(1);
};
const numero = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const ABREVIADAS: Record<string, string> = { 'M²': 'm²', M2: 'm²', 'M³': 'm³', M3: 'm³', ML: 'ml', M: 'm', KM: 'km', KG: 'kg', TON: 'ton', PZA: 'pza', LT: 'lt' };
/**
 * Unidad de un alcance para pantalla: «PIEZA (S)» con 5 → «piezas», con 1 → «pieza»; «MURAL (ES)» → «murales»;
 * M2 → m²; una palabra sin plural marcado se pluraliza («LOCAL» con 3 → «locales»). Lo que no es una palabra
 * («NIVEL SÓTANO», «ORIGEN - DESTINO») se deja como viene, en minúsculas.
 */
function unidadAlcance(u: string | null, n: number | null) {
  if (!u) return '';
  const m = u.trim().match(/^(.*?)\s*\((S|ES)\)$/i);
  const base = (m ? m[1] : u).trim();
  const abreviada = ABREVIADAS[base.toUpperCase()];
  if (abreviada) return abreviada;
  const una = /^[A-ZÁÉÍÓÚÑ]+$/i.test(base);
  const sufijo = n === 1 ? '' : m ? m[2] : una && !/S$/i.test(base) ? (/[AEIOU]$/i.test(base) ? 'S' : 'ES') : '';
  return frase(`${base}${sufijo.toUpperCase()}`).toLowerCase();
}
/** Cifra y unidad de un indicador por separado, para mostrar la cifra en grande. */
function partesInfo(i: Obra['info'][number]): { cifra: string; unidad: string } {
  if (i.texto) return { cifra: i.texto === i.texto.toUpperCase() ? frase(i.texto) : i.texto.charAt(0).toUpperCase() + i.texto.slice(1), unidad: '' };
  if (i.valor == null) return { cifra: '—', unidad: '' };
  const u = (i.unidad ?? '').toUpperCase();
  const iva = /CON IVA/.test(u) ? ' (con IVA)' : '';
  if (/PESOS/.test(u)) {
    if (i.valor >= 1e6) return { cifra: `$${(i.valor / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 2 })}`, unidad: `millones de pesos${iva}` };
    return { cifra: `$${i.valor.toLocaleString('es-MX', { maximumFractionDigits: 0 })}`, unidad: `pesos${iva}` };
  }
  if (/METROS CUADRADOS/.test(u)) return { cifra: numero(i.valor), unidad: 'm²' };
  if (/METROS LINEALES/.test(u)) return { cifra: numero(i.valor), unidad: 'metros' };
  if (/KILOMETROS|KILÓMETROS/.test(u)) return { cifra: numero(i.valor), unidad: 'km' };
  return { cifra: numero(i.valor), unidad: u ? frase(u).toLowerCase() : '' };
}

/** Nota para Yólotl: los datos son del polígono completo, no de la UT. */
const DelPoligono: React.FC<{ obra: Obra }> = ({ obra: o }) =>
  o.pueblo ? <p className="ob-del-poligono">Del polígono completo: {tituloDe(o.pueblo.nombre)} ({o.pueblo.uts} UT)</p> : null;

/** Indicadores de la obra (informacion_general): el monto en grande, textos como etiqueta, el resto en tarjetas. */
const InfoGeneral: React.FC<{ obra: Obra }> = ({ obra: o }) => {
  if (!o.info.length) return null;
  const fuentes = [...new Set(o.info.map((i) => i.fuente))].join(' y ');
  const esMonto = (i: Obra['info'][number]) => /PESOS/i.test(i.unidad ?? '') && i.valor != null;
  const monto = o.info.find(esMonto);
  const textos = o.info.filter((i) => i.texto);
  // Población beneficiada primero; luego lo demás en el orden de la base.
  const resto = o.info.filter((i) => i !== monto && !i.texto).sort((a, b) => Number(/POBLACION|POBLACIÓN/i.test(b.indicador)) - Number(/POBLACION|POBLACIÓN/i.test(a.indicador)));
  return (
    <section className="ut-bloque ob-info" data-color="poblacion" aria-label="Información general">
      <header><h2>Información general</h2></header>
      <DelPoligono obra={o} />
      {monto && (() => {
        const p = partesInfo(monto);
        return (
          <div className="ob-kpi-heroe">
            <span className="ob-kpi-etq">{frase(monto.indicador)}</span>
            <b className="ob-kpi-cifra">{p.cifra}</b>
            <span className="ob-kpi-u">{p.unidad}</span>
          </div>
        );
      })()}
      {textos.map((i) => (
        <div key={i.indicador} className="ob-kpi-texto">
          <span className="ob-kpi-etq">{frase(i.indicador)}</span>
          <b>{partesInfo(i).cifra}</b>
        </div>
      ))}
      {resto.length > 0 && (
        <dl className="ob-kpis">
          {resto.map((i) => {
            const p = partesInfo(i);
            return (
              <div key={`${i.indicador}|${i.unidad}`} className="ob-kpi">
                <dt className="ob-kpi-etq">{frase(i.indicador)}</dt>
                <dd><b className="ob-kpi-cifra">{p.cifra}</b> <span className="ob-kpi-u">{p.unidad}</span></dd>
              </div>
            );
          })}
        </dl>
      )}
      <p className="ut-bloque-nota">Fuente: {fuentes}</p>
    </section>
  );
};

/** Alcances de obra (concepto, acción, cantidad y unidad); los primeros 6 y el resto al pedirlo. */
const VISIBLES = 6;
const Alcances: React.FC<{ obra: Obra }> = ({ obra: o }) => {
  const [todos, setTodos] = useState(false);
  useEffect(() => setTodos(false), [o.id]);
  if (!o.alcances.length) return null;
  const lista = todos ? o.alcances : o.alcances.slice(0, VISIBLES);
  const fuentes = [...new Set(o.alcances.map((a) => a.fuente))].join(' y ');
  return (
    <section className="ut-bloque ob-alcances" data-color="proyecto" aria-label="Alcances de obra">
      <header>
        <h2>Alcances de obra</h2>
        <p className="ut-bloque-total"><b>{o.alcances.length}</b></p>
      </header>
      <DelPoligono obra={o} />
      <ul className="ob-alcances-lista">
        {lista.map((a, k) => (
          <li key={k}>
            <span className="ob-alc-cifra">
              <b>{a.cantidad != null ? numero(a.cantidad) : '—'}</b>
              {a.cantidad != null && <small>{unidadAlcance(a.unidad, a.cantidad)}</small>}
            </span>
            <span className="ob-alc-concepto">{a.concepto ? frase(a.concepto) : 'Sin concepto'}</span>
            {(a.accion || a.tipo) && <span className="ob-alc-accion">{[a.accion && frase(a.accion), a.tipo && frase(a.tipo)].filter(Boolean).join(' · ')}</span>}
          </li>
        ))}
      </ul>
      {o.alcances.length > VISIBLES && (
        <button type="button" className="ut-btn-sutil ob-ver-mas" aria-expanded={todos} onClick={() => setTodos((t) => !t)}>
          {todos ? 'Ver menos' : `Ver los ${o.alcances.length} alcances`}
          <ChevronDown size={14} aria-hidden="true" />
        </button>
      )}
      <p className="ut-bloque-nota">Fuente: {fuentes}</p>
    </section>
  );
};

export const Ficha: React.FC<{
  obra: Obra;
  /** Alcaldía desde la que se abrió (para regresar a ella si la obra está en varias). */
  desde: string | null;
  onAlcaldia: (a: string) => void;
  onCiudad: () => void;
  onUbicar: () => void;
  onFotos: (i: number) => void;
  /** «Crear ficha» de esta obra (creador de reportes, tipo obra). */
  onCrearFicha?: () => void;
}> = ({ obra: o, desde, onAlcaldia, onCiudad, onUbicar, onFotos, onCrearFicha }) => {
  const p = PROGRAMA.get(o.programa);
  const alcaldia = desde && o.alcaldias.includes(desde) ? desde : o.alcaldias[0] ?? null;
  const caja = useRef<HTMLDivElement>(null);
  const contenido = useRef<HTMLDivElement>(null);
  useAjusteSinScroll(caja, contenido, o.id);
  const datos: { etiqueta: string; valor: React.ReactNode; vacio?: boolean }[] = [
    { etiqueta: 'Año', valor: o.anio ?? '—', vacio: o.anio == null },
    { etiqueta: 'Estatus', valor: <span className="ob-estatus" style={{ '--e': o.etapa ? ETAPA.get(o.etapa)!.color : SIN_CLASIFICAR.color } as React.CSSProperties}><i className="ob-estatus-punto" aria-hidden="true" />{textoEstatus(o)}</span>, vacio: !o.etapa },
    { etiqueta: etiquetaCapturado(o), valor: textoCapturado(o), vacio: textoCapturado(o) === 'Sin dato' }
  ];
  return (
    <div className="ut-nivel ut-ficha">
      <Regreso destino={alcaldia ?? 'la Ciudad de México'} onRegresar={() => (alcaldia ? onAlcaldia(alcaldia) : onCiudad())} onCiudad={alcaldia ? onCiudad : undefined} />
      <div className="ut-desplazable" ref={caja}>
        <div className="ut-ajuste" ref={contenido}>
          <header className="ut-ficha-cab">
            <p className="ob-programa" style={{ '--c': p?.color } as React.CSSProperties}><Muestra programa={o.programa} /> {p?.nombre}</p>
            <h1 className="ut-titulo">{o.titulo}</h1>
            {o.pueblo ? (
              <p className="ut-contexto ob-pueblo">Unidad territorial {o.pueblo.cveut} · {formatoEntero(o.pueblo.hectareas)} ha · una de las {o.pueblo.uts} UT del polígono <b>{tituloDe(o.pueblo.nombre)}</b></p>
            ) : o.colonia && <p className="ut-contexto">Col. {o.colonia}</p>}
            {o.dg && <p className="ob-dg-ficha" style={{ '--c': dgDe(o.dg)!.color } as React.CSSProperties}><em>{dgDe(o.dg)!.corto}</em>{dgDe(o.dg)!.nombre}</p>}
            {onCrearFicha && (
              <button type="button" className="ob-reporte-btn ob-reporte-btn-borde ob-crear-btn ob-crear-ficha" onClick={onCrearFicha} title="Ficha de esta obra: datos y avance, alcances, mapa y obras cercanas (PDF y Excel)">
                <FilePlus2 size={15} aria-hidden="true" /> Crear ficha
              </button>
            )}
          </header>

          {o.fotos.length > 0 && (
            <button type="button" className="ut-galeria ob-galeria-ficha" onClick={() => onFotos(0)} aria-label={`Ver ${o.fotos.length} fotografías`}>
              {o.fotos.slice(0, 3).map((f, i) => <img key={f} src={f} alt="" data-n={i} loading="lazy" />)}
              <span className="ut-galeria-rotulo">{o.fotos.length} {o.fotos.length === 1 ? 'fotografía' : 'fotografías'}</span>
            </button>
          )}

          <section className="ut-bloque" data-color="proyecto" aria-label="Datos de la obra">
            <header><h2>Datos de la obra</h2></header>
            <dl data-cols={2}>
              {datos.map((d) => (
                <div key={d.etiqueta} data-vacio={d.vacio || undefined}>
                  <dt>{d.etiqueta}</dt>
                  <dd><b className="ob-dato">{d.valor}</b></dd>
                </div>
              ))}
            </dl>
          </section>

          <Avance obra={o} />

          <InfoGeneral obra={o} />

          <Alcances obra={o} />

          <section className="ut-bloque" data-color="poligonal" aria-label="Ubicación">
            <header><h2>Ubicación</h2></header>
            <dl className="ob-ubicacion">
              {o.ubicacion && <div><dt>Ubicación</dt><dd>{o.ubicacion}</dd></div>}
              {o.colonia && <div><dt>{o.uts && o.uts.length > 1 ? 'Colonias (UT)' : 'Colonia (UT)'}</dt><dd>{o.uts ? o.uts.join(', ') : o.colonia}</dd></div>}
              <div><dt>{o.alcaldias.length > 1 ? 'Alcaldías' : 'Alcaldía'}</dt><dd>{o.alcaldias.join(', ') || '—'}</dd></div>
            </dl>
            {o.coordenadas ? (
              <div className="ut-acciones">
                <button type="button" className="ut-btn-sutil" onClick={onUbicar}><Navigation size={13} aria-hidden="true" /> Ver en el mapa</button>
                <a className="ut-btn-sutil" href={enlaceGoogleMaps(o.coordenadas)} target="_blank" rel="noopener noreferrer">Google Maps <ExternalLink size={12} aria-hidden="true" /></a>
              </div>
            ) : (
              <p className="ut-bloque-nota">Sin frente definido: se cuenta, pero no tiene ubicación en las bases para verse en el mapa.</p>
            )}
          </section>

          {(() => {
            const l = lugarDe(o.programa);
            return (
              <p className="ob-eje">
                <small>{l.eje ? `Eje ${l.eje.n}` : 'Eje'}</small>
                {l.eje ? `${l.eje.nombre}${l.apartado ? `. ${l.apartado.nombre}` : ''}` : 'Fuera del índice del informe'}
              </p>
            );
          })()}
          <p className="ob-fuente">
            Fuente: {o.fuente === 'ps_sicops_final' ? 'SICOPS' : o.fuente === 'sig_sobse' ? 'SIG SOBSE' : 'listado'}{o.ubicacionDe === 'google_maps' ? ' · ubicación tomada de su liga de Google Maps' : ''}
            {o.clave && <code>{o.clave}</code>}
          </p>
        </div>
      </div>
    </div>
  );
};

/** Carrusel de fotos (cambia solo cada 5 s; flechas, miniaturas; clic abre la galería). */
const Carrusel: React.FC<{ fotos: string[]; nombre: string; onAbrir: (i: number) => void }> = ({ fotos, nombre, onAbrir }) => {
  const [i, setI] = useState(0);
  const [pausa, setPausa] = useState(false);
  const n = fotos.length;
  useEffect(() => setI(0), [fotos]);
  useEffect(() => {
    if (n < 2 || pausa || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setI((x) => (x + 1) % n), 5000);
    return () => window.clearInterval(t);
  }, [n, pausa]);
  const ir = (d: number) => setI((x) => (x + d + n) % n);
  const tira = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const b = tira.current?.children[i] as HTMLElement | undefined;
    const t = tira.current;
    if (b && t) t.scrollTo({ left: b.offsetLeft - (t.clientWidth - b.clientWidth) / 2, behavior: 'smooth' });
  }, [i]);
  return (
    <div className="ut-carrusel" role="group" aria-roledescription="carrusel" aria-label={`${nombre}: ${n} ${n === 1 ? 'imagen' : 'imágenes'}`}
      onPointerEnter={() => setPausa(true)} onPointerLeave={() => setPausa(false)} onFocus={() => setPausa(true)} onBlur={() => setPausa(false)}>
      <button type="button" className="ut-carrusel-marco" onClick={() => onAbrir(i)} aria-label={`Ver en grande la imagen ${i + 1} de ${n}`}>
        {fotos.map((f, k) => (
          <img key={f} src={f} alt={`${nombre}, imagen ${k + 1}`} data-activa={k === i} loading={k === i || k === (i + 1) % n ? 'eager' : 'lazy'} decoding="async" aria-hidden={k !== i || undefined} />
        ))}
      </button>
      {n > 1 && (
        <>
          <button type="button" className="ut-carrusel-flecha" data-lado="izq" onClick={() => ir(-1)} aria-label="Imagen anterior"><ChevronLeft size={20} /></button>
          <button type="button" className="ut-carrusel-flecha" data-lado="der" onClick={() => ir(1)} aria-label="Imagen siguiente"><ChevronRight size={20} /></button>
          <span className="ut-carrusel-cuenta" aria-hidden="true">{i + 1} / {n}</span>
          <div className="ut-miniaturas" ref={tira} role="tablist" aria-label="Elegir imagen">
            {fotos.map((f, k) => (
              <button key={f} type="button" role="tab" aria-selected={k === i} aria-label={`Imagen ${k + 1}`} onClick={() => setI(k)}>
                <img src={f} alt="" loading="lazy" decoding="async" />
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
};

/** Vista previa a la derecha del mapa: las fotos de la obra (solo si las hay). */
export const VistaPrevia: React.FC<{ obra: Obra; onAbrir: (i: number) => void }> = ({ obra: o, onAbrir }) => (
  <div className="ut-previa-contenido">
    <section className="ut-previa-tarjeta" aria-labelledby={`ob-previa-${o.id}`}>
      <header className="ut-previa-cab">
        <h2 id={`ob-previa-${o.id}`}>Fotografías</h2>
        <span data-estado="disponible">{o.fotos.length} {o.fotos.length === 1 ? 'fotografía' : 'fotografías'}</span>
      </header>
      <Carrusel fotos={o.fotos} nombre={o.titulo} onAbrir={onAbrir} />
      <p className="ob-previa-nota">Evidencia fotográfica registrada en SICOPS.</p>
    </section>
  </div>
);

/** Galería a pantalla completa (← → y Escape). */
export const Galeria: React.FC<{ obra: Obra; inicio: number; onCerrar: () => void }> = ({ obra, inicio, onCerrar }) => {
  const fotos = obra.fotos;
  const [i, setI] = useState(Math.min(inicio, fotos.length - 1));
  const cerrar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const previo = document.activeElement as HTMLElement | null;
    cerrar.current?.focus();
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopImmediatePropagation(); onCerrar(); }
      if (e.key === 'ArrowRight') { e.stopImmediatePropagation(); setI((n) => Math.min(n + 1, fotos.length - 1)); }
      if (e.key === 'ArrowLeft') { e.stopImmediatePropagation(); setI((n) => Math.max(n - 1, 0)); }
    };
    window.addEventListener('keydown', tecla, true);
    return () => { window.removeEventListener('keydown', tecla, true); previo?.focus?.(); };
  }, [fotos.length, onCerrar]);
  const f = fotos[i];
  if (!f) return null;
  return (
    <div className="ut-consulta" data-ancho="true" role="dialog" aria-modal="false" aria-label={`Fotografías de ${obra.titulo}`}>
      <header className="ut-consulta-cab">
        <div>
          <p className="ut-antetitulo">Fotografía {i + 1} de {fotos.length}</p>
          <h2 className="ut-consulta-titulo">{obra.titulo}</h2>
        </div>
        <button ref={cerrar} type="button" className="ut-cerrar" onClick={onCerrar} aria-label="Cerrar"><X size={20} /></button>
      </header>
      <div className="ut-consulta-cuerpo">
        <figure className="ut-visor">
          <img src={f} alt={`Fotografía ${i + 1} de ${obra.titulo}`} />
          <button type="button" className="ut-visor-flecha" data-lado="izq" disabled={i === 0} onClick={() => setI(i - 1)} aria-label="Anterior"><ChevronLeft size={22} /></button>
          <button type="button" className="ut-visor-flecha" data-lado="der" disabled={i === fotos.length - 1} onClick={() => setI(i + 1)} aria-label="Siguiente"><ChevronRight size={22} /></button>
        </figure>
        {fotos.length > 1 && (
          <div className="ut-miniaturas" role="tablist" aria-label="Fotografías">
            {fotos.map((x, n) => (
              <button key={x} type="button" role="tab" aria-selected={n === i} onClick={() => setI(n)} aria-label={`Fotografía ${n + 1}`}>
                <img src={x} alt="" loading="lazy" />
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
