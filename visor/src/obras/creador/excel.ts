// Excel del «Crear reporte» (9 nov 2026): hoja «Resumen» (criterios, cifras con fórmulas y tabla por
// programa) y hoja «Obras» (una fila por obra). Mismas obras, correcciones y estilo de nombres que el PDF.
// Las cifras del resumen son fórmulas sobre la hoja «Obras»: si alguien borra filas, se recalculan.
// Sin React: lo prueban las pruebas del modelo.

import { ordenEstatus } from './enProyecto';
import { ETAPA, PROGRAMA, SIN_CLASIFICAR, dgDe, esOtraAccion, lugarDe, textoCapturado, etiquetaCapturado, type Etapa, type Obra } from '../modelo';
import type { Celda, HojaXlsx, ValorCelda } from './escribirXlsx';
import { letraColumna } from './escribirXlsx';
import {
  EJES_FILTRO, SIN_COLONIA, alcaldiaDeGrupo, autos, avisosMonto, cercanas, claveUnica, coloniaRegDe, coloniasDe, comentarioDe, comentariosDe, sectoresDe, conCaja, contexto, dgsDe, fechaHoy, montoDe, ordenarAlcaldias, textoRadio, utsDe,
  columnasEfectivas, ENCABEZADO_CONS, ENCABEZADO_GRUPO, numerosEnGrupo,
  ordenListado, ordenarProgramas, textoPorDefinir, unir, hayEdicion, leerMonto, montosDelReporte, montoTotalReporte, indicadoresDeObra, tieneDetalle, type FiltroReporte, type OpcionesReporte, type TipoFicha
} from './opciones';

/** Estatus ejecutivo de SICOPS (7 dic 2026), en singular; las obras sin él van «Sin clasificar». */
const NOMBRE_ESTATUS: Record<Etapa, string> = Object.fromEntries([...ETAPA].map(([k, e]) => [k, e.singular])) as Record<Etapa, string>;
const estatusDe = (x: Obra) => (x.etapa ? NOMBRE_ESTATUS[x.etapa] : SIN_CLASIFICAR.nombre);

/** `tramos` (19 nov 2026, ficha de alcaldía): la parte del monto que se cuenta de cada obra y la nota del asterisco. */
export function hojasExcel(tipo: TipoFicha, obras: Obra[], f: FiltroReporte, o: OpcionesReporte, complemento: (x: Obra) => string | null, faltan: { programa: string; faltan: number; dg?: string | null; meta?: number; anio?: number }[] = [], todas: Obra[] = obras, tramos?: { monto?: (x: Obra) => number; nota: string }): HojaXlsx[] {
  if (tipo === 'obra') return hojasExcelObra(obras[0], todas, f, o, complemento);
  const ctx = contexto(obras, f);
  const a = autos(tipo, obras, f);
  const titulo = o.titulo.trim() || a.titulo;
  const lugar = o.lugar.trim() || a.lugar;
  const fecha = o.fecha.trim() || fechaHoy();
  const ed = (x: Obra) => o.ediciones[x.id] ?? {};
  const nombre = (x: Obra) => ed(x).nombre?.trim() || conCaja(x.titulo, x.nombre, o.caja);
  // Montos (18 nov 2026): con lo corregido a mano en este reporte; la columna lo dice en su nombre y cada obra corregida, en «Aviso de monto».
  const lector = montosDelReporte(obras, o.ediciones, tramos?.monto);
  const COL_MONTO = lector.hay ? 'Monto (con correcciones)' : 'Monto registrado';
  const avisos = o.conMontos ? avisosMonto(obras, lector.de) : new Map<string, string>();
  if (o.conMontos) for (const x of obras) if (lector.corregida(x)) {
    const r = montoDe(x);
    avisos.set(x.id, `Monto corregido en este reporte (registrado: ${r != null ? `$${r.toLocaleString('es-MX', { maximumFractionDigits: 2 })}` : 'sin monto'})`);
  }
  // Líneas que cruzan a otra alcaldía: el monto es el del tramo dentro; el aviso dice qué parte y de cuánto.
  if (o.conMontos) for (const x of obras) if (lector.recortada(x)) {
    const r = montoDe(x)!, p = (lector.de(x) ?? 0) / r;
    avisos.set(x.id, `Proporcional al tramo dentro: ${(p * 100).toLocaleString('es-MX', { maximumFractionDigits: 1 })}% de $${r.toLocaleString('es-MX', { maximumFractionDigits: 2 })}`);
  }
  const hayRecorte = !!tramos && obras.some((x) => (o.conMontos && lector.recortada(x)) || (complemento(x) ?? '').includes('*'));

  // Obras en el orden del listado del PDF (sus grupos y niveles; 13 nov 2026): el «#» es el mismo que en el PDF y el mapa.
  const ordenadas = ordenListado(obras, f, o);
  // Número dentro del grupo (23 nov 2026): la misma columna que el listado del PDF, a un lado del «#».
  const conGrupo = columnasEfectivas(o, ctx).includes('numeroGrupo');
  const enGrupo = conGrupo ? numerosEnGrupo(obras, f, o) : {};

  /* ── Hoja «Obras» ── */
  // «En proyecto» (30 nov 2026): datos de SIPRO al final, aparte del avance físico.
  const conFase = o.listado.columnas.fase, conAvanceP = o.listado.columnas.avanceProyecto;
  const conSipro = (conFase || conAvanceP) && ordenadas.some((x) => x.sipro);
  const conComentarios = ordenadas.some((x) => comentarioDe(o, x.id));
  const encabezados = [ENCABEZADO_CONS, ...(conGrupo ? [ENCABEZADO_GRUPO] : []), 'Obra', 'Programa', 'Eje', 'Alcaldía', 'Alcaldías que toca', 'Colonia (UT 2024)', 'Colonia registrada', 'Calle', 'Dirección General', 'Año', 'Estatus', 'Sin inicio físico', 'Estatus capturado en SICOPS', 'Avance',
    'Dato complementario', 'Fuera de los ejes del informe', 'Fuente', 'Clave', ...(o.conMontos ? [COL_MONTO, 'Aviso de monto'] : []), 'Corregido solo en este reporte',
    ...(conSipro ? ['Proyecto SIPRO', ...(conFase ? ['Fase del proyecto'] : []), ...(conAvanceP ? ['Avance del proyecto'] : [])] : []), ...(conComentarios ? ['Comentario'] : [])];
  const col = (nombreCol: string) => letraColumna(encabezados.indexOf(nombreCol) + 1);
  const ultima = ordenadas.length + 1;
  const rango = (nombreCol: string) => `Obras!$${col(nombreCol)}$2:$${col(nombreCol)}$${Math.max(2, ultima)}`;
  const montosVistos = new Set<string>();
  const filasObras: ValorCelda[][] = [encabezados.map((t) => ({ v: t, estilo: 'encabezado' } as Celda))];
  ordenadas.forEach((x, i) => {
    const e = ed(x);
    const eje = lugarDe(x.programa).eje;
    // Yólotl: solo la UT de ese polígono.
    const colonias = x.pueblo && x.coloniaRegistrada ? [x.coloniaRegistrada] : coloniasDe(x).filter((c) => c.clave !== SIN_COLONIA).map((c) => c.nombre);
    // Las UT de Yólotl repiten el monto del pueblo completo: se anota solo en la primera, para que la suma no lo repita.
    const k = claveUnica(x);
    const m = lector.de(x);
    const montoFila = m != null && !montosVistos.has(k) ? m : null;
    montosVistos.add(k);
    filasObras.push([
      i + 1,
      ...(conGrupo ? [enGrupo[x.id] ?? null] : []),
      nombre(x),
      PROGRAMA.get(x.programa)?.nombre ?? x.programa,
      eje ? `${eje.n}. ${eje.corto}` : 'Otras obras',
      e.alcaldia?.trim() || alcaldiaDeGrupo(x, f.alcaldias),
      x.alcaldias.join(', ') || 'Sin alcaldía',
      { v: e.colonia?.trim() || (colonias.length ? colonias.join(', ') : 'Sin colonia'), ajustar: true },
      x.coloniaRegistrada ?? 'Sin dato',
      x.ubicacion ? { v: x.ubicacion, ajustar: true } : 'Sin dato',
      x.dg ?? 'Sin dato',
      x.anio ?? 'Sin dato',
      estatusDe(x),
      x.etapa === 'obra' ? (x.sinInicioFisico ? 'Sí' : 'No') : '',
      `${textoCapturado(x)}${x.estatusCapturado?.en === 'SIG SOBSE' ? ' (SIG SOBSE)' : ''}`,
      x.avance != null ? { v: x.avance / 100, formato: 'porcentaje' } : 'Sin dato',
      complemento(x) ?? '',
      esOtraAccion(x) ? 'Sí' : 'No',
      x.fuente === 'ps_sicops_final' ? 'SICOPS' : x.fuente === 'sig_sobse' ? 'SIG SOBSE' : 'Sin dato',
      x.clave ?? '',
      ...(o.conMontos ? [montoFila != null ? { v: montoFila, formato: 'moneda' } as Celda : null, avisos.get(x.id) ? { v: avisos.get(x.id)!, estilo: 'aviso' } as Celda : ''] : []),
      hayEdicion(e) || lector.corregida(x) ? 'Sí' : '',
      ...(conSipro ? [x.sipro?.proyecto ?? '', ...(conFase ? [x.sipro?.fase ?? ''] : []), ...(conAvanceP ? [x.sipro ? (x.sipro.avance != null ? { v: x.sipro.avance / 100, formato: 'porcentaje' } as Celda : 'Sin dato') : ''] : [])] : []),
      ...(conComentarios ? [comentarioDe(o, x.id) ? { v: comentarioDe(o, x.id)!, ajustar: true } as Celda : ''] : [])
    ]);
  });
  // Metas «por definir» al final (opción del listado, 13 nov 2026). Fuera del rango de las fórmulas del resumen,
  // que ya las suma aparte en «Por definir» y «Total con por definir».
  if (o.listado.porDefinir) {
    let n = ordenadas.length;
    for (const x of faltan) {
      const eje = lugarDe(x.programa).eje;
      for (let i = 0; i < x.faltan; i++) {
        filasObras.push([
          ++n, ...(conGrupo ? [i + 1] : []), 'Por definir', PROGRAMA.get(x.programa)?.nombre ?? x.programa, eje ? `${eje.n}. ${eje.corto}` : 'Otras obras',
          'Sin referencia geográfica', '', '', '', '', x.dg ?? '', x.anio ?? 'Sin dato', ETAPA.get('planeacion')!.singular, '', 'Por definir', '',
          x.meta != null ? `Meta del programa: ${x.meta}` : '', 'Por definir', 'Meta del programa', '',
          ...(o.conMontos ? [null, ''] : []), '', ...Array.from({ length: (conSipro ? 1 + (conFase ? 1 : 0) + (conAvanceP ? 1 : 0) : 0) + (conComentarios ? 1 : 0) }, () => '')
        ]);
      }
    }
  }
  const anchosObras = [7, ...(conGrupo ? [6] : []), 48, 34, 22, 20, 26, 34, 28, 36, 12, 7, 22, 11, 22, 9, 30, 14, 11, 44, ...(o.conMontos ? [16, 34] : []), 14, ...(conSipro ? [34, ...(conFase ? [20] : []), ...(conAvanceP ? [14] : [])] : []), ...(conComentarios ? [60] : [])];

  /* ── Hoja «Resumen» ── */
  const filas: ValorCelda[][] = [];
  const agregar = (...f2: ValorCelda[]) => filas.push(f2);
  agregar({ v: titulo, estilo: 'titulo' });
  agregar({ v: `Secretaría de Obras y Servicios · ${o.rotulo.trim() || a.ficha} · ${lugar} · ${fecha}`, estilo: 'nota' });
  agregar();
  agregar({ v: 'Criterios', estilo: 'subtitulo' });
  const lista = (xs: string[], todas: string) => (xs.length ? unir(xs) : todas);
  agregar('Alcaldías', lista(f.alcaldias, 'Todas'));
  const nombresDe = (claves: string[], de: (x: Obra) => { clave: string; nombre: string }[]) => { const m = new Map<string, string>(); for (const x of obras) for (const c of de(x)) if (claves.includes(c.clave)) m.set(c.clave, c.nombre); return [...m.values()]; };
  agregar('Unidades Territoriales (por ubicación)', f.uts.length ? { v: unir(nombresDe(f.uts, utsDe)), ajustar: true } : 'Todas');
  if (f.sectores?.length) agregar('Cuadrantes (por ubicación)', { v: unir(nombresDe(f.sectores, sectoresDe)), ajustar: true });
  agregar('Colonias (como se capturaron)', f.coloniasReg.length ? { v: unir(nombresDe(f.coloniasReg, coloniaRegDe)), ajustar: true } : 'Todas');
  agregar('Ejes', lista(f.ejes.map((n) => EJES_FILTRO.find((e) => e.n === n)?.nombre ?? String(n)), 'Todos'));
  agregar('Años', lista([...f.anios].sort().map(String), 'Todos (también las obras sin año)'));
  agregar('Estatus', lista(f.etapas.map((e) => NOMBRE_ESTATUS[e]), 'Todos'));
  agregar('Direcciones Generales', lista([...f.dgs].sort().map((d) => `${dgDe(d)!.nombre} (${d})`), 'Todas'));
  agregar('Programas', `${ctx.programas.length} en el reporte${f.programasFuera.length ? ` (${f.programasFuera.length} desmarcados)` : ''}`);
  agregar('Obras quitadas a mano', f.quitadas.length);
  if (f.sinAlcances) agregar('Alcances de obra', 'Solo obras sin alcances registrados');
  agregar('Obras corregidas solo en este reporte', obras.filter((x) => hayEdicion(o.ediciones[x.id]) || (o.conMontos && lector.corregida(x))).length);
  const contadasM = obras.filter((x) => !esOtraAccion(x));
  const totalM = montoTotalReporte(o, contadasM, lector.de);
  const nCorregidas = obras.filter(lector.corregida).length;
  agregar('Montos', o.conMontos ? { v: ['Con montos (monto de inversión registrado por obra; cada obra y cada pueblo de Yólotl se cuentan una vez)',
    nCorregidas ? `${nCorregidas} ${nCorregidas === 1 ? 'obra con monto corregido' : 'obras con monto corregido'} solo en este reporte` : null,
    totalM.escrito ? 'totales escritos a mano en el reporte' : null].filter(Boolean).join('; '), ajustar: true } : 'Sin montos');
  agregar();
  agregar({ v: 'Cifras', estilo: 'subtitulo' });
  // Obras adicionales («Otras acciones», 26 nov 2026): no entran al total, el monto ni los estatus; se cuentan aparte y,
  // las que tienen Dirección General, en su renglón de «Por Dirección General». Sin el texto «no se suman».
  // Las metas por definir son «En planeación» (7 dic 2026): su renglón suma las metas (no están en la hoja «Obras»).
  const nMetas = faltan.reduce((t, x) => t + x.faltan, 0);
  const ESTATUS_ORDEN = nMetas && !ordenEstatus(obras).includes('planeacion') ? [...ordenEstatus(obras), 'planeacion' as const] : ordenEstatus(obras);
  const otras = rango('Fuera de los ejes del informe');
  const nAdic = obras.filter(esOtraAccion).length;
  agregar('Obras', { f: `COUNTIF(${otras},"No")`, formato: 'entero', estilo: 'negrita' });
  for (const e of ESTATUS_ORDEN) agregar(`   ${ETAPA.get(e)!.nombre}${e === 'planeacion' && nMetas ? ` (incluye ${nMetas} por definir)` : ''}`, { f: `COUNTIFS(${rango('Estatus')},"${NOMBRE_ESTATUS[e]}",${otras},"No")${e === 'planeacion' && nMetas ? `+${nMetas}` : ''}`, formato: 'entero' });
  if (obras.some((x) => !esOtraAccion(x) && !x.etapa)) agregar(`   ${SIN_CLASIFICAR.nombre} (sin estatus de SICOPS)`, { f: `COUNTIFS(${rango('Estatus')},"${SIN_CLASIFICAR.nombre}",${otras},"No")`, formato: 'entero' });
  if (obras.some((x) => !esOtraAccion(x) && x.sinInicioFisico)) agregar('   De las en obra: sin inicio físico', { f: `COUNTIFS(${rango('Sin inicio físico')},"Sí",${otras},"No")`, formato: 'entero' });
  if (nAdic) agregar('Obras adicionales', { f: `COUNTIF(${otras},"Sí")`, formato: 'entero' });
  if (faltan.length) {
    const nFaltan = faltan.reduce((t, x) => t + x.faltan, 0);
    agregar(o.listado.porDefinir ? 'Por definir (en planeación: metas sin ubicación; al final de la hoja Obras)' : 'Por definir (en planeación: metas sin ubicación; no se listan)', { v: nFaltan, formato: 'entero' });
    // Igual que el número del visor y de la ficha (13 nov 2026): obras más metas por definir.
    agregar('Total con por definir', { v: contadasM.length + nFaltan, formato: 'entero', estilo: 'negrita' });
    agregar({ v: textoPorDefinir(faltan, o.listado.porDefinir)!, estilo: 'nota' });
  }
  if (o.conMontos) {
    agregar(lector.hay ? 'Monto con correcciones' : 'Monto registrado', { f: `SUMIFS(${rango(COL_MONTO)},${otras},"No")`, formato: 'moneda', estilo: totalM.escrito ? undefined : 'negrita' });
    // Total escrito a mano (o armado con los totales de programa escritos): es el que lleva el PDF.
    if (totalM.escrito) agregar(leerMonto(o.totalesMonto.total) != null ? 'Monto total del reporte (escrito a mano)' : 'Monto total del reporte (con los totales de programa escritos a mano)', { v: totalM.total, formato: 'moneda', estilo: 'negrita' });
    agregar('Obras sin monto registrado', { f: `COUNTIFS(${rango('Aviso de monto')},"Sin monto registrado",${otras},"No")`, formato: 'entero' });
    agregar({ v: `El monto es el indicador «Monto de inversión» registrado por obra en SIG SOBSE. Las obras sin monto no se suman. Revisa la columna «Aviso de monto».${lector.hay || totalM.escrito ? ' Lo corregido o escrito a mano vale solo para este reporte: la base no cambia.' : ''}`, estilo: 'nota' });
  }
  if (hayRecorte) agregar({ v: tramos!.nota, estilo: 'nota' });
  agregar();
  agregar({ v: 'Por programa', estilo: 'subtitulo' });
  // Totales de programa escritos a mano: columna aparte, junto a la suma de las obras.
  const escritoDe = (p: string) => (o.conMontos && o.totalesMonto.activo ? leerMonto(o.totalesMonto.programas[p]) : null);
  const hayEscritos = ctx.programas.some((p) => escritoDe(p) != null);
  agregar(...['Programa', 'Eje', 'Obras', ...ESTATUS_ORDEN.map((e) => ETAPA.get(e)!.nombre), ...(o.conMontos ? [COL_MONTO] : []), ...(hayEscritos ? ['Monto escrito en el reporte'] : []), ...(faltan.length ? ['Por definir'] : [])].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)));
  for (const p of ordenarProgramas(ctx.programas, obras, o.ordenProgramas)) {
    const r = filas.length + 1;
    const eje = lugarDe(p).eje;
    agregar(
      PROGRAMA.get(p)?.nombre ?? p,
      eje ? `${eje.n}. ${eje.corto}` : 'Otras obras',
      { f: `COUNTIF(${rango('Programa')},A${r})`, formato: 'entero' },
      ...ESTATUS_ORDEN.map((e) => ({ f: `COUNTIFS(${rango('Programa')},A${r},${rango('Estatus')},"${NOMBRE_ESTATUS[e]}")`, formato: 'entero' } as Celda)),
      ...(o.conMontos ? [{ f: `SUMIF(${rango('Programa')},A${r},${rango(COL_MONTO)})`, formato: 'moneda' } as Celda] : []),
      ...(hayEscritos ? [escritoDe(p) != null ? { v: escritoDe(p)!, formato: 'moneda' } as Celda : ''] : []),
      ...(faltan.length ? [{ v: faltan.filter((x) => x.programa === p).reduce((t, x) => t + x.faltan, 0), formato: 'entero' } as Celda] : [])
    );
  }
  if (ctx.alcaldias.length > 1) {
    agregar();
    agregar({ v: 'Por alcaldía', estilo: 'subtitulo' });
    agregar(...['Alcaldía', 'Obras', ...ESTATUS_ORDEN.map((e) => ETAPA.get(e)!.nombre)].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)));
    for (const a of ordenarAlcaldias(ctx.alcaldias, obras, f.alcaldias, o.ordenAlcaldias)) {
      const r = filas.length + 1;
      agregar(
        a,
        { f: `COUNTIFS(${rango('Alcaldía')},A${r},${otras},"No")`, formato: 'entero' },
        ...ESTATUS_ORDEN.map((e) => ({ f: `COUNTIFS(${rango('Alcaldía')},A${r},${rango('Estatus')},"${NOMBRE_ESTATUS[e]}",${otras},"No")`, formato: 'entero' } as Celda))
      );
    }
  }
  // Por Dirección General (13 nov 2026): la columna «Dirección General» de «Obras» trae la clave (DGCOP, ILIFE…) o «Sin dato».
  // Las obras adicionales con Dirección General van en su renglón, en su propia columna (no se suman a «Obras»).
  const adicConDg = obras.filter((x) => esOtraAccion(x) && x.dg);
  const dgs = dgsDe(obras.filter((x) => !esOtraAccion(x) || x.dg));
  if (dgs.length > 1 || adicConDg.length) {
    agregar();
    agregar({ v: 'Por Dirección General', estilo: 'subtitulo' });
    agregar(...['Dirección General', 'Obras', ...ESTATUS_ORDEN.map((e) => ETAPA.get(e)!.nombre), ...(o.conMontos ? [COL_MONTO] : []), ...(adicConDg.length ? ['Obras adicionales'] : []), ...(faltan.length ? ['Por definir'] : [])].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)));
    for (const d of [...new Set([...dgs, ...faltan.map((x) => x.dg ?? null)])]) {
      const g = dgDe(d);
      const criterio = `"${(d ?? 'Sin dato').replace(/"/g, '""')}"`;
      agregar(
        { v: g ? (g.nombre !== g.corto ? `${g.nombre} (${g.corto})` : g.corto) : 'Sin Dirección General registrada', ajustar: true },
        { f: `COUNTIFS(${rango('Dirección General')},${criterio},${otras},"No")`, formato: 'entero' },
        ...ESTATUS_ORDEN.map((e) => ({ f: `COUNTIFS(${rango('Dirección General')},${criterio},${rango('Estatus')},"${NOMBRE_ESTATUS[e]}",${otras},"No")`, formato: 'entero' } as Celda)),
        ...(o.conMontos ? [{ f: `SUMIFS(${rango(COL_MONTO)},${rango('Dirección General')},${criterio},${otras},"No")`, formato: 'moneda' } as Celda] : []),
        ...(adicConDg.length ? [{ f: `COUNTIFS(${rango('Dirección General')},${criterio},${otras},"Sí")`, formato: 'entero' } as Celda] : []),
        ...(faltan.length ? [{ v: faltan.filter((x) => (x.dg ?? null) === d).reduce((t, x) => t + x.faltan, 0), formato: 'entero' } as Celda] : [])
      );
    }
  }
  // Por año (13 nov 2026): la columna «Año» de «Obras» trae el número o «Sin dato».
  const anios = [...new Set<number | null>(contadasM.map((x) => x.anio))].sort((p, q) => (p ?? Infinity) - (q ?? Infinity));
  if (anios.length > 1) {
    agregar();
    agregar({ v: 'Por año', estilo: 'subtitulo' });
    agregar(...['Año', 'Obras', ...ESTATUS_ORDEN.map((e) => ETAPA.get(e)!.nombre), ...(o.conMontos ? [COL_MONTO] : [])].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)));
    for (const y of anios) {
      const criterio = y == null ? '"Sin dato"' : String(y);
      agregar(
        y == null ? 'Sin año registrado' : y,
        { f: `COUNTIFS(${rango('Año')},${criterio},${otras},"No")`, formato: 'entero' },
        ...ESTATUS_ORDEN.map((e) => ({ f: `COUNTIFS(${rango('Año')},${criterio},${rango('Estatus')},"${NOMBRE_ESTATUS[e]}",${otras},"No")`, formato: 'entero' } as Celda)),
        ...(o.conMontos ? [{ f: `SUMIFS(${rango(COL_MONTO)},${rango('Año')},${criterio},${otras},"No")`, formato: 'moneda' } as Celda] : [])
      );
    }
  }
  agregar();
  agregar({ v: `Fuente: SIG SOBSE y SICOPS (reportes_ps), consultado el ${fechaHoy()}. Una obra en dos alcaldías se cuenta en la alcaldía elegida (o en la principal).`, estilo: 'nota' });

  const hojas: HojaXlsx[] = [
    { nombre: 'Resumen', filas, anchos: [44, 22, 12, 13, 13, 13, 13, 18] },
    { nombre: 'Obras', filas: filasObras, anchos: anchosObras, congelar: { filas: 1, columnas: 2 }, filtro: true }
  ];
  // Comentarios por programa (1 dic 2026): los marcados en el reporte.
  const deProgramas = ctx.programas.flatMap((p) => comentariosDe(o, p).map((c): ValorCelda[] => [PROGRAMA.get(p)?.nombre ?? p, c.dg ?? '', c.semana ?? '', { v: c.texto, ajustar: true }]));
  if (deProgramas.length) hojas.push({ nombre: 'Comentarios', filas: [['Programa', 'Dirección General', 'Semana', 'Comentario'].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)), ...deProgramas], anchos: [44, 18, 12, 100], congelar: { filas: 1, columnas: 0 }, filtro: true });
  // «Indicadores y alcances por obra» (19 nov 2026): con esa hoja en el reporte, el Excel trae los datos de cada obra, con su «#».
  if (o.hojas.porobra && obras.some(tieneDetalle)) {
    const numero = new Map(ordenadas.map((x, i) => [x.id, i + 1]));
    const conDetalle = ordenadas.filter(tieneDetalle);
    const enc = (xs: string[]) => xs.map((t) => ({ v: t, estilo: 'encabezado' } as Celda));
    const ident = (x: Obra): ValorCelda[] => [numero.get(x.id) ?? '', nombre(x), PROGRAMA.get(x.programa)?.nombre ?? x.programa, ed(x).alcaldia?.trim() || alcaldiaDeGrupo(x, f.alcaldias), x.dg ?? 'Sin dato', x.anio ?? 'Sin dato'];
    const filasInd: ValorCelda[][] = [enc([ENCABEZADO_CONS, 'Obra', 'Programa', 'Alcaldía', 'Dirección General', 'Año', 'Indicador', 'Valor', 'Unidad', 'Fuente'])];
    const filasAl: ValorCelda[][] = [enc([ENCABEZADO_CONS, 'Obra', 'Programa', 'Alcaldía', 'Dirección General', 'Año', 'Acción', 'Concepto', 'Cantidad', 'Unidad', 'Fuente'])];
    for (const x of conDetalle) {
      for (const i of indicadoresDeObra(x, lector)) {
        filasInd.push([...ident(x), i.indicador, i.valor != null ? { v: i.valor, formato: /PESOS/i.test(i.unidad) ? 'moneda' : 'general' } as Celda : (i.texto ?? 'Sin dato'), i.unidad, i.corregido ? { v: i.fuente, estilo: 'aviso' } as Celda : i.fuente]);
      }
      for (const a of x.alcances) {
        if (a.cantidad == null || !a.concepto) continue;
        filasAl.push([...ident(x), a.accion ?? 'Sin acción', a.concepto, a.cantidad, a.unidad ?? '', a.fuente]);
      }
    }
    hojas.push({ nombre: 'Indicadores por obra', filas: filasInd, anchos: [6, 44, 30, 20, 12, 7, 36, 16, 22, 18], congelar: { filas: 1, columnas: 2 }, filtro: true });
    hojas.push({ nombre: 'Alcances por obra', filas: filasAl, anchos: [6, 44, 30, 20, 12, 7, 20, 44, 11, 20, 14], congelar: { filas: 1, columnas: 2 }, filtro: true });
  }
  return hojas;
}

/** Nombre del archivo: «reporte-obras-<lugar>-AAAA-MM-DD.xlsx» sin acentos ni espacios. */
export function nombreArchivo(lugar: string, fecha: string): string {
  const limpio = lugar.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
  return `reporte-obras-${limpio || 'cdmx'}-${fecha}.xlsx`;
}

/** Excel de la ficha de obra: hoja «Obra» (campo y valor), «Alcances» y «Obras cercanas». */
function hojasExcelObra(obra: Obra | undefined, todas: Obra[], f: FiltroReporte, o: OpcionesReporte, complemento: (x: Obra) => string | null): HojaXlsx[] {
  if (!obra) return [{ nombre: 'Obra', filas: [['Sin obra elegida']] }];
  const ed = o.ediciones[obra.id] ?? {};
  const a = autos('obra', [obra], f);
  const eje = lugarDe(obra.programa).eje;
  const fuente = (x: string | null) => (x === 'ps_sicops_final' ? 'SICOPS' : x === 'sig_sobse' ? 'SIG SOBSE' : x ?? 'Sin dato');
  const filas: ValorCelda[][] = [
    [{ v: o.titulo.trim() || ed.nombre?.trim() || conCaja(obra.titulo, obra.nombre, o.caja), estilo: 'titulo' }],
    [{ v: `Secretaría de Obras y Servicios · ${o.rotulo.trim() || a.ficha} · ${o.fecha.trim() || fechaHoy()}`, estilo: 'nota' }],
    [],
    [{ v: 'Campo', estilo: 'encabezado' }, { v: 'Valor', estilo: 'encabezado' }],
    ['Programa', PROGRAMA.get(obra.programa)?.nombre ?? obra.programa],
    ['Eje', eje ? `${eje.n}. ${eje.nombre}` : 'Otras obras'],
    ['Dirección General', obra.dg ?? 'Sin dato'],
    ['Año', obra.anio ?? 'Sin dato'],
    ['Estatus', estatusDe(obra)],
    [etiquetaCapturado(obra), textoCapturado(obra)],
    ['Avance', obra.avance != null ? { v: obra.avance / 100, formato: 'porcentaje' } : 'Sin dato'],
    ['Fuente del avance', obra.avanceDe ?? 'Sin dato'],
    ...(obra.sipro && (o.listado.columnas.fase || o.listado.columnas.avanceProyecto) ? [['Proyecto SIPRO', obra.sipro.proyecto], ...(o.listado.columnas.fase ? [['Fase del proyecto', obra.sipro.fase]] : []), ...(o.listado.columnas.avanceProyecto ? [['Avance del proyecto', obra.sipro.avance != null ? { v: obra.sipro.avance / 100, formato: 'porcentaje' } : 'Sin dato']] : [])] as ValorCelda[][] : []),
    ...obra.tambien.map((t): ValorCelda[] => [`Avance en ${fuente(t.fuente)}`, t.avance != null ? { v: t.avance / 100, formato: 'porcentaje' } : 'Sin dato']),
    ['Dato del programa', complemento(obra) ?? ''],
    ['Alcaldía', ed.alcaldia?.trim() || obra.alcaldias.join(', ') || 'Sin dato'],
    ['Unidad Territorial (IECM 2024)', { v: (obra.pueblo && obra.coloniaRegistrada) || obra.uts?.join(', ') || 'Sin ubicación', ajustar: true }],
    ['Colonia registrada', ed.colonia?.trim() || obra.coloniaRegistrada || 'Sin dato'],
    ['Ubicación', { v: obra.ubicacion ?? 'Sin dato', ajustar: true }],
    ['Latitud, longitud', obra.coordenadas ? `${obra.coordenadas[1].toFixed(6)}, ${obra.coordenadas[0].toFixed(6)}` : 'Sin ubicación'],
    ['Fuente', fuente(obra.fuente)],
    ['Clave', obra.clave ?? 'Sin dato'],
    ...(comentarioDe(o, obra.id) ? [['Comentario', { v: comentarioDe(o, obra.id)!, ajustar: true }]] as ValorCelda[][] : []),
    [],
    [{ v: 'Información general', estilo: 'subtitulo' }],
    ...obra.info.filter((i) => o.conMontos || !/PESOS|MONTO/i.test(`${i.unidad ?? ''} ${i.indicador}`)).map((i): ValorCelda[] => [i.indicador, i.valor != null ? { v: i.valor, formato: /PESOS/i.test(i.unidad ?? '') ? 'moneda' : 'general' } : i.texto ?? 'Sin dato', i.unidad ?? '', i.fuente])
  ];
  const alcances: ValorCelda[][] = [['Concepto', 'Acción', 'Cantidad', 'Unidad', 'Fuente'].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)),
    ...obra.alcances.map((x): ValorCelda[] => [x.concepto, x.accion ?? '', x.cantidad ?? 'Sin dato', x.unidad ?? '', x.fuente])];
  const cerca = cercanas(obra, todas, o.radio, o.mismoPrograma);
  const cercanasFilas: ValorCelda[][] = [[`Distancia (m) · radio ${textoRadio(o.radio)}`, 'Obra', 'Programa', 'Alcaldía', 'Colonia (UT)', 'Estatus', 'Avance', 'Clave'].map((t) => ({ v: t, estilo: 'encabezado' } as Celda)),
    ...cerca.map(({ obra: x, m }): ValorCelda[] => [{ v: Math.round(m), formato: 'entero' }, conCaja(x.titulo, x.nombre, o.caja), PROGRAMA.get(x.programa)?.nombre ?? x.programa, x.alcaldias.join(', '), x.colonia ?? 'Sin colonia', estatusDe(x), x.avance != null ? { v: x.avance / 100, formato: 'porcentaje' } : 'Sin dato', x.clave ?? ''])];
  return [
    { nombre: 'Obra', filas, anchos: [34, 70, 14, 14] },
    { nombre: 'Alcances', filas: alcances, anchos: [50, 18, 12, 14, 12], congelar: { filas: 1, columnas: 0 }, filtro: true },
    // Sin búfer (23 nov 2026): no hay obras cercanas, no va su hoja.
    ...(o.radio > 0 ? [{ nombre: 'Obras cercanas', filas: cercanasFilas, anchos: [16, 48, 34, 20, 30, 12, 9, 44], congelar: { filas: 1, columnas: 0 }, filtro: true }] : [])
  ];
}
