import React from 'react';
import logoGobierno from '../../assets/logo-gobierno-cdmx.png';
import { ordenEstatus } from './enProyecto';
import { AvanceObra, AvanceProyecto, FaseProyecto } from './Sipro';
import { ETAPAS_SI_HAY, OTRAS, PROGRAMA, dgDe, esOtraAccion, formatoEntero, formatoMonto, lugarDe, porDg, porDgCon, porEje, textoAvance, textoCapturado, etiquetaCapturado, type Etapa, type Obra, type Programa } from '../modelo';
import {
  BloqueSinFrente, ChipsDg, COLOR_POR_DEFINIR, ESTATUS, EstatusObra, KpiPorDefinir, KpiSinClasificar, colorTexto, NOTA_APROXIMADO, ORDEN_ESTATUS, Swatch, Ubicacion, alcancesPorAccion, cifra, complemento, conteo, formatoInfo, infoSumada, nombreEstatus, oracion, parteMonto, totalesPrograma, type Parte
} from '../Reporte';
import { parteEnAlcaldias } from '../tramos';
import { Movible, type Acomodar } from './Movible';
import { ALCALDIA_POR_NOMBRE } from '../Mapa';
import {
  alcaldiaDeGrupo, alcaldiaEnTodas, alcaldiasQueToca, cruzaAlcaldias, autos, columnasEfectivas, conCaja, contexto, dgsDe, frase, gruposDe, hojaPorGrupoEfectiva, esMontoInversion, indicadoresDeObra, ordenListado, tieneDetalle, valorIndicador, montoDe, montoDePrograma, ELEMENTOS_MAPA, type ElementoMapa, montosDelReporte, montoTotalReporte, nivelesEfectivos, nombreGrupo, numerosListado, ordenarAlcaldias, ordenarHojas,
  ordenarObras, ordenarProgramas, parrafos, sumaMontos, textoPorDefinir, fechaHoy, colocarExtras, hojasDe, type ClaveGrupo, type Columna, type Grafica, type Nivel, type TipoFicha, type FiltroReporte, type HojaId, type OpcionesReporte, COLUMNAS_PROYECTO, comentarioDe, comentariosDe, ENCABEZADO_CONS, ENCABEZADO_GRUPO
} from './opciones';
import { ComentariosPrograma, HojaExtraVista, NotaLibre } from './HojasExtra';

// El orden del listado (y el número de cada obra) vive en opciones.ts: lo comparten el listado, el mapa y el Excel.
export { numerosListado, ordenListado } from './opciones';

/** Gráfica de barras del resumen (opción, 10 nov 2026): por estatus, programa (los 12 con más obras) o alcaldía. */
const GraficaResumen: React.FC<{ cual: Exclude<Grafica, 'no'>; obras: Obra[]; filtro: FiltroReporte; color: string; porDefinir?: number }> = ({ cual, obras, filtro, color, porDefinir = 0 }) => {
  let filas: { k: string; nombre: string; n: number; color: string }[];
  if (cual === 'estatus') {
    // Las metas por definir van en «En planeación» (7 dic 2026), como en las casillas del resumen.
    filas = ORDEN_ESTATUS.map((e) => ({ k: e, nombre: ESTATUS.get(e)!.nombre, n: obras.filter((x) => x.etapa === e).length + (e === 'planeacion' ? porDefinir : 0), color: ESTATUS.get(e)!.color }))
      .filter((x) => x.n > 0 || !ETAPAS_SI_HAY.includes(x.k));
  } else if (cual === 'programa') {
    const ids = [...new Set<string>(obras.map((x) => x.programa))];
    filas = ids.map((id) => ({ k: id, nombre: PROGRAMA.get(id)?.corto ?? id, n: obras.filter((x) => x.programa === id).length, color: lugarDe(id).eje?.color ?? OTRAS.color })).sort((p, q) => q.n - p.n);
    if (filas.length > 12) {
      const resto = filas.slice(11);
      filas = [...filas.slice(0, 11), { k: 'otros', nombre: `Otros ${resto.length} programas`, n: resto.reduce((t, x) => t + x.n, 0), color: '#9a8fa3' }];
    }
  } else if (cual === 'dg') {
    filas = porDg(obras).map(({ dg, n }) => ({ k: dg?.clave ?? 'sin', nombre: dg?.corto ?? 'Sin DG registrada', n, color: dg?.color ?? '#9a8fa3' }));
  } else if (cual === 'anio') {
    filas = [...new Set<number | null>(obras.map((x) => x.anio))].sort((p, q) => (p ?? Infinity) - (q ?? Infinity)).map((y) => ({ k: String(y), nombre: y == null ? 'Sin año' : String(y), n: obras.filter((x) => x.anio === y).length, color }));
  } else {
    const als = [...new Set<string>(obras.map((x) => alcaldiaDeGrupo(x, filtro.alcaldias)))];
    filas = als.map((a) => ({ k: a, nombre: a, n: obras.filter((x) => alcaldiaDeGrupo(x, filtro.alcaldias) === a).length, color })).sort((p, q) => q.n - p.n || p.nombre.localeCompare(q.nombre, 'es'));
  }
  filas = filas.filter((f) => f.n > 0);
  const max = Math.max(1, ...filas.map((f) => f.n));
  if (filas.length < 2) return null;
  return (
    <div className="cr-grafica">
      <h3 className="cr-grafica-tit">Obras por {cual === 'estatus' ? 'estatus' : cual === 'programa' ? 'programa' : cual === 'dg' ? 'Dirección General' : cual === 'anio' ? 'año' : 'alcaldía'}</h3>
      {filas.map((f) => (
        <div key={f.k} className="cr-grafica-fila">
          <span className="cr-grafica-nombre">{f.nombre}</span>
          <span className="cr-grafica-barra"><i style={{ width: `${(f.n / max) * 100}%`, background: f.color }} /></span>
          <b>{formatoEntero(f.n)}</b>
        </div>
      ))}
    </div>
  );
};

// Ficha completa del «Crear reporte» (9 nov 2026): las hojas que el usuario eligió, en su orden, con sus
// textos y su estilo. Usa el diseño de la ficha rápida (reporte.css) para que las dos se vean de la misma familia.

export interface MapaHoja { clave: string; titulo: string; alcaldia: string | null; obras: Obra[]; imagen: string | null | undefined; /** Créditos del mapa base y los límites (van al pie del mapa). */ atribucion?: string }

const GRUPO_MIN_HOJA = 8;
const ENCABEZADO: Record<Columna, string> = {
  numero: ENCABEZADO_CONS, numeroGrupo: ENCABEZADO_GRUPO, programa: 'Programa', calle: 'Calle', colonia: 'Colonia (UT)', alcaldia: 'Alcaldía', dg: 'DG', anio: 'Año', fase: 'Fase', avanceProyecto: 'Avance', estatus: 'Estatus', avance: 'Avance', monto: 'Monto', clave: 'Clave'
};

/** Anchos de la tabla con «Proyecto» y «Obra» (1 dic 2026): fijos, para que no se salga de la hoja. */
const ANCHO_PROYECTO: Partial<Record<Columna, string>> = { programa: '0.85in', calle: '0.9in', colonia: '0.82in', alcaldia: '0.82in', dg: '0.62in', anio: '0.4in', fase: '0.8in', avanceProyecto: '0.48in', estatus: '0.72in', avance: '0.5in', monto: '0.8in', clave: '1in' };

/** Las hojas que realmente salen (según las opciones y lo que hay en el reporte). */
export function hojasActivas(o: OpcionesReporte, obras: Obra[], f: FiltroReporte, mapas: number): HojaId[] {
  const ctx = contexto(obras, f);
  const hay: Partial<Record<HojaId, boolean>> = {
    portada: true,
    presentacion: !!o.presentacion.trim(),
    resumen: true,
    programas: ctx.programas.filter((p) => !esOtraAccion({ programa: p })).length > 1 || ctx.alcaldias.length > 1 || obras.some((x) => esOtraAccion(x) && x.dg),
    listado: obras.length > 0,
    mapa: mapas > 0,
    alcances: obras.length > 0,
    porobra: obras.some(tieneDetalle),
    observaciones: !!(o.observaciones.trim() || o.elaboro.trim())
  };
  return ordenarHojas(o.ordenHojas).filter((h) => o.hojas[h] && hay[h]);
}

export const FichaCompleta: React.FC<{ tipo: TipoFicha; obras: Obra[]; filtro: FiltroReporte; o: OpcionesReporte; mapas: MapaHoja[]; faltan?: { programa: string; faltan: number; dg?: string | null; meta?: number; anio?: number }[]; geometrias?: Map<string, GeoJSON.Geometry>; acomodar?: Acomodar }> = ({ tipo, obras, filtro, o, mapas, faltan = [], geometrias, acomodar }) => {
  // Obras adicionales («Otras acciones», 26 nov 2026): no entran al total, los estatus ni el monto. Las que traen Dirección
  // General salen en su DG (aparte de la cifra); las que no, en el recuadro «Otras acciones». Sin el texto «no se suman».
  const contadas = obras.filter((x) => !esOtraAccion(x));
  const adicConDg = obras.filter((x) => esOtraAccion(x) && x.dg);
  const adicSinDg = obras.filter((x) => esOtraAccion(x) && !x.dg);
  // Metas «por definir» (13 nov 2026): se suman al total y a su programa, igual que en el visor.
  const nFaltan = faltan.reduce((t, x) => t + x.faltan, 0);
  const faltanDe = (id: string) => faltan.find((x) => x.programa === id)?.faltan ?? 0;
  const total = contadas.length + nFaltan;
  const ctx = contexto(obras, filtro);
  // Niveles del listado (uno o varios, uno dentro de otro). Con Dirección General o año entre ellos, el resumen lleva
  // también «Obras por Dirección General» u «Obras por año» (13 nov 2026).
  const nv = nivelesEfectivos(o.listado, ctx);
  const a = autos(tipo, obras, filtro);
  const titulo = o.titulo.trim() || a.titulo;
  const lugar = o.lugar.trim() || a.lugar;
  const etiquetaTipo = ({ ciudad: 'Ciudad', alcaldia: 'Alcaldía', programa: 'Programa', ut: 'Unidad Territorial', colonia: 'Colonia', obra: 'Obra' } as const)[tipo];
  const fecha = o.fecha.trim() || fechaHoy();
  const rotulo = o.rotulo.trim() || a.ficha;
  const hojas = hojasActivas(o, obras, filtro, mapas.length);
  // Ficha de alcaldía: las líneas que cruzan a otra alcaldía cuentan solo su tramo dentro de las alcaldías elegidas,
  // igual que la ficha rápida (tramos.ts); la cifra recortada lleva «*» y se explica al final del listado.
  const parte: Parte | undefined = tipo === 'alcaldia' && filtro.alcaldias.length && geometrias
    ? parteEnAlcaldias(filtro.alcaldias, (a) => ALCALDIA_POR_NOMBRE.get(a)?.anillos, geometrias)
    : undefined;
  const rotuloDentro = filtro.alcaldias.length > 1 ? ' dentro de las alcaldías' : ' dentro de la alcaldía';

  // Nombres según el estilo y las correcciones de este reporte (la base no se toca).
  const ed = (x: Obra) => o.ediciones[x.id] ?? {};
  const nombre = (x: Obra) => ed(x).nombre?.trim() || conCaja(x.titulo, x.nombre, o.caja);
  const colonia = (x: Obra) => ed(x).colonia?.trim() || (x.colonia ? (o.caja === 'mayusculas' ? x.colonia.toLocaleUpperCase('es-MX') : x.colonia) : null);
  const alcaldia = (x: Obra) => ed(x).alcaldia?.trim() || alcaldiasQueToca(x, filtro.alcaldias);
  // Calle (campo «calle» de la base), con la misma caja que la colonia.
  const calle = (x: Obra) => (x.ubicacion ? (o.caja === 'mayusculas' ? x.ubicacion.toLocaleUpperCase('es-MX') : x.ubicacion) : null);
  const nombrePrograma = (id: string) => PROGRAMA.get(id)?.nombre ?? id;

  const c = conteo(contadas);
  // Las metas por definir son «En planeación» (7 dic 2026), como en SICOPS.
  c.planeacion += nFaltan;
  const enOrden = ORDEN_ESTATUS.filter((e) => !ETAPAS_SI_HAY.includes(e) || c[e] > 0);
  const mostrados: Etapa[] = filtro.etapas.length ? enOrden.filter((e) => filtro.etapas.includes(e)) : enOrden;
  const unico = mostrados.length === 1 ? mostrados[0] : null;
  const nSinClasificar = filtro.etapas.length ? 0 : contadas.filter((x) => !x.etapa).length;
  // Montos (18 nov 2026): el de cada obra con lo corregido a mano; el total y los de programa, escritos a mano si se activó.
  // En la ficha de alcaldía, el monto de las líneas que cruzan a otra alcaldía es el de su tramo dentro (19 nov 2026), como los km.
  const lector = montosDelReporte(obras, o.ediciones, parteMonto(parte));
  const montos = o.conMontos ? montoTotalReporte(o, contadas, lector.de) : null;
  // «Registrado» solo si todo es lo de la base; con algo corregido o escrito a mano, «de inversión».
  const montoTocado = lector.hay || !!montos?.escrito;
  const ordenPrograma = ordenarProgramas(ctx.programas, obras, o.ordenProgramas);
  const programasOrdenados = ordenPrograma.map((id) => ({ programa: PROGRAMA.get(id) ?? ({ id, nombre: id, corto: id, color: '#6f6478', claves: [], forma: 'punto' } as Programa), obras: obras.filter((x) => x.programa === id) }));
  const gruposContados = programasOrdenados.filter((g) => !esOtraAccion({ programa: g.programa.id }));

  /** «8 terminadas · 2 inauguradas» en su color; con un solo estatus, la palabra. */
  const cifraResumen = (lista: Obra[], porDefinir = 0) => {
    const k = conteo(lista);
    const con = mostrados.filter((e) => k[e] > 0);
    const palabra = (e: Etapa, n: number) => (n === 1 ? nombreEstatus(e) : ESTATUS.get(e)!.nombre).toLowerCase();
    const partes = unico ? [{ e: unico, texto: palabra(unico, lista.length) }] : con.length === 1 && !porDefinir ? [{ e: con[0], texto: palabra(con[0], lista.length) }] : con.map((e) => ({ e, texto: `${formatoEntero(k[e])} ${palabra(e, k[e])}` }));
    return (
      <span className="rp-cifra">
        <b>{formatoEntero(lista.length + porDefinir)}</b>
        <small>
          {partes.map((x, i) => <React.Fragment key={x.e}>{i > 0 && <span className="rp-cifra-sep"> · </span>}<em style={{ color: colorTexto(x.e) }}>{x.texto}</em></React.Fragment>)}
          {porDefinir > 0 && <>{partes.length > 0 && <span className="rp-cifra-sep"> · </span>}<em style={{ color: COLOR_POR_DEFINIR }}>{formatoEntero(porDefinir)} por definir</em></>}
        </small>
      </span>
    );
  };
  const repartoDg = (lista: Obra[], programa?: string) => {
    const dgs = porDgCon(lista, faltan.filter((x) => x.programa === programa));
    if (dgs.length < 2) return null;
    return <small className="rp-reparto-dg">{dgs.map(({ dg, n }) => <em key={dg?.clave ?? '—'} style={{ '--c': dg?.color ?? '#9a8fa3' } as React.CSSProperties} title={dg?.nombre}>{dg?.corto ?? 'Sin dirección'} <b>{formatoEntero(n)}</b></em>)}</small>;
  };
  const nDePrograma = new Map(programasOrdenados.map((g) => [g.programa.id, g.obras.length]));
  const montoPrograma = (lista: Obra[], programa?: string) => {
    if (!o.conMontos) return null;
    // El total escrito a mano de un programa va donde sale el programa completo (no en sus partes, p. ej. dentro de una alcaldía).
    const s = programa && nDePrograma.get(programa) === lista.length ? montoDePrograma(o, programa, lista, lector.de) : { ...sumaMontos(lista, lector.de), escrito: false };
    return <small className="cr-monto-linea">{s.escrito || s.conMonto ? formatoMonto(s.total) : 'Sin monto registrado'}{!s.escrito && s.sinMonto > 0 && s.conMonto > 0 ? ` · ${formatoEntero(s.sinMonto)} sin monto` : ''}</small>;
  };

  const Cabecera: React.FC<{ etiqueta?: string }> = ({ etiqueta }) => (
    <header className="rp-cab">
      <img src={logoGobierno} alt="Gobierno de la Ciudad de México" />
      <div className="rp-cab-txt">
        <p className="rp-ante">Secretaría de Obras y Servicios</p>
        <p className="rp-cab-tit">{rotulo}</p>
      </div>
      <div className="rp-cab-fecha">
        <span className="rp-etiqueta">{etiqueta ?? etiquetaTipo}</span>
        <small>{fecha}</small>
      </div>
    </header>
  );

  /* ── Hojas ── */

  const portada = (
    <section data-editar="3" key="portada" className="rp-hoja cr-portada">
      <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="cr-portada-logo" />
      <div className="cr-portada-txt">
        <p className="rp-ante">Secretaría de Obras y Servicios</p>
        <p className="cr-portada-rotulo">{rotulo}</p>
        <h1 data-largo={titulo.length > 40 || undefined}>{titulo}</h1>
        {o.subtitulo.trim() && <p className="cr-portada-sub">{o.subtitulo.trim()}</p>}
        <p className="cr-portada-lugar">{lugar}</p>
        <p className="cr-portada-fecha">{fecha}</p>
      </div>
      <div className="cr-portada-cifras">
        <div><b>{formatoEntero(total)}</b><span>{total === 1 ? 'obra' : 'obras'}</span></div>
        <div><b>{formatoEntero(gruposContados.length)}</b><span>{gruposContados.length === 1 ? 'programa' : 'programas'}</span></div>
        <div><b>{formatoEntero(ctx.alcaldias.length)}</b><span>{ctx.alcaldias.length === 1 ? 'alcaldía' : 'alcaldías'}</span></div>
        {montos && <div><b>{montos.escrito || montos.conMonto ? formatoMonto(montos.total) : '—'}</b><span>{montoTocado ? 'monto de inversión' : 'monto registrado'}</span></div>}
      </div>
      <p className="cr-portada-estatus">{mostrados.filter((e) => c[e] > 0).map((e, i) => <React.Fragment key={e}>{i > 0 && ' · '}<em style={{ color: colorTexto(e) }}>{formatoEntero(c[e])} {(c[e] === 1 ? nombreEstatus(e) : ESTATUS.get(e)!.nombre).toLowerCase()}</em></React.Fragment>)}</p>
      <Ubicacion resaltar={new Set(ctx.alcaldias)} />
    </section>
  );

  const texto = (id: 'presentacion' | 'observaciones', h2: string, cuerpo: string, pie?: React.ReactNode) => (
    <section data-editar="3" key={id} className="rp-hoja rp-hoja-flujo cr-texto">
      <Cabecera />
      <div className="rp-bloque">
        <h2 className="rp-h2">{h2}</h2>
        {parrafos(cuerpo).map((p, i) => <p key={i} className="cr-parrafo">{p}</p>)}
        {pie}
      </div>
    </section>
  );

  const bloqueProgramas = (
    <>
      {gruposContados.length > 1 && (
        <div className="rp-bloque">
          <h2 className="rp-h2">Obras por eje y programa</h2>
          <div className="rp-ejes">
            {(o.ordenProgramas === 'indice'
              ? porEje(gruposContados).map((b) => ({ ...b, rotulo: b.eje ? b.eje.nombre : OTRAS.nombre }))
              : [{ eje: null, grupos: gruposContados, rotulo: o.ordenProgramas === 'obras' ? 'Programas, de más a menos obras' : 'Programas, de la A a la Z' }]
            ).map(({ eje, grupos: delEje, rotulo: r }) => (
              <section key={eje?.n ?? 'libre'} className="rp-eje-tarjeta" style={{ '--c': eje?.color ?? 'var(--ut-morado)' } as React.CSSProperties}>
                <header><i>{eje ? eje.n : '·'}</i><span>{r}</span></header>
                {delEje.map(({ programa, obras: lista }) => (
                  <div key={programa.id} className="rp-prog-fila"><span>{programa.nombre}{repartoDg(lista, programa.id)}{montoPrograma(lista, programa.id)}</span>{cifraResumen(lista, faltanDe(programa.id))}</div>
                ))}
              </section>
            ))}
            {adicSinDg.length > 0 && (
              <section className="rp-eje-tarjeta rp-eje-otras" style={{ '--c': OTRAS.color } as React.CSSProperties}>
                <header><i>+</i><span>{OTRAS.nombre}</span></header>
                {programasOrdenados.filter((g) => esOtraAccion({ programa: g.programa.id })).map(({ programa }) => ({ programa, lista: adicSinDg.filter((x) => x.programa === programa.id) })).filter((g) => g.lista.length).map(({ programa, lista }) => (
                  <div key={programa.id} className="rp-prog-fila"><span>{programa.nombre}</span>{cifraResumen(lista)}</div>
                ))}
              </section>
            )}
          </div>
        </div>
      )}
      {(nv.includes('dg') || adicConDg.length > 0) && (
        <div className="rp-bloque">
          <h2 className="rp-h2">Obras por Dirección General</h2>
          <div className="rp-alc-mosaicos cr-dg-mosaicos">
            {[...new Set([...dgsDe([...contadas, ...adicConDg]), ...faltan.map((x) => x.dg ?? null)])].map((d) => {
              const fd = faltan.filter((x) => (x.dg ?? null) === d).reduce((t, x) => t + x.faltan, 0);
              const g = dgDe(d);
              const propias = contadas.filter((x) => x.dg === d);
              const adic = adicConDg.filter((x) => x.dg === d);
              const porProg = [...new Set<string>(adic.map((x) => x.programa))].map((p) => `${PROGRAMA.get(p)?.nombre ?? p} ${formatoEntero(adic.filter((x) => x.programa === p).length)}`);
              return (
                <div key={d ?? 'sin'} className="rp-alc-mosaico" style={{ '--c': g?.color ?? '#9a8fa3' } as React.CSSProperties}>
                  <span><em className="rp-dg">{g?.corto ?? 'Sin DG'}</em>{g ? (g.nombre !== g.corto ? g.nombre : '') : 'Sin Dirección General registrada'}
                    {adic.length > 0 && <small className="cr-dg-adicionales">+ {formatoEntero(adic.length)} {adic.length === 1 ? 'obra adicional' : 'obras adicionales'}: {porProg.join(', ')}</small>}</span>
                  {(propias.length > 0 || fd > 0) && cifraResumen(propias, fd)}
                </div>
              );
            })}
          </div>
        </div>
      )}
      {nv.includes('anio') && (
        <div className="rp-bloque">
          <h2 className="rp-h2">Obras por año</h2>
          <div className="rp-alc-mosaicos cr-mosaicos-color">
            {gruposDe('anio', contadas, filtro, o).map((g) => (
              <div key={String(g.clave)} className="rp-alc-mosaico" style={{ '--c': o.color } as React.CSSProperties}><span>{g.clave == null ? 'Sin año registrado' : String(g.clave)}</span>{cifraResumen(g.obras)}</div>
            ))}
            {nFaltan > 0 && <div className="rp-alc-mosaico" style={{ '--c': COLOR_POR_DEFINIR } as React.CSSProperties}><span>Por definir · metas {[...new Set(faltan.map((x) => x.anio).filter(Boolean))].join(' y ')} sin ubicación</span>{cifraResumen([], nFaltan)}</div>}
          </div>
        </div>
      )}
      {ctx.alcaldias.length > 1 && (
        <div className="rp-bloque">
          <h2 className="rp-h2">Obras por alcaldía</h2>
          <div className="rp-alc-mosaicos">
            {ordenarAlcaldias(ctx.alcaldias, contadas, filtro.alcaldias, o.ordenAlcaldias).map((a) => (
              <div key={a} className="rp-alc-mosaico"><span>{a}</span>{cifraResumen(contadas.filter((x) => alcaldiaDeGrupo(x, filtro.alcaldias) === a))}</div>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const resumen = (conProgramas: boolean) => (
    <section data-editar="3" key="resumen" className="rp-hoja rp-hoja-flujo">
      <Cabecera />
      <div className="rp-ident">
        <div className="rp-ident-nombre">
          <p className="rp-ident-nivel">{a.ficha} · {lugar}</p>
          <h1 data-largo={titulo.length > 30 || undefined}>{titulo}</h1>
        </div>
        <div className="rp-ident-cifras">
          <div><b>{formatoEntero(total)}</b><span>{total === 1 ? 'obra' : 'obras'}</span></div>
          {gruposContados.length > 1 || ctx.alcaldias.length <= 1
            ? <div><b>{formatoEntero(gruposContados.length)}</b><span>{gruposContados.length === 1 ? 'programa' : 'programas'}</span></div>
            : <div><b>{formatoEntero(ctx.alcaldias.length)}</b><span>{ctx.alcaldias.length === 1 ? 'alcaldía' : 'alcaldías'}</span></div>}
        </div>
      </div>
      <p className="rp-contexto">{frase(tipo, obras, filtro, o.conMontos, nFaltan, undefined, false).replace(/^Vas a generar la /, 'Esta es la ')}.{textoPorDefinir(faltan, o.listado.porDefinir) && <> {textoPorDefinir(faltan, o.listado.porDefinir)}</>}</p>
      <div className="rp-bloque">
        <h2 className="rp-h2">Resumen</h2>
        <div className={`rp-estatus-kpis${unico ? ' rp-estatus-uno' : ''}`} style={{ gridTemplateColumns: unico ? undefined : `repeat(${mostrados.length + (nSinClasificar ? 1 : 0)}, 1fr)` }}>
          {mostrados.map((e) => (
            <div key={e} className="rp-kpi" data-cero={!c[e] || undefined} style={{ '--e': ESTATUS.get(e)!.color } as React.CSSProperties}>
              <span>{ESTATUS.get(e)!.nombre}</span>
              <b>{formatoEntero(c[e])}</b>
              <small>{unico ? 'Solo obras con este estatus' : `${total ? Math.round((c[e] / total) * 100) : 0}% de las obras`}{e === 'planeacion' && nFaltan > 0 && ' · sin frente definido'}</small>
            </div>
          ))}
          {nSinClasificar > 0 && <KpiSinClasificar n={nSinClasificar} total={total} />}
        </div>
        <div className="rp-totales">
          {montos && (
            <div className="cr-total-monto">
              <span>{montoTocado ? 'Monto de inversión' : 'Monto registrado'}</span>
              <b>{montos.escrito || montos.conMonto ? formatoMonto(montos.total) : '—'}</b>
              {/* Escrito a mano: solo la cifra. */}
              {!montos.escrito && <small>{montos.sinMonto ? `${formatoEntero(montos.sinMonto)} ${montos.sinMonto === 1 ? 'obra' : 'obras'} sin monto registrado` : 'Todas con monto registrado'}</small>}
            </div>
          )}
          <div className="rp-totales-dg"><span>Por Dirección General</span><ChipsDg obras={contadas} faltan={faltan} /></div>
        </div>
        <BloqueSinFrente obras={contadas} faltan={faltan} />
        {o.grafica !== 'no' && <GraficaResumen cual={o.grafica} obras={contadas} filtro={filtro} color={o.color} porDefinir={nFaltan} />}
        <NotaLibre texto={o.notaResumen} />
      </div>
      {conProgramas && bloqueProgramas}
    </section>
  );

  const programas = (
    <section data-editar="1" key="programas" className="rp-hoja rp-hoja-flujo">
      <Cabecera />
      {bloqueProgramas}
    </section>
  );

  /* Listado: grupos según los niveles elegidos (programa, alcaldía, Dirección General, año, estatus; uno o varios, anidados). */
  const cols = columnasEfectivas(o, ctx);
  const saltar = hojaPorGrupoEfectiva(o.listado, nv);
  const ordenar = (lista: Obra[]) => ordenarObras(lista, o.listado.orden, o.conMontos, nombre, lector.de);
  // Número de cada obra: el mismo que lleva en el mapa si se prende «Números en el mapa».
  const numeros = numerosListado(obras, filtro, o);
  // Número dentro del grupo (23 nov 2026): a un lado del «#»; cada tabla es un grupo del último nivel y empieza en 1.
  const conGrupo = cols.includes('numeroGrupo');
  const todasCols = cols.filter((k) => k !== 'numero' && k !== 'numeroGrupo');
  const delProyecto = todasCols.filter((k) => COLUMNAS_PROYECTO.includes(k));
  /** Las de una tabla sin proyectos. */
  const otrasCols = todasCols.filter((k) => !delProyecto.includes(k));
  const cabNumeros = (filas?: number) => <>{cols.includes('numero') && <th className="cr-th-numero" rowSpan={filas}>{ENCABEZADO_CONS}</th>}{conGrupo && <th className="cr-th-numgrupo" rowSpan={filas}>{ENCABEZADO_GRUPO}</th>}</>;
  // Estatus y avance de la obra; con proyectos de SIPRO (30 nov 2026), antes van los del proyecto: «Proyecto» y «Obra».
  const deObra: Columna[] = otrasCols.filter((k) => k === 'estatus' || k === 'avance');
  const verFase = o.listado.columnas.fase, verAvance = o.listado.columnas.avanceProyecto;
  const tabla = (lista: Obra[]) => {
    const conProyecto = delProyecto.length > 0 && lista.some((x) => x.sipro);
    const conAlcaldia = alcaldiaEnTodas(o, ctx) || lista.some(cruzaAlcaldias);
    const colsTabla = (conProyecto ? todasCols : otrasCols).filter((k) => k !== 'alcaldia' || conAlcaldia);
    const dos = conProyecto ? 2 : undefined;
    const ancho = 1 + colsTabla.length + (cols.includes('numero') ? 1 : 0) + (conGrupo ? 1 : 0);
    return (
    <table className={`rp-tabla rp-tabla-obras cr-tabla${conProyecto ? ' cr-tabla-proyecto' : ''}`}>
      {conProyecto && (
        <colgroup>
          {cols.includes('numero') && <col style={{ width: '0.4in' }} />}{conGrupo && <col style={{ width: '0.28in' }} />}<col />
          {colsTabla.map((k) => <col key={k} style={{ width: ANCHO_PROYECTO[k] }} />)}
        </colgroup>
      )}
      <thead>
        <tr>{cabNumeros(dos)}<th className="cr-th-obra" rowSpan={dos}>Obra / sitio</th>{colsTabla.map((x) => (conProyecto && delProyecto.includes(x)
          ? x === delProyecto[0] && <th key={x} className="cr-th-bloque cr-th-proyecto" colSpan={delProyecto.length}>Proyecto</th>
          : conProyecto && deObra.includes(x) ? x === deObra[0] && <th key={x} className="cr-th-bloque" colSpan={deObra.length}>Obra</th>
          : <th key={x} rowSpan={dos} className={`cr-th-${x}${x === 'monto' ? ' rp-num' : ''}`}>{ENCABEZADO[x]}</th>))}</tr>
        {conProyecto && <tr>{[...delProyecto, ...deObra].map((x) => <th key={x} className={`cr-th-${x}`}>{ENCABEZADO[x]}</th>)}</tr>}
      </thead>
      <tbody>
        {ordenar(lista).map((x, i) => {
          const e = x.etapa ? ESTATUS.get(x.etapa) : null;
          const dato = o.listado.complemento ? complemento(x, parte?.(x), true) : null;
          const m = lector.de(x);
          const n = numeros[x.id];
          const nota = comentarioDe(o, x.id);
          return (
            <React.Fragment key={x.id}>
            <tr data-comentada={nota ? true : undefined}>
              {cols.includes('numero') && <td className="rp-n">{n}</td>}
              {conGrupo && <td className="rp-n cr-col-numgrupo">{i + 1}</td>}
              <td className="cr-col-obra"><b>{nombre(x)}</b>{dato && <small className="rp-complemento">{dato}</small>}{!x.coordenadas && <small className="rp-sin-frente">sin frente definido</small>}</td>
              {colsTabla.map((k) => {
                switch (k) {
                  case 'programa': return <td key={k} className="cr-col-programa" title={nombrePrograma(x.programa)}>{PROGRAMA.get(x.programa)?.corto ?? nombrePrograma(x.programa)}</td>;
                  case 'calle': return <td key={k} className="cr-col-calle">{calle(x) ?? 'Sin dato'}</td>;
                  case 'colonia': return <td key={k} className="rp-colonia">{colonia(x) ?? 'Sin colonia'}</td>;
                  case 'alcaldia': return <td key={k} className="cr-col-alcaldia">{alcaldia(x)}</td>;
                  case 'dg': return <td key={k}>{x.dg ? <em className="rp-dg" style={{ '--c': dgDe(x.dg)!.color } as React.CSSProperties}>{dgDe(x.dg)!.corto}</em> : '—'}</td>;
                  case 'anio': return <td key={k} className="rp-num">{x.anio ?? '—'}</td>;
                  case 'fase': return <td key={k} className="cr-col-fase"><FaseProyecto o={x} /></td>;
                  case 'avanceProyecto': return <td key={k} className="rp-avance cr-col-proyecto"><AvanceProyecto o={x} /></td>;
                  case 'estatus': return <td key={k} className="cr-col-estatus"><EstatusObra o={x} /></td>;
                  case 'avance': return <td key={k} className="rp-avance"><AvanceObra o={x} /></td>;
                  case 'monto': return <td key={k} className="rp-num cr-col-monto">{m != null ? `$${formatoEntero(m)}${lector.recortada(x) ? '*' : ''}` : <small>Sin monto</small>}{x.pueblo && m != null && <small className="cr-nota-celda">del pueblo completo</small>}{lector.recortada(x) && <small className="cr-nota-celda">de ${formatoEntero(montoDe(x)!)}</small>}</td>;
                  case 'clave': return <td key={k} className="cr-col-clave">{x.clave ?? '—'}</td>;
                  default: return null;
                }
              })}
            </tr>
            {nota && <tr className="cr-fila-comentario"><td colSpan={ancho}><b>Comentario:</b> {nota}</td></tr>}
            </React.Fragment>
          );
        })}
      </tbody>
    </table>
    );
  };
  const notaPuesta = new Set<string>();
  const encabezadoPrograma = (id: string, lista: Obra[], chico = false) => {
    const t = o.listado.complemento ? totalesPrograma(id, lista, parte, true, rotuloDentro) : null;
    // Por definir: solo cuando el programa es el primer nivel del listado (no tienen alcaldía ni estatus); se suman a la cifra.
    const extra = !chico ? faltanDe(id) : 0;
    return (
      <div className={`rp-programa-cab${chico ? ' cr-programa-cab-chico' : ''}`}>
        <Swatch programa={id} />
        <div>
          <p className="rp-ante">Programa</p>
          <h3>{nombrePrograma(id)} <span className="cr-cuenta">{formatoEntero(lista.length + extra)}</span>{extra > 0 && <small className="cr-cuenta-pordefinir"> {formatoEntero(lista.length)} en el listado · {formatoEntero(extra)} por definir</small>}</h3>
          {/* Solo las cifras: sin notas de «N obras sin … registrado» (pedido del 9 nov 2026). */}
          {t && t.partes.length > 0 && (
            <p className="rp-prog-totales">{t.partes.map((p, i) => <React.Fragment key={p}>{i > 0 && <span className="rp-cifra-sep"> · </span>}<b>{p}</b></React.Fragment>)}</p>
          )}
          {montoPrograma(lista, id)}
          {/* Nota libre del programa: solo la primera vez que aparece (al agrupar por alcaldía y programa se repite el programa). */}
          {!notaPuesta.has(id) && (notaPuesta.add(id), <><NotaLibre texto={o.notasPrograma[id]} /><ComentariosPrograma lista={comentariosDe(o, id)} /></>)}
        </div>
      </div>
    );
  };
  // `ruta`: los grupos de afuera («DGCOP › Año 2025»), en los niveles de adentro; arriba va vacía.
  const encabezadoTexto = (titulo: string, lista: Obra[], ruta: string[] = []) => (
    <div className="cr-grupo-cab" data-nivel={ruta.length || undefined}>{ruta.length > 0 && <p className="rp-ante">{ruta.join(' › ')}</p>}<h3>{titulo}</h3><span className="cr-cuenta">{formatoEntero(lista.length)}</span>{montoPrograma(lista)}</div>
  );
  const encabezadoDg = (d: string | null, lista: Obra[], ruta: string[] = []) => {
    const g = dgDe(d);
    return (
      <div className="cr-grupo-cab cr-grupo-dg" data-nivel={ruta.length || undefined} style={{ '--c': g?.color ?? '#9a8fa3' } as React.CSSProperties}>
        <p className="rp-ante">{[...ruta, 'Dirección General'].join(' › ')}</p>
        <h3>{g ? <><em className="rp-dg">{g.corto}</em>{g.nombre !== g.corto && ` ${g.nombre}`}</> : 'Sin Dirección General registrada'}</h3>
        <span className="cr-cuenta">{formatoEntero(lista.length)}</span>{montoPrograma(lista)}
      </div>
    );
  };
  const cabeceraGrupo = (nivel: Nivel, clave: ClaveGrupo, lista: Obra[], ruta: string[]) => {
    switch (nivel) {
      case 'programa': return encabezadoPrograma(String(clave), lista, ruta.length > 0);
      case 'dg': return encabezadoDg(clave as string | null, lista, ruta);
      case 'estatus': return encabezadoTexto(clave ? ESTATUS.get(clave as Etapa)!.nombre : 'Sin estatus registrado', lista, ruta);
      default: return encabezadoTexto(nombreGrupo(nivel, clave), lista, ruta);
    }
  };
  /** Grupos de un nivel y, dentro de cada uno, los del siguiente; en el último nivel, la tabla. Solo los grupos de
   *  afuera saltan de hoja; la marca de eje sale cuando el programa es el primer nivel y va en el orden del índice. */
  const grupos = (lista: Obra[], niveles: readonly Nivel[], ruta: string[]): React.ReactNode[] => {
    const [nivel, ...resto] = niveles;
    const arriba = ruta.length === 0;
    let ejeAnterior: number | null | undefined;
    return gruposDe(nivel, lista, filtro, o).map((g, i) => {
      const ultimo = resto.length === 0;
      let marcaEje: React.ReactNode = null;
      if (nivel === 'programa' && arriba) {
        const eje = lugarDe(String(g.clave)).eje;
        if (o.ordenProgramas === 'indice' && ctx.programas.length > 1 && eje?.n !== ejeAnterior) marcaEje = <p className="rp-ante rp-anexo-eje">{eje ? `Eje ${eje.n} · ${eje.nombre}` : OTRAS.nombre}</p>;
        ejeAnterior = eje?.n ?? null;
      }
      const salto = (arriba && saltar && i > 0 && (!ultimo || g.obras.length >= GRUPO_MIN_HOJA)) || undefined;
      return (
        <div key={String(g.clave)} className={ultimo ? 'rp-listado' : 'cr-alcaldia-bloque'} data-salto={salto}>
          {marcaEje}
          {cabeceraGrupo(nivel, g.clave, g.obras, ruta)}
          {ultimo ? tabla(g.obras) : grupos(g.obras, resto, [...ruta, nombreGrupo(nivel, g.clave, true)])}
        </div>
      );
    });
  };
  const bloquesListado = nv.length ? grupos(obras, nv, []) : [<div key="todas" className="rp-listado">{tabla(obras)}</div>];
  // Metas «por definir» al final del listado (opción del paso 3, 13 nov 2026): una fila por cada una, sin nombre ni
  // ubicación (no existen todavía en las bases); la numeración sigue a la del listado.
  const listadoPorDefinir = faltan.length > 0 && (() => {
    const colsDef = otrasCols.filter((k) => k !== 'alcaldia' || alcaldiaEnTodas(o, ctx));
    let n = Math.max(0, ...Object.values(numeros));
    return (
      <div className="rp-listado cr-pordefinir-listado">
        <p className="rp-ante rp-anexo-eje">Por definir · cuentan para la meta de su programa; aún sin nombre ni ubicación</p>
        {faltan.map((x) => (
          <React.Fragment key={x.programa}>
            <div className="cr-grupo-cab"><h3>{nombrePrograma(x.programa)} · por definir</h3><span className="cr-cuenta">{formatoEntero(x.faltan)}</span>{x.meta != null && <small className="cr-cuenta-pordefinir">meta {formatoEntero(x.meta)}</small>}</div>
            <table className="rp-tabla rp-tabla-obras cr-tabla">
              <thead><tr>{cabNumeros()}<th className="cr-th-obra">Obra / sitio</th>{colsDef.map((k) => <th key={k} className={`cr-th-${k}${k === 'monto' ? ' rp-num' : ''}`}>{ENCABEZADO[k]}</th>)}</tr></thead>
              <tbody>
                {Array.from({ length: x.faltan }, (_, i) => {
                  n++;
                  return (
                    <tr key={i} className="cr-fila-pordefinir">
                      {cols.includes('numero') && <td className="rp-n">{n}</td>}
                      {conGrupo && <td className="rp-n cr-col-numgrupo">{i + 1}</td>}
                      <td className="cr-col-obra"><b>Por definir</b><small className="rp-sin-frente">sin referencia geográfica</small></td>
                      {colsDef.map((k) => (
                        k === 'dg' ? <td key={k}>{x.dg ? <em className="rp-dg" style={{ '--c': dgDe(x.dg)!.color } as React.CSSProperties}>{dgDe(x.dg)!.corto}</em> : '—'}</td> : k === 'programa' ? <td key={k} className="cr-col-programa">{PROGRAMA.get(x.programa)?.corto ?? nombrePrograma(x.programa)}</td>
                          : k === 'anio' ? <td key={k} className="rp-num">{x.anio ?? '—'}</td>
                            : k === 'estatus' ? <td key={k}>Por definir</td>
                              : <td key={k} className={k === 'monto' ? 'rp-num cr-col-monto' : undefined}>—</td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </React.Fragment>
        ))}
      </div>
    );
  })();
  const listado = (
    <section data-editar="2" key="listado" className="rp-hoja rp-hoja-flujo rp-hoja-listado">
      <div className="rp-bloque rp-bloque-primero">
        <h2 className="rp-h2">Listado de obras</h2>
        {bloquesListado}
        {/* Comentarios de programas que no llevan encabezado propio en este listado. */}
        {ctx.programas.filter((p) => !notaPuesta.has(p) && comentariosDe(o, p).length).map((p) => <div key={p} className="cr-comentarios-sueltos"><h4>{nombrePrograma(p)}</h4><ComentariosPrograma lista={comentariosDe(o, p)} /></div>)}
        {o.listado.porDefinir && listadoPorDefinir}
        {/* Significado del asterisco: solo si alguna cifra del listado se recortó por alcaldía. */}
        {((o.listado.complemento && parte && obras.some((x) => (complemento(x, parte(x), true) ?? '').includes('*'))) || (o.conMontos && cols.includes('monto') && obras.some(lector.recortada))) && <p className="rp-nota-asterisco">{NOTA_APROXIMADO}</p>}
      </div>
    </section>
  );

  /* Hoja del mapa (19 nov 2026): cada elemento se puede mover o quitar (paso 2 › Hoja del mapa). */
  const elemento = (id: ElementoMapa, hijos: React.ReactNode, className?: string) => {
    const e = ELEMENTOS_MAPA.find((x) => x.id === id)!;
    if (e.quitable && o.hojaMapa.ocultos.includes(id)) return null;
    return <Movible id={id} nombre={e.nombre} pos={o.hojaMapa.mover[id]} acomodar={acomodar} quitable={e.quitable} className={className}>{hijos}</Movible>;
  };
  const hojasMapa = mapas.map((m) => {
    const grupos = ordenarProgramas([...new Set<string>(m.obras.map((x) => x.programa))], m.obras, o.ordenProgramas).map((id) => ({ id, n: m.obras.filter((x) => x.programa === id).length }));
    const k = conteo(m.obras);
    // Metas «por definir» (sin alcaldía): se suman en la leyenda del mapa general, como en la ficha rápida (13 nov 2026).
    const fm = m.alcaldia ? 0 : nFaltan;
    const fmDe = (id: string) => (m.alcaldia ? 0 : faltanDe(id));
    return (
      <section data-editar="1" key={`mapa-${m.clave}`} className="rp-hoja rp-hoja-h" data-leyenda={o.hojaMapa.leyenda === 'encima' ? 'encima' : undefined} data-movidos={Object.keys(o.hojaMapa.mover).length ? '' : undefined}>
        <div className="rp-mapa">
          {m.imagen ? <img src={m.imagen} alt={`Mapa: ${m.titulo}`} /> : <p className="rp-sin-mapa">{m.imagen === undefined ? 'Preparando el mapa…' : 'No fue posible dibujar el mapa en este navegador.'}</p>}
          {m.imagen && m.atribucion && elemento('creditos', m.atribucion, 'cr-atribucion')}
        </div>
        <aside className="rp-leyenda">
          {elemento('logo', <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="rp-leyenda-logo" />)}
          {elemento('titulo', <><p className="rp-ante">{m.alcaldia ? 'Alcaldía' : rotulo}</p><h2 data-largo={m.titulo.length > 26 || undefined}>{m.titulo}</h2></>)}
          {elemento('total', <p className="rp-leyenda-total"><b>{formatoEntero(m.obras.filter((x) => !esOtraAccion(x)).length + fm)}</b> obras</p>)}
          {elemento('simbologia', o.colorMapa === 'estatus' ? (
            <><h3>Estatus</h3><ul>{ORDEN_ESTATUS.filter((e) => k[e] > 0).map((e) => <li key={e}><i className="rp-punto" style={{ background: ESTATUS.get(e)!.color }} /><span>{nombreEstatus(e)} <b>({formatoEntero(k[e])})</b></span></li>)}{fm > 0 && <li><i className="rp-punto" style={{ background: COLOR_POR_DEFINIR }} /><span>Por definir, sin ubicación <b>({formatoEntero(fm)})</b></span></li>}</ul></>
          ) : o.ordenProgramas === 'indice' ? (
            porEje(grupos.map((g) => ({ programa: { id: g.id }, n: g.n }))).map(({ eje, grupos: delEje }) => (
              <React.Fragment key={eje?.n ?? 0}>
                <h3 className="rp-leyenda-eje" style={{ '--c': eje?.color ?? OTRAS.color } as React.CSSProperties}>{eje ? `Eje ${eje.n} · ${eje.corto}` : OTRAS.nombre}</h3>
                <ul>{delEje.map((g) => <li key={g.programa.id}><Swatch programa={g.programa.id} /><span>{nombrePrograma(g.programa.id)} <b>({formatoEntero(g.n + fmDe(g.programa.id))})</b></span></li>)}</ul>
              </React.Fragment>
            ))
          ) : (
            <><h3>Programas</h3><ul>{grupos.map((g) => <li key={g.id}><Swatch programa={g.id} /><span>{nombrePrograma(g.id)} <b>({formatoEntero(g.n + fmDe(g.id))})</b></span></li>)}</ul></>
          ))}
          {elemento('ubicacion', <><h3>Ubicación en la Ciudad</h3><Ubicacion resaltar={new Set(m.alcaldia ? [m.alcaldia] : ctx.alcaldias)} /></>)}
        </aside>
      </section>
    );
  });

  const anexos = programasOrdenados.map(({ programa, obras: lista }) => ({ programa, info: infoSumada(lista).filter((x) => o.conMontos || !/PESOS/i.test(x.unidad)), alcances: alcancesPorAccion(lista) }));
  const alcances = (
    <section data-editar="1" key="alcances" className="rp-hoja rp-hoja-flujo rp-anexo">
      <Cabecera />
      <div className="rp-bloque">
        <h2 className="rp-h2 rp-anexo-tit">Alcances e información general</h2>
        {anexos.every((x) => !x.info.length && !x.alcances.length) && <p className="cr-parrafo">Las obras del reporte no tienen alcances ni información general registrados.</p>}
        {anexos.map(({ programa, info, alcances: al }) => (
          <div key={programa.id} className="rp-anexo-prog">
            <div className="rp-programa-cab rp-programa-cab-min"><Swatch programa={programa.id} /><div><p className="rp-ante">Programa</p><h3>{programa.nombre}</h3></div></div>
            {!info.length && !al.length && <p className="cr-parrafo cr-tenue">Sin alcances ni información general registrados.</p>}
            {info.length > 0 && (
              <div className="rp-info">
                <h4>Información general <small>(suma de lo registrado; cada obra una vez)</small></h4>
                <table className="rp-tabla"><tbody>{info.map((x) => <tr key={x.indicador + x.unidad}><td>{x.indicador}</td><td className="rp-num"><b>{formatoInfo(x.total, x.unidad)}</b></td><td className="rp-num rp-tenue">{formatoEntero(x.obras)} {x.obras === 1 ? 'obra' : 'obras'}</td></tr>)}</tbody></table>
              </div>
            )}
            {al.length > 0 && (
              <div className="rp-alcances">
                <h4>Alcances</h4>
                {al.map(([accion, lista]) => (
                  <div key={accion} className="rp-accion">
                    <p className="rp-accion-tit">{accion}</p>
                    <ul>{lista.map((a) => <li key={a.concepto + a.unidad}>{oracion(a.concepto)} · <b>{cifra(a.total)}</b> {a.unidad.toLowerCase()}</li>)}</ul>
                  </div>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );

  /* Indicadores y alcances por obra (19 nov 2026), como la ficha ejecutiva del SIG SOBSE: una tarjeta por obra con algo
     registrado, en el orden y con el número del listado. Las obras sin indicadores ni alcances no llevan tarjeta. */
  const conDetalle = hojas.includes('porobra') ? ordenListado(obras, filtro, o).filter(tieneDetalle) : [];
  const tarjeta = (x: Obra) => {
    const e = x.etapa ? ESTATUS.get(x.etapa) : null;
    const ind = indicadoresDeObra(x, lector);
    const al = alcancesPorAccion([x]);
    const col = colonia(x);
    return (
      <article key={x.id} className="cr-tarjeta-obra">
        <div className="cr-tarjeta-cuerpo">
          <div className="cr-tarjeta-id">
            <p className="rp-ante">Obra / frente{numeros[x.id] ? ` · #${numeros[x.id]}` : ''}</p>
            <h3>{nombre(x)}</h3>
            <dl>
              <div><dt>Programa</dt><dd>{nombrePrograma(x.programa)}</dd></div>
              <div><dt>DG</dt><dd>{x.dg ? <em className="rp-dg" style={{ '--c': dgDe(x.dg)!.color } as React.CSSProperties}>{dgDe(x.dg)!.corto}</em> : 'Sin dato'}</dd></div>
              <div><dt>Año</dt><dd>{x.anio ?? 'Sin dato'}</dd></div>
              <div><dt>{cruzaAlcaldias(x) && !ed(x).alcaldia?.trim() ? 'Alcaldías' : 'Alcaldía'}</dt><dd>{alcaldia(x)}</dd></div>
              {col && <div><dt>Colonia</dt><dd>{col}</dd></div>}
              <div><dt>Estatus</dt><dd><EstatusObra o={x} capturado={false} />{x.avance != null && <b className="cr-tarjeta-avance"> {textoAvance(x.avance)}</b>}</dd></div>
              {x.sipro && (verFase || verAvance) && <div><dt>Proyecto</dt><dd>{verFase && x.sipro.fase}{verFase && verAvance && x.sipro.avance != null && ' · '}{verAvance && x.sipro.avance != null && <b>{textoAvance(x.sipro.avance)}</b>}</dd></div>}
            </dl>
            {comentarioDe(o, x.id) && <small className="cr-tarjeta-nota"><b>Comentario:</b> {comentarioDe(o, x.id)}</small>}
            {x.pueblo && <small className="cr-tarjeta-nota">Indicadores y alcances del pueblo {x.pueblo.nombre} completo.</small>}
          </div>
          {ind.length > 0 && (
            <div className="cr-tarjeta-ind">
              <p className="rp-ante">Indicadores</p>
              {ind.map((i) => esMontoInversion(i)
                ? <div key={i.indicador + i.unidad} className="cr-ind cr-ind-monto"><span>{/INVERSI/i.test(i.indicador) ? 'Monto de inversión' : oracion(i.indicador)}</span><b>{valorIndicador(i)}</b></div>
                : <div key={i.indicador + i.unidad} className="cr-ind"><span>{oracion(i.indicador)}</span><b>{valorIndicador(i)}</b></div>)}
            </div>
          )}
        </div>
        {al.length > 0 && (
          <div className="cr-tarjeta-alc">
            <p className="cr-tarjeta-alc-tit">Alcances ejecutados</p>
            <div className="cr-tarjeta-acciones">
              {al.map(([accion, lista]) => (
                <div key={accion} className="rp-accion">
                  <p className="rp-accion-tit">{accion}</p>
                  <ul>{lista.map((a) => <li key={a.concepto + a.unidad}>{oracion(a.concepto)} · <b>{cifra(a.total)}</b> {a.unidad.toLowerCase()}</li>)}</ul>
                </div>
              ))}
            </div>
          </div>
        )}
      </article>
    );
  };
  const porObra = (
    <section data-editar="2" key="porobra" className="rp-hoja rp-hoja-flujo cr-porobra">
      <Cabecera />
      <div className="rp-bloque">
        <h2 className="rp-h2">Indicadores y alcances por obra</h2>
        {conDetalle.map(tarjeta)}
      </div>
    </section>
  );

  // «Obras por eje y programa» va en la misma hoja que el resumen si le sigue (como en la ficha rápida).
  const salida: React.ReactNode[] = [];
  // Hojas del reporte con las hojas extra del usuario intercaladas (cada una después de la hoja que eligió).
  // Resumen y «obras por programa» seguidos salen en una sola hoja: lo que va «después del resumen» va después de las dos.
  const juntas = hojas[hojas.indexOf('resumen') + 1] === 'programas';
  const extras = juntas ? o.extras.map((e) => (e.despues === 'resumen' ? { ...e, despues: 'programas' as const } : e)) : o.extras;
  const piezas = colocarExtras(hojas, ordenarHojas(o.ordenHojas, hojasDe(tipo)), extras);
  const esHoja = (i: number, h: HojaId) => { const p = piezas[i]; return !!p && 'hoja' in p && p.hoja === h; };
  piezas.forEach((p, i) => {
    if ('extra' in p) { salida.push(<HojaExtraVista key={p.extra.id} hoja={p.extra} cabecera={<Cabecera />} />); return; }
    const h = p.hoja;
    if (h === 'programas' && esHoja(i - 1, 'resumen')) return;
    switch (h) {
      case 'portada': salida.push(portada); break;
      case 'presentacion': salida.push(texto('presentacion', 'Presentación', o.presentacion)); break;
      case 'resumen': salida.push(resumen(esHoja(i + 1, 'programas'))); break;
      case 'programas': salida.push(programas); break;
      case 'listado': salida.push(listado); break;
      case 'mapa': salida.push(...hojasMapa); break;
      case 'alcances': salida.push(alcances); break;
      case 'porobra': salida.push(porObra); break;
      case 'observaciones': salida.push(texto('observaciones', 'Observaciones', o.observaciones, o.elaboro.trim() ? (
        <div className="cr-elaboro"><span>Elaboró</span><b>{o.elaboro.trim()}</b>{o.cargo.trim() && <small>{o.cargo.trim()}</small>}</div>
      ) : null)); break;
    }
  });
  return (
    <>
      <style>{`@page { @bottom-left { content: "${rotulo.replace(/["\\]/g, '')} · ${titulo.replace(/["\\]/g, '').slice(0, 90)}"; } }`}</style>
      {salida}
    </>
  );
};
