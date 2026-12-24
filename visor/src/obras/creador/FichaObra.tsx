import React from 'react';
import logoGobierno from '../../assets/logo-gobierno-cdmx.png';
import { OTRAS, PROGRAMA, dgDe, esOtraAccion, formatoEntero, lugarDe, porEje, textoAvance, textoEstatus, textoCapturado, etiquetaCapturado, type Obra } from '../modelo';
import { AvanceObra, FaseProyecto } from './Sipro';
import { ESTATUS, EstatusObra, ORDEN_ESTATUS, Swatch, Ubicacion, cifra, complemento, nombreEstatus, oracion } from '../Reporte';
import { autos, cercanas, colocarExtras, conCaja, fechaHoy, ordenarHojas, ordenarProgramas, ORDEN_HOJAS_OBRA, parrafos, textoRadio, ELEMENTOS_MAPA, type ElementoMapa, type FiltroReporte, type HojaId, type OpcionesReporte, comentarioDe } from './opciones';
import { Movible, type Acomodar } from './Movible';
import type { MapaHoja } from './FichaCompleta';
import { HojaExtraVista } from './HojasExtra';

// Ficha de obra del «Crear reporte» (9 nov 2026): una obra con sus datos y avance, su información general y
// alcances, el mapa de su entorno y las obras cercanas (dentro del radio elegido). Solo lo registrado en las
// bases: lo que falta se dice («Sin dato»). Sin fotos (decisión del 9 nov).

/** Hojas que salen en la ficha de obra (según las opciones y lo que hay). */
export function hojasActivasObra(o: OpcionesReporte, obra: Obra | undefined, hayMapa: boolean): HojaId[] {
  const hay: Partial<Record<HojaId, boolean>> = {
    portada: true, presentacion: !!o.presentacion.trim(), datos: !!obra, info: !!obra, mapa: hayMapa, cercanas: !!obra && o.radio > 0,
    observaciones: !!(o.observaciones.trim() || o.elaboro.trim())
  };
  return ordenarHojas(o.ordenHojas, ORDEN_HOJAS_OBRA).filter((h) => o.hojas[h] && hay[h]);
}

const Campo: React.FC<{ et: string; children: React.ReactNode; ancho?: boolean }> = ({ et, children, ancho }) => (
  <div className="co-campo" data-ancho={ancho || undefined}><span>{et}</span><b>{children}</b></div>
);

export const FichaObra: React.FC<{ obra: Obra; todas: Obra[]; filtro: FiltroReporte; o: OpcionesReporte; mapa: MapaHoja | null; acomodar?: Acomodar }> = ({ obra, todas, filtro, o, mapa, acomodar }) => {
  const a = autos('obra', [obra], filtro);
  const ed = o.ediciones[obra.id] ?? {};
  const titulo = o.titulo.trim() || ed.nombre?.trim() || conCaja(obra.titulo, obra.nombre, o.caja);
  const lugar = o.lugar.trim() || [ed.colonia?.trim() || obra.colonia, ed.alcaldia?.trim() || obra.alcaldias.join(' y ')].filter(Boolean).join(' · ') || a.lugar;
  const fecha = o.fecha.trim() || fechaHoy();
  const rotulo = o.rotulo.trim() || a.ficha;
  const programa = PROGRAMA.get(obra.programa);
  const { eje, apartado } = lugarDe(obra.programa);
  const e = obra.etapa ? ESTATUS.get(obra.etapa) : null;
  const dg = dgDe(obra.dg);
  const cerca = cercanas(obra, todas, o.radio, o.mismoPrograma);
  const hojas = hojasActivasObra(o, obra, !!mapa);
  const nombre = (x: Obra) => (o.ediciones[x.id]?.nombre?.trim()) || conCaja(x.titulo, x.nombre, o.caja);
  const info = obra.info.filter((i) => o.conMontos || !/PESOS|MONTO/i.test(`${i.unidad ?? ''} ${i.indicador}`));

  const Cabecera = () => (
    <header className="rp-cab">
      <img src={logoGobierno} alt="Gobierno de la Ciudad de México" />
      <div className="rp-cab-txt"><p className="rp-ante">Secretaría de Obras y Servicios</p><p className="rp-cab-tit">{rotulo}</p></div>
      <div className="rp-cab-fecha"><span className="rp-etiqueta">{programa?.corto ?? 'Obra'}</span><small>{fecha}</small></div>
    </header>
  );
  const avance = obra.avance;
  const Avance = () => (
    <div className="co-avance" style={{ '--e': e?.color ?? 'var(--ut-morado)' } as React.CSSProperties}>
      <div>
        <span>Avance físico</span>
        <b>{avance != null ? textoAvance(avance) : 'Sin dato'}</b>
        {avance != null && <i className="co-barra"><i style={{ width: `${Math.min(100, Math.max(0, avance))}%` }} /></i>}
      </div>
      <div><span>Estatus</span><b className="co-estatus">{textoEstatus(obra)}</b></div>
      {obra.sipro && (o.listado.columnas.fase || o.listado.columnas.avanceProyecto) && <div><span>Proyecto</span><b className="co-proyecto">{o.listado.columnas.fase && <FaseProyecto o={obra} />} {o.listado.columnas.avanceProyecto && (obra.sipro.avance != null ? textoAvance(obra.sipro.avance) : 'Sin dato')}</b></div>}
      <div><span>Año</span><b>{obra.anio ?? 'Sin dato'}</b></div>
    </div>
  );
  const notasAvance = [
    obra.avanceDe ? `Fuente del avance: ${obra.avanceDe}.` : null,
    obra.seguimientoActivo ? 'Sigue con seguimiento físico en SICOPS aunque lo capturado diga otra cosa.' : null,
    obra.avancePorEstatus ? `Por estar ${obra.etapa === 'inaugurada' ? 'inaugurada' : 'terminada'} se muestra 100 %; la base registra ${obra.avanceBase != null ? `${cifra(obra.avanceBase)} %` : 'sin dato'}.` : null,
    ...obra.tambien.map((t) => `${t.fuente === 'ps_sicops_final' ? 'SICOPS' : t.fuente === 'sig_sobse' ? 'SIG SOBSE' : t.fuente} registra ${t.avance != null ? `${cifra(t.avance)} %` : 'sin dato de avance'}.`),
    obra.pueblo ? `Unidad Territorial del pueblo ${obra.pueblo.nombre} (Yólotl Anáhuac): avance, alcances e información son del polígono completo (${obra.pueblo.uts} UT, ${cifra(obra.pueblo.hectareas)} ha).` : null
  ].filter(Boolean);

  const portada = (
    <section data-editar="3" key="portada" className="rp-hoja cr-portada">
      <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="cr-portada-logo" />
      <div className="cr-portada-txt">
        <p className="rp-ante">Secretaría de Obras y Servicios</p>
        <p className="cr-portada-rotulo">{rotulo}</p>
        <h1 data-largo={titulo.length > 40 || undefined}>{titulo}</h1>
        {o.subtitulo.trim() && <p className="cr-portada-sub">{o.subtitulo.trim()}</p>}
        <p className="cr-portada-sub">{programa?.nombre ?? obra.programa}</p>
        <p className="cr-portada-lugar">{lugar}</p>
        <p className="cr-portada-fecha">{fecha}</p>
      </div>
      <Avance />
      <Ubicacion resaltar={new Set(obra.alcaldias)} />
    </section>
  );
  const texto = (id: 'presentacion' | 'observaciones', h2: string, cuerpo: string, pie?: React.ReactNode) => (
    <section data-editar="3" key={id} className="rp-hoja rp-hoja-flujo cr-texto">
      <Cabecera />
      <div className="rp-bloque"><h2 className="rp-h2">{h2}</h2>{parrafos(cuerpo).map((p, i) => <p key={i} className="cr-parrafo">{p}</p>)}{pie}</div>
    </section>
  );
  // Hojas con las extra del usuario intercaladas; información y alcances se juntan con los datos si van seguidas.
  const piezas = colocarExtras(hojas, ordenarHojas(o.ordenHojas, ORDEN_HOJAS_OBRA), o.extras);
  const iDatos = piezas.findIndex((p) => 'hoja' in p && p.hoja === 'datos');
  const infoJunto = iDatos >= 0 && (() => { const p = piezas[iDatos + 1]; return !!p && 'hoja' in p && p.hoja === 'info'; })();
  const cuerpoInfo = (
    <>
      <div className="rp-bloque">
        <h2 className="rp-h2">Información general</h2>
        {info.length ? (
          <table className="rp-tabla"><tbody>{info.map((i) => (
            <tr key={i.indicador + (i.unidad ?? '')}><td>{oracion(i.indicador)}</td>
              <td className="rp-num"><b>{i.valor != null ? (/PESOS/i.test(i.unidad ?? '') ? `$${formatoEntero(i.valor)}` : `${cifra(i.valor)} ${(i.unidad ?? '').toLowerCase()}`) : i.texto ?? 'Sin dato'}</b></td>
              <td className="rp-num rp-tenue">{i.fuente}</td></tr>
          ))}</tbody></table>
        ) : <p className="cr-parrafo cr-tenue">La obra no tiene información general registrada{o.conMontos ? '' : ' (el monto se muestra con la opción «Con monto»)'}.</p>}
      </div>
      <div className="rp-bloque">
        <h2 className="rp-h2">Alcances de obra</h2>
        {obra.alcances.length ? (
          <table className="rp-tabla">
            <thead><tr><th>Concepto</th><th>Acción</th><th className="rp-num">Cantidad</th><th>Unidad</th></tr></thead>
            <tbody>{obra.alcances.map((x, k) => <tr key={k}><td>{oracion(x.concepto)}</td><td>{x.accion ? oracion(x.accion) : '—'}</td><td className="rp-num"><b>{x.cantidad != null ? cifra(x.cantidad) : 'Sin dato'}</b></td><td>{(x.unidad ?? '').toLowerCase() || '—'}</td></tr>)}</tbody>
          </table>
        ) : <p className="cr-parrafo cr-tenue">La obra no tiene alcances registrados.</p>}
      </div>
    </>
  );
  const datos = (
    <section data-editar="0" key="datos" className="rp-hoja rp-hoja-flujo">
      <Cabecera />
      <div className="rp-ident">
        <div className="rp-ident-nombre">
          <p className="rp-ident-nivel">{programa?.nombre ?? obra.programa}</p>
          <h1 data-largo={titulo.length > 30 || undefined}>{titulo}</h1>
        </div>
      </div>
      <p className="rp-contexto">{lugar}</p>
      <div className="rp-bloque">
        <h2 className="rp-h2">Avance</h2>
        <Avance />
        {notasAvance.length > 0 && <ul className="co-notas">{notasAvance.map((n) => <li key={n}>{n}</li>)}</ul>}
      </div>
      <div className="rp-bloque">
        <h2 className="rp-h2">Datos de la obra</h2>
        <div className="co-campos">
          <Campo et="Programa" ancho>{programa?.nombre ?? obra.programa}{esOtraAccion(obra) ? ` · ${OTRAS.nombre}` : ''}</Campo>
          <Campo et="Eje y apartado" ancho>{eje ? `Eje ${eje.n} · ${eje.nombre}${apartado ? ` · ${apartado.clave} ${apartado.nombre}` : ''}` : OTRAS.nombre}</Campo>
          <Campo et="Dirección General" ancho>{dg ? dg.nombre : 'Sin dato'}</Campo>
          {complemento(obra) && <Campo et="Dato del programa">{complemento(obra)}</Campo>}
          <Campo et="Alcaldía">{ed.alcaldia?.trim() || obra.alcaldias.join(', ') || 'Sin dato'}</Campo>
          <Campo et="Unidad Territorial (IECM 2024)">{obra.pueblo && obra.coloniaRegistrada ? obra.coloniaRegistrada : obra.uts?.length ? obra.uts.join(', ') : obra.coordenadas ? 'Sin dato: su punto no cae en una UT de su alcaldía' : 'Sin ubicación'}</Campo>
          <Campo et="Colonia registrada">{ed.colonia?.trim() || obra.coloniaRegistrada || 'Sin dato'}</Campo>
          <Campo et="Ubicación" ancho>{obra.ubicacion ?? 'Sin dato'}{obra.ubicacionDe === 'google_maps' ? ' (punto tomado de su liga de Google Maps)' : ''}{!obra.coordenadas ? ' · sin frente definido en el mapa' : ''}</Campo>
          {obra.coordenadas && <Campo et="Coordenadas">{obra.coordenadas[1].toFixed(6)}, {obra.coordenadas[0].toFixed(6)}</Campo>}
          {obra.longitudKm != null && <Campo et="Longitud registrada">{cifra(obra.longitudKm)} km</Campo>}
          <Campo et="Fuente">{obra.fuente === 'ps_sicops_final' ? 'SICOPS' : obra.fuente === 'sig_sobse' ? 'SIG SOBSE' : 'Sin dato'}</Campo>
          {comentarioDe(o, obra.id) && <Campo et="Comentario" ancho>{comentarioDe(o, obra.id)}</Campo>}
          <Campo et="Clave" ancho><span className="co-clave">{obra.clave ?? 'Sin dato'}</span></Campo>
        </div>
      </div>
      {/* Si la hoja de información y alcances va justo después, sigue aquí mismo en vez de empezar una hoja casi vacía. */}
      {infoJunto && cuerpoInfo}
    </section>
  );
  const infoAlcances = (
    <section data-editar="1" key="info" className="rp-hoja rp-hoja-flujo">
      <Cabecera />
      {cuerpoInfo}
    </section>
  );
  // Simbología: programas en el orden de los ejes (23 nov 2026: antes un eje podía salir repetido con un búfer grande).
  const programasCerca = porEje(ordenarProgramas([...new Set([obra.programa, ...cerca.map((x) => x.obra.programa)])], [obra, ...cerca.map((x) => x.obra)], 'indice').map((id) => ({ programa: { id }, n: id === obra.programa ? 1 + cerca.filter((x) => x.obra.programa === id).length : cerca.filter((x) => x.obra.programa === id).length })));
  // Hoja del mapa (19 nov 2026): cada elemento se puede mover o quitar (paso 2 › Hoja del mapa).
  const elemento = (id: ElementoMapa, hijos: React.ReactNode, className?: string) => {
    const e = ELEMENTOS_MAPA.find((x) => x.id === id)!;
    if (e.quitable && o.hojaMapa.ocultos.includes(id)) return null;
    return <Movible id={id} nombre={e.nombre} pos={o.hojaMapa.mover[id]} acomodar={acomodar} quitable={e.quitable} className={className}>{hijos}</Movible>;
  };
  const hojaMapa = mapa && (
    <section data-editar="1" key="mapa" className="rp-hoja rp-hoja-h" data-leyenda={o.hojaMapa.leyenda === 'encima' ? 'encima' : undefined} data-movidos={Object.keys(o.hojaMapa.mover).length ? '' : undefined}>
      <div className="rp-mapa">{mapa.imagen ? <img src={mapa.imagen} alt={`Mapa: ${titulo}`} /> : <p className="rp-sin-mapa">{mapa.imagen === undefined ? 'Preparando el mapa…' : 'No fue posible dibujar el mapa en este navegador.'}</p>}{mapa.imagen && mapa.atribucion && elemento('creditos', mapa.atribucion, 'cr-atribucion')}</div>
      <aside className="rp-leyenda">
        {elemento('logo', <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="rp-leyenda-logo" />)}
        {elemento('titulo', <><p className="rp-ante">{rotulo}</p><h2 data-largo={titulo.length > 26 || undefined}>{titulo}</h2></>)}
        {elemento('total', o.radio > 0
          ? <p className="rp-leyenda-total">Círculo: <b>{textoRadio(o.radio)}</b> · {formatoEntero(cerca.length)} {cerca.length === 1 ? 'obra cercana' : 'obras cercanas'}{o.mismoPrograma ? ' del mismo programa' : ''}</p>
          : <p className="rp-leyenda-total">Análisis <b>sin búfer</b>: solo la obra</p>)}
        {elemento('simbologia', o.colorMapa === 'estatus' ? (
          <><h3>Estatus</h3><ul>{ORDEN_ESTATUS.filter((x) => obra.etapa === x || cerca.some((c) => c.obra.etapa === x)).map((x) => <li key={x}><i className="rp-punto" style={{ background: ESTATUS.get(x)!.color }} /><span>{nombreEstatus(x)}</span></li>)}</ul></>
        ) : programasCerca.map(({ eje: ej, grupos }) => (
          <React.Fragment key={ej?.n ?? 0}>
            <h3 className="rp-leyenda-eje" style={{ '--c': ej?.color ?? OTRAS.color } as React.CSSProperties}>{ej ? `Eje ${ej.n} · ${ej.corto}` : OTRAS.nombre}</h3>
            <ul>{grupos.map((g) => <li key={g.programa.id}><Swatch programa={g.programa.id} /><span>{PROGRAMA.get(g.programa.id)?.nombre ?? g.programa.id} <b>({formatoEntero(g.n)})</b></span></li>)}</ul>
          </React.Fragment>
        )))}
        {elemento('ubicacion', <><h3>Ubicación en la Ciudad</h3><Ubicacion resaltar={new Set(obra.alcaldias)} /></>)}
      </aside>
    </section>
  );
  const hojaCercanas = (
    <section data-editar="2" key="cercanas" className="rp-hoja rp-hoja-flujo rp-hoja-listado">
      <Cabecera />
      <div className="rp-bloque">
        <h2 className="rp-h2">Obras cercanas <small>a {textoRadio(o.radio)}{o.mismoPrograma ? ', del mismo programa' : ''} · distancia en línea recta entre puntos de referencia</small></h2>
        {!obra.coordenadas ? <p className="cr-parrafo cr-tenue">La obra no tiene ubicación registrada: no se pueden buscar obras cercanas.</p>
          : !cerca.length ? <p className="cr-parrafo cr-tenue">No hay obras registradas a {textoRadio(o.radio)} o menos.</p> : (
            <table className="rp-tabla rp-tabla-obras cr-tabla">
              <thead><tr><th>#</th><th className="rp-num">Distancia</th><th>Obra / sitio</th><th>Programa</th><th>Colonia (UT)</th><th>DG</th><th>Estatus</th><th>Avance</th></tr></thead>
              <tbody>{cerca.map(({ obra: x, m }, k) => {
                return (
                  <tr key={x.id}>
                    <td className="rp-n">{k + 1}</td>
                    <td className="rp-num">{m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('es-MX', { maximumFractionDigits: 2 })} km`}</td>
                    <td className="cr-col-obra"><b>{nombre(x)}</b>{x.alcaldias[0] && !obra.alcaldias.includes(x.alcaldias[0]) && <small className="rp-complemento">{x.alcaldias[0]}</small>}</td>
                    <td className="cr-col-programa">{PROGRAMA.get(x.programa)?.corto ?? x.programa}</td>
                    <td className="rp-colonia">{x.colonia ?? 'Sin colonia'}</td>
                    <td>{x.dg ? <em className="rp-dg" style={{ '--c': dgDe(x.dg)!.color } as React.CSSProperties}>{dgDe(x.dg)!.corto}</em> : '—'}</td>
                    <td><EstatusObra o={x} /></td>
                    <td className="rp-avance"><AvanceObra o={x} /></td>
                  </tr>
                );
              })}</tbody>
            </table>
          )}
      </div>
    </section>
  );

  const salida: React.ReactNode[] = piezas.map((pz) => {
    if ('extra' in pz) return <HojaExtraVista key={pz.extra.id} hoja={pz.extra} cabecera={<Cabecera />} />;
    const h = pz.hoja;
    switch (h) {
      case 'portada': return portada;
      case 'presentacion': return texto('presentacion', 'Presentación', o.presentacion);
      case 'datos': return datos;
      case 'info': return infoJunto ? null : infoAlcances;
      case 'mapa': return hojaMapa;
      case 'cercanas': return hojaCercanas;
      case 'observaciones': return texto('observaciones', 'Observaciones', o.observaciones, o.elaboro.trim() ? <div className="cr-elaboro"><span>Elaboró</span><b>{o.elaboro.trim()}</b>{o.cargo.trim() && <small>{o.cargo.trim()}</small>}</div> : null);
      default: return null;
    }
  });
  return (
    <>
      <style>{`@page { @bottom-left { content: "${rotulo.replace(/["\\]/g, '')} · ${titulo.replace(/["\\]/g, '').slice(0, 90)}"; } }`}</style>
      {salida}
    </>
  );
};
