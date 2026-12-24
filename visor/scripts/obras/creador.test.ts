// npm run obras:test — «Crear reporte» (src/obras/creador/): tipos de ficha, filtros, opciones automáticas,
// montos, obras cercanas y Excel, con los datos EN VIVO del API (como modelo.test.ts). Con el API corriendo.

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fraccionDentro, parteEnAlcaldias } from '../../src/obras/tramos';
import { ETAPAS, alcaldiaOficial, esOtraAccion, leerObras, porDefinir, type Etapa } from '../../src/obras/modelo';
import {
  FORMATOS, OPCIONES_INICIALES, SIN_COLONIA, SIN_UT, agruparEfectivo, alcaldiaDeGrupo, autos, avisosMonto, cercanas, claveTexto, coincide, coloniaRegDe,
  alcaldiaEnTodas, alcaldiasQueToca, columnasEfectivas, contarPor, contexto, distanciaM, faltaElegir, filtrar, medidasHoja, filtroInicial, formatoInicial, formatosDe, frase, hojasDe, montoDe, moverHoja,
  obrasDeFicha, ordenarHojas, ordenarObras, pasa, porDefinirReporte, soltarColonias, sumaMontos, territoriosDisponibles, tituloAuto, utsDe,
  colocarExtras, ligaValida, nuevaHojaExtra, nuevoBloque, dgsDe, hojaPorGrupoEfectiva, limpiarNiveles, nivelesEfectivos, ordenListado, leerReporteGuardado, reporteAArchivo,
  hayEdicion, leerMonto, montoInvalido, montosDelReporte, montoDePrograma, montoTotalReporte, claveUnica, type OpcionesReporte,
  ORDEN_HOJAS, indicadoresDeObra, tieneDetalle, valorIndicador, HOJA_MAPA_INICIAL, limpiarHojaMapa, hojaMapaPulgadas, textoRadio,
  numerosEnGrupo, numerosListado, tablasListado,
  type HojaExtra, type Nivel, type PiezaReporte
} from '../../src/obras/creador/opciones';
import { hojasExcel, nombreArchivo } from '../../src/obras/creador/excel';
import { escribirXlsx, letraColumna } from '../../src/obras/creador/escribirXlsx';

const API = process.env.OBRAS_API ?? 'http://127.0.0.1:3051/api/obras';
const { obras, geometrias } = leerObras(await (await fetch(API)).json());
const programas = [...new Set(obras.map((o) => o.programa))];

test('tipos de ficha: cada uno pide lo suyo antes de generar', () => {
  assert.match(faltaElegir('alcaldia', filtroInicial(obras, 'alcaldia'), programas)!, /alcaldías/);
  assert.match(faltaElegir('programa', filtroInicial(obras, 'programa'), programas)!, /programas/);
  // UT y colonia: primero la alcaldía, luego el territorio.
  assert.match(faltaElegir('ut', filtroInicial(obras, 'ut'), programas)!, /primero la alcaldía/);
  assert.match(faltaElegir('colonia', filtroInicial(obras, 'colonia'), programas)!, /primero la alcaldía/);
  assert.match(faltaElegir('ut', filtroInicial(obras, 'ut', { alcaldia: 'Coyoacán' }), programas)!, /Unidades Territoriales/);
  assert.match(faltaElegir('colonia', filtroInicial(obras, 'colonia', { alcaldia: 'Coyoacán' }), programas)!, /colonias/);
  assert.match(faltaElegir('obra', filtroInicial(obras, 'obra'), programas)!, /obra/);
  assert.equal(obrasDeFicha('programa', obras, filtroInicial(obras, 'programa')).length, 0);
  assert.equal(faltaElegir('alcaldia', filtroInicial(obras, 'alcaldia', { alcaldia: 'Tlalpan' }), programas), null);
});

test('alcaldía: todo menos «Otras acciones»; con programas del visor, solo esos', () => {
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Coyoacán' });
  const dentro = obrasDeFicha('alcaldia', obras, f);
  assert.ok(dentro.length > 0 && dentro.every((o) => o.alcaldias.includes('Coyoacán') && !esOtraAccion(o)));
  const g = filtroInicial(obras, 'alcaldia', { programas: ['escuela'], alcaldia: 'Coyoacán' });
  assert.ok(filtrar(obras, g).every((o) => o.programa === 'escuela'));
  const varias = obras.find((o) => o.alcaldias.length > 1)!;
  const [a, b] = varias.alcaldias;
  for (const x of [a, b]) assert.ok(pasa(varias, { ...f, programasFuera: [], alcaldias: [x] }));
  assert.equal(alcaldiaDeGrupo(varias, [b]), b);
  assert.equal(alcaldiaDeGrupo(varias, []), a);
});

test('programa: arranca sin programas; con uno, toda la Ciudad o las alcaldías elegidas', () => {
  const f = { ...filtroInicial(obras, 'programa'), programasFuera: programas.filter((p) => p !== 'mercados') };
  const toda = obrasDeFicha('programa', obras, f);
  assert.ok(toda.length > 50 && toda.every((o) => o.programa === 'mercados'));
  assert.equal(autos('programa', toda, f).lugar, 'Ciudad de México');
  const tl = obrasDeFicha('programa', obras, { ...f, alcaldias: ['Tlalpan'] });
  assert.ok(tl.length > 0 && tl.every((o) => o.alcaldias.includes('Tlalpan')));
});

test('UT por ubicación y colonia por registro: son filtros distintos', () => {
  const conUt = obras.find((o) => o.uts && o.uts.length && o.coloniaRegistrada && claveTexto(o.uts[0]) !== claveTexto(o.coloniaRegistrada))!;
  assert.ok(conUt, 'hay obras cuya UT no es su colonia registrada');
  const ut = utsDe(conUt)[0].clave, col = coloniaRegDe(conUt)[0].clave;
  const fUt = { ...filtroInicial(obras, 'ut'), uts: [ut] };
  const fCol = { ...filtroInicial(obras, 'colonia'), coloniasReg: [col] };
  assert.ok(obrasDeFicha('ut', obras, fUt).every((o) => utsDe(o).some((c) => c.clave === ut)));
  assert.ok(obrasDeFicha('colonia', obras, fCol).every((o) => coloniaRegDe(o).some((c) => c.clave === col)));
  const sinUbic = obras.find((o) => !o.uts?.length);
  if (sinUbic) assert.deepEqual(utsDe(sinUbic).map((c) => c.clave), [SIN_UT]);
  const sinCol = obras.find((o) => !o.coloniaRegistrada);
  if (sinCol) assert.deepEqual(coloniaRegDe(sinCol).map((c) => c.clave), [SIN_COLONIA]);
  const lista = territoriosDisponibles(obras, { ...filtroInicial(obras, 'ut'), alcaldias: ['Coyoacán'] }, 'uts');
  assert.ok(lista.length > 10 && lista.every((c) => c.n >= 0));
  // Al cambiar de alcaldía, la UT elegida que ya no está en la lista se suelta.
  const g = soltarColonias(obras, { ...fUt, alcaldias: ['Milpa Alta'] });
  assert.ok(!g.uts.includes(ut) || territoriosDisponibles(obras, g, 'uts').some((c) => c.clave === ut));
});

test('búsqueda: abreviaturas y acentos', () => {
  assert.equal(claveTexto('PEDREGAL DE STO. DOMINGO'), claveTexto('Pedregal de Santo Domingo'));
  assert.equal(claveTexto('U HAB. CTM'), claveTexto('Unidad Habitacional CTM'));
  assert.ok(coincide('Santa Úrsula Coapa (Pueblo)', 'sta ursula pblo'));
  assert.ok(!coincide('Santa Úrsula Coapa', 'santo domingo'));
});

test('obra: obras cercanas por distancia, sin ella misma y en orden', () => {
  const obra = obras.find((o) => o.coordenadas && o.programa === 'escuela')!;
  const c = cercanas(obra, obras, 1000);
  assert.ok(!c.some((x) => x.obra.id === obra.id));
  for (let i = 1; i < c.length; i++) assert.ok(c[i - 1].m <= c[i].m);
  assert.ok(c.every((x) => x.m <= 1000));
  assert.ok(cercanas(obra, obras, 1000, true).every((x) => x.obra.programa === 'escuela'));
  assert.ok(Math.abs(distanciaM([-99.1332, 19.4326], [-99.1332, 19.4416]) - 1000) < 10, '0.009° de latitud ≈ 1 km');
  const f = { ...filtroInicial(obras, 'obra'), obra: obra.id };
  assert.deepEqual(obrasDeFicha('obra', obras, f).map((o) => o.id), [obra.id]);
  assert.match(frase('obra', [obra], f, false, 0, { n: c.length, radio: 1000 }), /^Vas a generar la ficha de la obra «.+» · \d+ obras? cercanas? a 1 km · sin monto$/);
});

test('tramo dentro de la alcaldía: fracción del trazo que cae dentro', () => {
  // Cuadro de ~2 km de lado; la línea va de la mitad del cuadro hacia fuera (la mitad de su largo queda dentro).
  const cuadro = [[[-99.11, 19.39], [-99.09, 19.39], [-99.09, 19.41], [-99.11, 19.41], [-99.11, 19.39]]];
  const f = fraccionDentro({ type: 'LineString', coordinates: [[-99.10, 19.40], [-99.08, 19.40]] }, cuadro)!;
  assert.ok(Math.abs(f - 0.5) < 0.02, String(f));
  assert.equal(fraccionDentro({ type: 'LineString', coordinates: [[-99.105, 19.40], [-99.095, 19.40]] }, cuadro), 1);
  assert.equal(fraccionDentro({ type: 'Point', coordinates: [-99.1, 19.4] }, cuadro), null);
});

test('tipo de hoja: medidas y tamaño del mapa según papel y orientación', () => {
  // Carta, texto vertical y mapa horizontal (la ficha de siempre): el mapa conserva su tamaño (~720 × 760).
  const carta = medidasHoja('carta', 'mixta');
  assert.deepEqual(carta.texto, { w: 8.5, h: 11 });
  assert.deepEqual(carta.mapa, { w: 11, h: 8.5 });
  assert.equal(carta.mapaVertical, false);
  assert.ok(Math.abs(carta.mapaPx.ancho - 720) < 20 && Math.abs(carta.mapaPx.alto - 760) < 30);
  // Todo horizontal: el texto también va acostado.
  assert.deepEqual(medidasHoja('carta', 'horizontal').texto, { w: 11, h: 8.5 });
  // Todo vertical en oficio: mapa arriba (más alto que ancho), leyenda abajo.
  const oficio = medidasHoja('oficio', 'vertical');
  assert.deepEqual(oficio.mapa, { w: 8.5, h: 13.4 });
  assert.ok(oficio.mapaVertical && oficio.mapaPx.alto > oficio.mapaPx.ancho);
  // Doble carta: más grande que carta.
  assert.ok(medidasHoja('tabloide', 'mixta').mapaPx.ancho > carta.mapaPx.ancho);
});

test('formatos y hojas según el tipo', () => {
  assert.deepEqual(formatosDe('obra').map((f) => f.id), ['obra', 'obra-breve', 'obra-sin-bufer']);
  assert.ok(formatosDe('programa').some((f) => f.id === 'programa') && !formatosDe('alcaldia').some((f) => f.id === 'programa'));
  assert.equal(formatoInicial('ut'), 'territorial');
  assert.ok(hojasDe('obra').includes('cercanas') && !hojasDe('obra').includes('listado'));
  const o = FORMATOS.find((f) => f.id === 'obra-breve')!.aplicar(OPCIONES_INICIALES);
  assert.deepEqual(ordenarHojas(o.ordenHojas, hojasDe('obra')).filter((h) => o.hojas[h]), ['datos', 'mapa']);
  assert.equal(ordenarHojas(['mapa', 'portada'])[0], 'portada');
  const m = moverHoja([], 'mapa', -1);
  assert.equal(m.indexOf('mapa'), ordenarHojas([]).indexOf('listado'));
  assert.deepEqual(moverHoja([], 'portada', 1), ordenarHojas([]));
});

test('automático: agrupado, columnas que se esconden y orden de las obras', () => {
  const f = filtroInicial(obras, 'programa', { programas: ['escuela'] });
  const del = obrasDeFicha('programa', obras, f);
  const ctx = contexto(del, f);
  assert.equal(agruparEfectivo('auto', ctx), 'alcaldia');
  const cols = columnasEfectivas(OPCIONES_INICIALES, ctx);
  assert.ok(!cols.includes('programa') && !cols.includes('alcaldia') && !cols.includes('monto'));
  assert.ok(columnasEfectivas({ ...OPCIONES_INICIALES, conMontos: true }, ctx).includes('monto'));
  const rango = { inaugurada: 0, terminada: 1, obra: 2, proyecto: 3, planeacion: 4 } as const;
  const ord = ordenarObras(del, 'auto', false, (o) => o.titulo);
  for (let i = 1; i < ord.length; i++) assert.ok((ord[i - 1].etapa ? rango[ord[i - 1].etapa!] : 9) <= (ord[i].etapa ? rango[ord[i].etapa!] : 9));
});

test('conteos de cada opción: respetan los demás filtros, no el propio', () => {
  const f = { ...filtroInicial(obras, 'alcaldia', { alcaldia: 'Iztapalapa' }), etapas: ['terminada' as const] };
  const porAlc = contarPor(obras, f, 'alcaldias', (o) => o.alcaldias);
  assert.equal(porAlc.get('Coyoacán') ?? 0, obras.filter((o) => pasa(o, f, 'alcaldias') && o.alcaldias.includes('Coyoacán')).length);
  assert.equal(porAlc.get('Iztapalapa'), filtrar(obras, f).length);
});

test('montos: cada pueblo de Yólotl una vez; avisos sin inventar', () => {
  const yolotl = obras.filter((o) => o.pueblo);
  if (yolotl.length) {
    const pueblos = new Map<string, number | null>();
    for (const o of yolotl) pueblos.set(o.pueblo!.clave, montoDe(o));
    assert.equal(sumaMontos(yolotl).total, [...pueblos.values()].reduce<number>((t, m) => t + (m ?? 0), 0));
  }
  const av = avisosMonto(obras);
  for (const o of obras) if (montoDe(o) == null) assert.equal(av.get(o.id), 'Sin monto registrado');
});

test('textos automáticos de cada tipo', () => {
  assert.equal(tituloAuto(['escuela']), '1, 2, 3 por mi escuela, renovar para transformar');
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Tlalpan' });
  const del = obrasDeFicha('alcaldia', obras, f);
  assert.deepEqual(autos('alcaldia', del, f), { ficha: 'Ficha de alcaldía', titulo: 'Tlalpan', lugar: 'Ciudad de México' });
  assert.match(frase('alcaldia', del, f, false), /^Vas a generar la ficha de alcaldía de Tlalpan: [\d,]+ obras · \d+ programas · sin montos$/);
});

test('metas «por definir»: la ficha de programa de toda la Ciudad cuadra con el visor', () => {
  const f = { ...filtroInicial(obras, 'programa'), programasFuera: programas.filter((p) => esOtraAccion({ programa: p })) };
  const visor = obras.filter((o) => !esOtraAccion(o)).length + porDefinir(obras, { etapas: [], anios: [], programas: [] }).reduce((t, x) => t + x.faltan, 0);
  assert.equal(filtrar(obras, f).length + porDefinirReporte(obras, f, 'programa').reduce((t, x) => t + x.faltan, 0), visor);
  assert.equal(porDefinirReporte(obras, { ...f, alcaldias: ['Coyoacán'] }, 'programa').length, 0);
  assert.equal(porDefinirReporte(obras, { ...f, etapas: ['terminada'] }, 'programa').length, 0);
});

test('Excel: territorial (fórmulas sobre «Obras») y de obra (datos, alcances y cercanas)', () => {
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Milpa Alta' });
  const del = obrasDeFicha('alcaldia', obras, f);
  const hojas = hojasExcel('alcaldia', del, f, { ...OPCIONES_INICIALES, conMontos: true }, () => null);
  assert.deepEqual(hojas.map((h) => h.nombre), ['Resumen', 'Obras']);
  assert.equal(hojas[1].filas.length, del.length + 1);
  const formulas = hojas[0].filas.flat().filter((c): c is { f: string } => !!c && typeof c === 'object' && 'f' in c && !!c.f).map((c) => c.f);
  assert.ok(formulas.some((x) => x.startsWith('COUNTIF(Obras!')) && formulas.some((x) => x.startsWith('SUMIFS(Obras!')));
  assert.equal(String.fromCharCode(...escribirXlsx(hojas).slice(0, 2)), 'PK');
  const obra = obras.find((o) => o.coordenadas && o.alcances.length)!;
  const fo = { ...filtroInicial(obras, 'obra'), obra: obra.id };
  const ho = hojasExcel('obra', [obra], fo, OPCIONES_INICIALES, () => null, [], obras);
  assert.deepEqual(ho.map((h) => h.nombre), ['Obra', 'Alcances', 'Obras cercanas']);
  assert.equal(ho[1].filas.length, obra.alcances.length + 1);
  assert.equal(ho[2].filas.length, cercanas(obra, obras, OPCIONES_INICIALES.radio).length + 1);
  assert.equal(nombreArchivo('Ficha de alcaldía Milpa Alta', '2026-11-09'), 'reporte-obras-ficha-de-alcaldia-milpa-alta-2026-11-09.xlsx');
});

test('hojas extra: se colocan después de la hoja elegida (o de la anterior que sí sale) y las vacías no salen', () => {
  const con = (despues: HojaExtra['despues'], titulo: string): HojaExtra => ({ ...nuevaHojaExtra(despues), titulo });
  const vacia = nuevaHojaExtra('resumen');
  const nombres = (ps: PiezaReporte[]) => ps.map((p) => ('hoja' in p ? p.hoja : `extra:${p.extra.titulo}`));
  const orden = ordenarHojas([], hojasDe('alcaldia'));
  const activas = ['portada', 'resumen', 'listado', 'mapa', 'observaciones'] as const;
  const r = colocarExtras([...activas], orden, [con('inicio', 'A'), con('resumen', 'B'), con('presentacion', 'C'), con('alcances', 'D'), vacia]);
  // «Al principio» va después de la portada; «presentación» está apagada → después de la portada también;
  // «alcances» está apagada → después de la última activa que la antecede en el orden (mapa).
  assert.deepEqual(nombres(r), ['portada', 'extra:A', 'extra:C', 'resumen', 'extra:B', 'listado', 'mapa', 'extra:D', 'observaciones']);
  // Sin portada, «al principio» es lo primero.
  assert.deepEqual(nombres(colocarExtras(['resumen'], orden, [con('inicio', 'A')])), ['extra:A', 'resumen']);
  // Solo una imagen (sin título) también cuenta como contenido.
  const img = { ...nuevaHojaExtra('resumen'), bloques: [{ ...nuevoBloque('imagen'), imagen: 'data:image/png;base64,AA' }] };
  assert.equal(colocarExtras(['resumen'], orden, [img]).length, 2);
});

test('liga de video: con o sin https, y se rechaza lo que no es liga', () => {
  assert.equal(ligaValida('https://youtu.be/abc'), 'https://youtu.be/abc');
  assert.equal(ligaValida('drive.google.com/file/d/x'), 'https://drive.google.com/file/d/x');
  assert.equal(ligaValida('  '), null);
  assert.equal(ligaValida('hola'), null);
  assert.equal(ligaValida('javascript:alert(1)'), null);
});

test('toda la Ciudad: sin elegir nada, todas las obras (sin otras acciones) más las por definir, igual que el visor', () => {
  const f = filtroInicial(obras, 'ciudad');
  assert.equal(faltaElegir('ciudad', f, programas), null);
  const del = obrasDeFicha('ciudad', obras, f);
  assert.equal(del.length, obras.filter((o) => !esOtraAccion(o)).length);
  const visor = del.length + porDefinir(obras, { etapas: [], anios: [], programas: [] }).reduce((t, x) => t + x.faltan, 0);
  const faltan = porDefinirReporte(obras, f, 'ciudad').reduce((t, x) => t + x.faltan, 0);
  // 1 dic 2026: las metas por definir se suman otra vez (total de SICOPS).
  assert.ok(faltan > 0);
  assert.equal(del.length + faltan, visor);
  assert.equal(formatoInicial('ciudad'), 'ciudad');
  assert.ok(formatosDe('ciudad').some((x) => x.id === 'ejecutiva') && !formatosDe('alcaldia').some((x) => x.id === 'ciudad'));
  const a = autos('ciudad', del, f);
  assert.equal(a.titulo, 'Ciudad de México');
  assert.equal(a.lugar, 'Las 16 alcaldías');
  assert.match(frase('ciudad', del, f, false, faltan), new RegExp(`^Vas a generar la ficha de toda la Ciudad de México: ${visor.toLocaleString('es-MX')} obras · \\d+ programas`));
});

test('agrupar por Dirección General: grupos de más a menos obras, sin DG al final, y la columna DG se esconde', () => {
  const f = filtroInicial(obras, 'ciudad');
  const del = obrasDeFicha('ciudad', obras, f);
  const ctx = contexto(del, f);
  assert.deepEqual(ctx.dgs, dgsDe(del));
  const n = (d: string | null) => del.filter((o) => o.dg === d).length;
  assert.equal(ctx.dgs.reduce((t, d) => t + n(d), 0), del.length);
  const conDg = ctx.dgs.filter((d) => d !== null);
  for (let i = 1; i < conDg.length; i++) assert.ok(n(conDg[i - 1]) >= n(conDg[i]));
  if (ctx.dgs.includes(null)) assert.equal(ctx.dgs[ctx.dgs.length - 1], null);
  for (const agrupar of ['dg', 'dg-programa'] as const) {
    const o = { ...OPCIONES_INICIALES, listado: { ...OPCIONES_INICIALES.listado, agrupar } };
    assert.equal(agruparEfectivo(agrupar, ctx), agrupar);
    assert.ok(!columnasEfectivas(o, ctx).includes('dg'));
  }
  assert.ok(columnasEfectivas(OPCIONES_INICIALES, ctx).includes('dg'));
  // Excel: tabla «Por Dirección General» con fórmulas sobre la columna de la hoja «Obras».
  const hojas = hojasExcel('ciudad', del, f, OPCIONES_INICIALES, () => null);
  const textos = hojas[0].filas.flat().map((c) => (c && typeof c === 'object' && 'v' in c ? c.v : c));
  assert.ok(textos.includes('Por Dirección General'));
  const formulas = hojas[0].filas.flat().filter((c): c is { f: string } => !!c && typeof c === 'object' && 'f' in c && !!c.f).map((c) => c.f);
  // Letras de las columnas por su encabezado (con «# en programa» a un lado del «#», 23 nov 2026, se recorren una).
  const enc = hojas[1].filas[0].map((c) => (c && typeof c === 'object' && 'v' in c ? c.v : c));
  const L = (t: string) => letraColumna(enc.indexOf(t) + 1);
  const re = new RegExp(`^COUNTIFS\\(Obras!\\$${L('Dirección General')}\\$2:\\$${L('Dirección General')}\\$\\d+,"[^"]+",Obras!\\$${L('Fuera de los ejes del informe')}\\$2:\\$${L('Fuera de los ejes del informe')}\\$\\d+,"No"\\)$`);
  assert.equal(formulas.filter((x) => re.test(x)).length, dgsDe(del.filter((o) => !esOtraAccion(o))).length);
});

test('varios niveles: uno dentro de otro, en el orden elegido; el Excel sigue el mismo orden', () => {
  const f = filtroInicial(obras, 'ciudad');
  const del = obrasDeFicha('ciudad', obras, f);
  const ctx = contexto(del, f);
  const con = (agrupar: typeof OPCIONES_INICIALES.listado.agrupar, niveles: Nivel[] = []) => ({ ...OPCIONES_INICIALES, listado: { ...OPCIONES_INICIALES.listado, agrupar, niveles } });
  // «Por alcaldía y programa» es lo mismo que dos niveles Alcaldía › Programa.
  assert.deepEqual(ordenListado(del, f, con('varios', ['alcaldia', 'programa'])).map((x) => x.id), ordenListado(del, f, con('alcaldia-programa')).map((x) => x.id));
  // Tres niveles: DG › Año › Programa. Cada combinación sale seguida, las DG en su orden y los años de menor a mayor.
  const o3 = con('varios', ['dg', 'anio', 'programa']);
  const orden = ordenListado(del, f, o3);
  assert.equal(orden.length, del.length);
  const llaves = orden.map((x) => `${x.dg}|${x.anio}|${x.programa}`);
  const vistas = new Set<string>();
  llaves.forEach((k, i) => { if (i === 0 || k !== llaves[i - 1]) { assert.ok(!vistas.has(k), `grupo partido: ${k}`); vistas.add(k); } });
  assert.deepEqual([...new Set(orden.map((x) => x.dg))], dgsDe(del));
  for (const d of dgsDe(del)) {
    const anios = [...new Set(orden.filter((x) => x.dg === d).map((x) => x.anio))];
    assert.deepEqual(anios, [...anios].sort((p, q) => (p ?? Infinity) - (q ?? Infinity)));
  }
  const cols = columnasEfectivas(o3, ctx);
  assert.ok(!cols.includes('dg') && !cols.includes('anio') && !cols.includes('programa') && cols.includes('alcaldia'));
  assert.deepEqual(nivelesEfectivos(o3.listado, ctx), ['dg', 'anio', 'programa']);
  assert.deepEqual(nivelesEfectivos(con('anio').listado, ctx), ['anio']);
  assert.deepEqual(limpiarNiveles(['dg', 'otro', 'dg', 'anio', 3]), ['dg', 'anio']);
  // Hoja nueva en automático: por año o con dos niveles o más; por alcaldía o estatus, no.
  assert.equal(hojaPorGrupoEfectiva(o3.listado, ['anio']), true);
  assert.equal(hojaPorGrupoEfectiva(o3.listado, ['alcaldia', 'estatus']), true);
  assert.equal(hojaPorGrupoEfectiva(o3.listado, ['alcaldia']), false);
  assert.equal(hojaPorGrupoEfectiva(o3.listado, ['estatus']), false);
  // Excel: la hoja «Obras» va en el orden del listado (el # coincide con el PDF) y el resumen trae «Por año».
  const hojas = hojasExcel('ciudad', del, f, o3, () => null);
  const iObra = hojas[1].filas[0].map((c) => (c && typeof c === 'object' && 'v' in c ? c.v : c)).indexOf('Obra');
  const nombres = hojas[1].filas.slice(1).map((r) => r[iObra]);
  assert.deepEqual(nombres, orden.map((x) => x.titulo));
  const textos = hojas[0].filas.flat().map((c) => (c && typeof c === 'object' && 'v' in c ? c.v : c));
  assert.ok(textos.includes('Por año'));
});

test('filtro por Dirección General: una o varias; los conteos cuadran y con una sola se esconde la columna DG', () => {
  const base = filtroInicial(obras, 'ciudad');
  const todas = obrasDeFicha('ciudad', obras, base);
  const n = (d: string) => todas.filter((o) => o.dg === d).length;
  const una = { ...base, dgs: ['DGCOP'] };
  const delUna = obrasDeFicha('ciudad', obras, una);
  assert.ok(delUna.length > 0 && delUna.every((o) => o.dg === 'DGCOP'));
  assert.equal(delUna.length, n('DGCOP'));
  const dos = { ...base, dgs: ['DGCOP', 'DGOIV'] };
  const delDos = obrasDeFicha('ciudad', obras, dos);
  assert.equal(delDos.length, n('DGCOP') + n('DGOIV'));
  // El número de cada chip no depende de las DG ya marcadas (sí de los demás filtros).
  const cuenta = contarPor(obras, dos, 'dgs', (o) => (o.dg ? [o.dg] : []));
  for (const d of dgsDe(todas)) if (d) assert.equal(cuenta.get(d), n(d), d);
  const anio = { ...una, anios: [2025] };
  assert.equal(contarPor(obras, anio, 'dgs', (o) => (o.dg ? [o.dg] : [])).get('DGCOP'), todas.filter((o) => o.dg === 'DGCOP' && o.anio === 2025).length);
  // Las metas por definir van en su Dirección General (1 dic 2026).
  assert.deepEqual(porDefinirReporte(obras, una, 'ciudad').map((x) => x.dg).filter((d) => !una.dgs.includes(d!)), []);
  // Columna DG: se esconde con una sola elegida; con dos o más, sale.
  assert.ok(!columnasEfectivas(OPCIONES_INICIALES, contexto(delUna, una)).includes('dg'));
  assert.ok(columnasEfectivas(OPCIONES_INICIALES, contexto(delDos, dos)).includes('dg'));
  assert.match(frase('ciudad', delUna, una, false), /Dirección General DGCOP/);
  assert.match(frase('ciudad', delDos, dos, false), /Direcciones Generales DGCOP y DGOIV/);
  // Se conserva desde el visor o al cambiar de tipo, y un reporte guardado antes de este filtro abre con todas.
  assert.deepEqual(filtroInicial(obras, 'alcaldia', { dgs: ['ILIFE'] }).dgs, ['ILIFE']);
  const viejo = JSON.parse(reporteAArchivo('ciudad', 'ciudad', una, OPCIONES_INICIALES));
  delete viejo.filtro.dgs;
  assert.deepEqual(leerReporteGuardado(JSON.stringify(viejo), obras)!.filtro.dgs, []);
  assert.deepEqual(leerReporteGuardado(reporteAArchivo('ciudad', 'ciudad', dos, OPCIONES_INICIALES), obras)!.filtro.dgs, ['DGCOP', 'DGOIV']);
  // Excel: el criterio va en el resumen.
  const textos = hojasExcel('ciudad', delDos, dos, OPCIONES_INICIALES, () => null)[0].filas.flat().map((c) => (c && typeof c === 'object' && 'v' in c ? c.v : c));
  assert.ok(textos.includes('Direcciones Generales'));
  assert.ok(textos.some((t) => typeof t === 'string' && t.includes('(DGCOP)') && t.includes('(DGOIV)')));
});

test('columna Calle: apagada de inicio; al prenderla sale antes de Colonia con el campo calle de la base', () => {
  const f = filtroInicial(obras, 'ciudad');
  const del = obrasDeFicha('ciudad', obras, f);
  const ctx = contexto(del, f);
  assert.equal(OPCIONES_INICIALES.listado.columnas.calle, false);
  assert.ok(!columnasEfectivas(OPCIONES_INICIALES, ctx).includes('calle'));
  const o = { ...OPCIONES_INICIALES, listado: { ...OPCIONES_INICIALES.listado, porDefinir: true, columnas: { ...OPCIONES_INICIALES.listado.columnas, calle: true } } };
  const cols = columnasEfectivas(o, ctx);
  assert.equal(cols.indexOf('calle'), cols.indexOf('colonia') - 1);
  const conCalle = del.filter((x) => x.ubicacion);
  assert.ok(conCalle.length > 0);
  // Excel: columna «Calle» en «Obras» (siempre), con el dato de cada obra o «Sin dato»; las filas por definir quedan alineadas.
  const faltan = porDefinirReporte(obras, f, 'ciudad');
  const hoja = hojasExcel('ciudad', del, f, o, () => null, faltan)[1];
  const valor = (c: unknown) => (c && typeof c === 'object' && 'v' in c ? (c as { v: unknown }).v : c);
  const enc = hoja.filas[0].map(valor);
  const i = enc.indexOf('Calle');
  assert.ok(i > 0 && enc[i + 1] === 'Dirección General');
  const orden = ordenListado(del, f, o);
  orden.forEach((x, k) => assert.equal(valor(hoja.filas[k + 1][i]), x.ubicacion ?? 'Sin dato'));
  assert.ok(hoja.filas.every((r) => r.length === enc.length));
  const filasPd = hoja.filas.filter((r) => r[enc.indexOf('Obra')] === 'Por definir');
  assert.equal(filasPd.length, faltan.reduce((t, x) => t + x.faltan, 0));
  assert.ok(filasPd.every((r) => r[i] === '' && r[i + 2] === 2026));
});

test('montos corregidos a mano y totales escritos (18 nov 2026): solo en el reporte, con la suma y el Excel de acuerdo', () => {
  // Lo que se escribe.
  assert.equal(leerMonto('1500000'), 1500000);
  assert.equal(leerMonto(' $1,500,000.50 '), 1500000.5);
  for (const t of ['', '   ', 'abc', '1.234', '-5', '1,5 millones', undefined]) assert.equal(leerMonto(t), null, String(t));
  assert.equal(montoInvalido('abc'), true);
  assert.equal(montoInvalido(''), false);
  assert.equal(hayEdicion({ monto: '1000' }), true);
  assert.equal(hayEdicion({ monto: 'abc' }), false);

  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Coyoacán' });
  const del = obrasDeFicha('alcaldia', obras, f);
  const conM = del.find((x) => montoDe(x) != null && !x.pueblo)!;
  const sinM = del.find((x) => montoDe(x) == null && !x.pueblo && x.id !== conM.id)!;
  assert.ok(conM && sinM);
  const ediciones = { [conM.id]: { monto: '1000' }, [sinM.id]: { monto: '$2,000' } };
  const lector = montosDelReporte(del, ediciones);
  assert.equal(lector.de(conM), 1000);
  assert.equal(lector.de(sinM), 2000);
  assert.ok(lector.hay && lector.corregida(conM) && !lector.corregida(del.find((x) => x.id !== conM.id && x.id !== sinM.id)!));
  assert.equal(montosDelReporte(del, {}).hay, false);
  const antes = sumaMontos(del);
  const despues = sumaMontos(del, lector.de);
  assert.ok(Math.abs(despues.total - (antes.total - montoDe(conM)! + 1000 + 2000)) < 0.01);
  assert.equal(despues.conMonto, antes.conMonto + 1);

  // Yólotl: corregir una UT corrige el pueblo completo, que se sigue contando una vez.
  const pueblos = obras.filter((x) => x.pueblo);
  const uno = pueblos.find((x) => pueblos.some((y) => y.id !== x.id && claveUnica(y) === claveUnica(x)));
  if (uno) {
    const otra = pueblos.find((y) => y.id !== uno.id && claveUnica(y) === claveUnica(uno))!;
    const lp = montosDelReporte(pueblos, { [uno.id]: { monto: '777' } });
    assert.equal(lp.de(otra), 777);
    const solo = pueblos.filter((x) => claveUnica(x) === claveUnica(uno));
    assert.equal(sumaMontos(solo, lp.de).total, 777);
  }

  // Totales escritos a mano: el de un programa cambia el total; el total escrito manda.
  const conTotales = (t: OpcionesReporte['totalesMonto']) => ({ ...OPCIONES_INICIALES, conMontos: true, ediciones, totalesMonto: t });
  const contadas = del.filter((x) => !esOtraAccion(x));
  const p = conM.programa;
  const delP = contadas.filter((x) => x.programa === p);
  const normal = montoTotalReporte(conTotales({ activo: false, total: '999', programas: { [p]: '5' } }), contadas, lector.de);
  assert.equal(normal.escrito, false, 'apagado no cuenta lo escrito');
  assert.ok(Math.abs(normal.total - sumaMontos(contadas, lector.de).total) < 0.01);
  const porPrograma = montoTotalReporte(conTotales({ activo: true, total: '', programas: { [p]: '5000' } }), contadas, lector.de);
  assert.equal(porPrograma.escrito, true);
  assert.equal(porPrograma.total, normal.total - sumaMontos(delP, lector.de).total + 5000);
  assert.deepEqual(montoDePrograma(conTotales({ activo: true, total: '', programas: { [p]: '5000' } }), p, delP, lector.de).total, 5000);
  const escrito = montoTotalReporte(conTotales({ activo: true, total: '$123,456', programas: { [p]: '5000' } }), contadas, lector.de);
  assert.equal(escrito.total, 123456);

  // Orden por monto con lo corregido: la obra de $9,999,999,999 va primero.
  const oOrden = { ...OPCIONES_INICIALES, conMontos: true, ediciones: { [sinM.id]: { monto: '9999999999' } }, listado: { ...OPCIONES_INICIALES.listado, agrupar: 'ninguno' as const, orden: 'monto' as const } };
  assert.equal(ordenListado(del, f, oOrden)[0].id, sinM.id);

  // Excel: la columna dice que trae correcciones, cada obra corregida lo avisa y el total escrito va en el resumen.
  const oX = conTotales({ activo: true, total: '123456', programas: { [p]: '5000' } });
  const hojas = hojasExcel('alcaldia', del, f, oX, () => null);
  const valor = (c: unknown) => (c && typeof c === 'object' && 'v' in c ? (c as { v: unknown }).v : c);
  const enc = hojas[1].filas[0].map(valor);
  const iM = enc.indexOf('Monto (con correcciones)');
  assert.ok(iM > 0 && !enc.includes('Monto registrado'));
  const fila = hojas[1].filas.find((r) => r[enc.indexOf('Obra')] === conM.titulo)!;
  assert.equal(valor(fila[iM]), 1000);
  assert.match(String(valor(fila[iM + 1])), /^Monto corregido en este reporte \(registrado: \$/);
  assert.equal(fila[fila.length - 1], 'Sí');
  const textos = hojas[0].filas.flat().map(valor);
  assert.ok(textos.includes('Monto total del reporte (escrito a mano)') && textos.includes(123456));
  assert.ok(textos.includes('Monto escrito en el reporte') && textos.includes(5000));
  // Sin correcciones, el Excel queda como antes.
  const hojas0 = hojasExcel('alcaldia', del, f, { ...OPCIONES_INICIALES, conMontos: true }, () => null);
  assert.ok(hojas0[1].filas[0].map(valor).includes('Monto registrado'));
  assert.ok(!hojas0[0].filas.flat().map(valor).includes('Monto escrito en el reporte'));

  // Reporte .json: lo escrito se guarda y abre; uno de antes abre sin totales escritos.
  const guardado = leerReporteGuardado(reporteAArchivo('alcaldia', 'territorial', f, oX), obras)!;
  assert.deepEqual(guardado.o.totalesMonto, oX.totalesMonto);
  assert.equal(guardado.o.ediciones[conM.id].monto, '1000');
  const viejo = JSON.parse(reporteAArchivo('alcaldia', 'territorial', f, oX));
  delete viejo.o.totalesMonto;
  assert.deepEqual(leerReporteGuardado(JSON.stringify(viejo), obras)!.o.totalesMonto, { activo: false, total: '', programas: {} });
});

test('indicadores y alcances por obra (19 nov 2026): hoja apagada de inicio, tarjeta con lo registrado y Excel con su «#»', () => {
  assert.equal(OPCIONES_INICIALES.hojas.porobra, false);
  assert.equal(ORDEN_HOJAS.indexOf('porobra'), ORDEN_HOJAS.indexOf('alcances') + 1);
  // La «Ficha completa» no la prende (con miles de obras serían cientos de hojas).
  assert.equal(FORMATOS.find((x) => x.id === 'completa')!.aplicar(OPCIONES_INICIALES).hojas.porobra, false);

  // C 314 (Camina libre, GAM): lo mismo que la ficha ejecutiva del SIG SOBSE.
  const c = obras.find((x) => /^C 314$/i.test(x.nombre));
  if (c) {
    assert.ok(tieneDetalle(c));
    // El monto de inversión va siempre en la tarjeta (con o sin «Con montos») y primero.
    const con = indicadoresDeObra(c);
    assert.ok(/MONTO DE INVERSI/.test(con[0].indicador), 'el monto va primero');
    const valor = (re: RegExp) => valorIndicador(con.find((i) => re.test(i.indicador))!);
    assert.equal(valor(/MONTO/), '$1,610,148 con IVA');
    assert.equal(valor(/^LONGITUD/), '1 kilometros');
    assert.equal(valor(/LUMINARIAS/), '63 luminarias');
    assert.equal(valor(/POBLACION/), '37,640 personas');
    // Con el monto corregido en el reporte, la tarjeta y el Excel llevan el corregido.
    const lector = montosDelReporte([c], { [c.id]: { monto: '2000000' } });
    const conCorr = indicadoresDeObra(c, lector);
    const corr = conCorr[0];
    assert.equal(corr.valor, 2000000);
    assert.equal(corr.corregido, true);
    assert.equal(conCorr.filter((i) => /MONTO/i.test(i.indicador)).length, 1, 'el corregido reemplaza al registrado');
  }

  // Excel: con la hoja prendida, «Indicadores por obra» y «Alcances por obra», en el orden y con el número del listado.
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Gustavo A. Madero' });
  const del = obrasDeFicha('alcaldia', obras, f);
  const o = { ...OPCIONES_INICIALES, hojas: { ...OPCIONES_INICIALES.hojas, porobra: true } };
  const hojas = hojasExcel('alcaldia', del, f, o, () => null);
  const ind = hojas.find((h) => h.nombre === 'Indicadores por obra')!;
  const al = hojas.find((h) => h.nombre === 'Alcances por obra')!;
  assert.ok(ind && al);
  const conDetalle = del.filter(tieneDetalle);
  assert.equal(ind.filas.length - 1, conDetalle.reduce((t, x) => t + indicadoresDeObra(x).length, 0));
  // Aun sin «Con montos», la hoja trae el monto de inversión de cada obra que lo tiene registrado.
  assert.equal(ind.filas.slice(1).filter((r) => /MONTO DE (INVERSI|LA OBRA)/.test(String(r[6]))).length, conDetalle.filter((x) => montoDe(x) != null).length);
  assert.equal(al.filas.length - 1, conDetalle.reduce((t, x) => t + x.alcances.filter((a) => a.cantidad != null && !!a.concepto).length, 0));
  const orden = ordenListado(del, f, o);
  const primera = ind.filas[1];
  assert.equal(orden[(primera[0] as number) - 1].titulo !== undefined, true);
  assert.ok(ind.filas.slice(1).every((r) => typeof r[0] === 'number' && r[1] === (orden[(r[0] as number) - 1].titulo)));
  // Apagada (como viene), el Excel queda como antes.
  assert.ok(!hojasExcel('alcaldia', del, f, OPCIONES_INICIALES, () => null).some((h) => h.nombre === 'Indicadores por obra'));
});

// Anillos de las alcaldías (los mismos de Mapa.tsx, leídos del GeoJSON del INEGI).
const ANILLOS = new Map<string, number[][][]>((JSON.parse(readFileSync(new URL('../../src/data/geo/cdmx_alcaldias.geojson', import.meta.url), 'utf8')).features as { properties: { NOMGEO: string }; geometry: { coordinates: number[][][] } }[])
  .map((f) => [alcaldiaOficial(f.properties.NOMGEO) ?? f.properties.NOMGEO, f.geometry.coordinates]));
const PROGRAMAS_TRAMO = new Set(['camina', 'comunidad', 'repavimentacion']);

test('monto por tramo (19 nov 2026): en la ficha de alcaldía, Camina libre y Repavimentación que cruzan a otra alcaldía cuentan solo su parte', () => {
  // Una línea con monto que cruza alcaldías: la suma de sus partes en todas sus alcaldías da el monto registrado.
  const x = obras.find((o) => PROGRAMAS_TRAMO.has(o.programa) && o.alcaldias.length >= 2 && montoDe(o) != null && /Line/.test(geometrias.get(o.id)?.type ?? ''));
  assert.ok(x, 'hay líneas con monto que cruzan alcaldías');
  const m = montoDe(x!)!;
  let suma = 0;
  for (const a of x!.alcaldias) {
    const parte = parteEnAlcaldias([a], (n) => ANILLOS.get(n), geometrias);
    const f = parte(x!);
    const lector = montosDelReporte([x!], {}, (o) => (PROGRAMAS_TRAMO.has(o.programa) ? (f >= 0.995 ? 1 : f <= 0.005 ? 0 : f) : 1));
    suma += lector.de(x!)!;
    assert.equal(lector.recortada(x!), f > 0.005 && f < 0.995);
  }
  assert.ok(Math.abs(suma - m) / m < 0.02, `la suma de las partes (${suma}) ≈ el monto registrado (${m})`);
  // Lo corregido a mano en el reporte se usa tal cual (no se recorta) y sin la parte, todo como antes.
  const corr = montosDelReporte([x!], { [x!.id]: { monto: '1000' } }, () => 0.3);
  assert.equal(corr.de(x!), 1000);
  assert.equal(corr.recortada(x!), false);
  assert.equal(montosDelReporte([x!], {}).de(x!), m);

  // Excel de Coyoacán con montos: el aviso dice la parte y el monto completo; la nota del asterisco va en el resumen.
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Coyoacán' });
  const del = obrasDeFicha('alcaldia', obras, f);
  const parte = parteEnAlcaldias(['Coyoacán'], (n) => ANILLOS.get(n), geometrias);
  const pm = (o: (typeof obras)[number]) => (PROGRAMAS_TRAMO.has(o.programa) ? parte(o) : 1);
  const hojas = hojasExcel('alcaldia', del, f, { ...OPCIONES_INICIALES, conMontos: true }, () => null, [], obras, { monto: pm, nota: '* Nota de prueba' });
  const filas = hojas.find((h) => h.nombre === 'Obras')!.filas;
  const avisos = filas.slice(1).map((r) => r[r.length - 2]).map((c) => (c && typeof c === 'object' && 'v' in c ? String(c.v) : String(c ?? '')));
  const recortadas = del.filter((o) => montoDe(o) != null && pm(o) < 0.995 && pm(o) > 0.005);
  assert.ok(recortadas.length > 0, 'Coyoacán tiene líneas con monto que cruzan');
  assert.equal(avisos.filter((a) => a.startsWith('Proporcional al tramo dentro')).length, recortadas.length);
  assert.ok(hojas.find((h) => h.nombre === 'Resumen')!.filas.some((r) => r.some((c) => c && typeof c === 'object' && 'v' in c && c.v === '* Nota de prueba')));
  // Sin la parte (otras fichas), el Excel no lleva la nota.
  assert.ok(!hojasExcel('alcaldia', del, f, { ...OPCIONES_INICIALES, conMontos: true }, () => null, [], obras).find((h) => h.nombre === 'Resumen')!.filas.some((r) => r.some((c) => c && typeof c === 'object' && 'v' in c && c.v === '* Nota de prueba')));
});

test('hoja del mapa (19 nov 2026): tamaño propio (90 × 60 cm…), leyenda en proporción y reportes de antes sin cambios', () => {
  // «Igual que el reporte» (como viene): las medidas de siempre.
  const antes = medidasHoja('carta', 'mixta');
  assert.deepEqual(antes.mapa, { w: 11, h: 8.5 });
  assert.equal(antes.escala, 1);
  assert.deepEqual(medidasHoja('carta', 'mixta', HOJA_MAPA_INICIAL), antes);
  // 90 × 60 cm horizontal: la hoja del mapa cambia; las de texto no.
  const g = medidasHoja('carta', 'mixta', { ...HOJA_MAPA_INICIAL, papel: '90x60' });
  assert.deepEqual(g.texto, antes.texto);
  assert.ok(Math.abs(g.mapa.w - 90 / 2.54) < 1e-9 && Math.abs(g.mapa.h - 60 / 2.54) < 1e-9);
  assert.ok(g.escala > 2.7 && g.escala < 2.8, 'leyenda ≈ 2.8 veces la de carta');
  assert.equal(g.mapaVertical, false);
  // Vertical y «otra medida» (tal cual: ancho × alto).
  assert.ok(medidasHoja('carta', 'mixta', { ...HOJA_MAPA_INICIAL, papel: '90x60', orientacion: 'vertical' }).mapaVertical);
  assert.deepEqual(hojaMapaPulgadas({ papel: 'otra', orientacion: 'horizontal', medida: { ancho: 50.8, alto: 101.6 } }), { w: 20, h: 40 });
  // Leyenda encima: el mapa usa todo el ancho.
  const encima = medidasHoja('carta', 'mixta', { ...HOJA_MAPA_INICIAL, papel: '90x60', leyenda: 'encima' });
  assert.ok(encima.mapaPx.ancho > g.mapaPx.ancho);
  // Reportes .json: valores raros se limpian; los de antes (sin hojaMapa) quedan como siempre.
  assert.deepEqual(limpiarHojaMapa(undefined), HOJA_MAPA_INICIAL);
  const l = limpiarHojaMapa({ papel: 'a7', medida: { ancho: 5000, alto: 'x' }, ocultos: ['logo', 'creditos', 'nada'], mover: { titulo: [0.2, -0.1], logo: [9, 0], otro: [0, 0] } });
  assert.equal(l.papel, 'igual');
  assert.deepEqual(l.medida, { ancho: 200, alto: 60 });
  assert.deepEqual(l.ocultos, ['logo']);
  assert.deepEqual(l.mover, { titulo: [0.2, -0.1] });
  const r = leerReporteGuardado(reporteAArchivo('alcaldia', 'territorial', filtroInicial(obras, 'alcaldia', { alcaldia: 'Coyoacán' }), { ...OPCIONES_INICIALES, hojaMapa: { ...HOJA_MAPA_INICIAL, papel: '90x60', mover: { simbologia: [-0.3, 0.1] } } }), obras)!;
  assert.equal(r.o.hojaMapa.papel, '90x60');
  assert.deepEqual(r.o.hojaMapa.mover, { simbologia: [-0.3, 0.1] });
});

test('ficha de obra sin búfer (23 nov 2026): solo la obra, sin cercanas ni su hoja de Excel; los otros formatos vuelven a tener búfer', () => {
  const obra = obras.find((x) => x.coordenadas && cercanas(x, obras, 500).length > 0)!;
  assert.ok(obra, 'hay una obra con cercanas a 500 m');
  // Radio 0 = sin búfer: ninguna cercana (ni las que comparten el mismo punto).
  assert.deepEqual(cercanas(obra, obras, 0), []);
  const mismoPunto = obras.find((x) => x.id !== obra.id && x.coordenadas && x.coordenadas[0] === obra.coordenadas![0] && x.coordenadas[1] === obra.coordenadas![1]);
  if (mismoPunto) assert.ok(cercanas(obra, obras, 50).some((c) => c.obra.id === mismoPunto.id), 'con búfer, la del mismo punto sí cuenta');
  // Formatos: el nuevo pone radio 0; los de siempre regresan a 500 m si venía sin búfer y respetan el radio elegido.
  const sin = FORMATOS.find((f) => f.id === 'obra-sin-bufer')!.aplicar(OPCIONES_INICIALES);
  assert.equal(sin.radio, 0);
  assert.equal(sin.hojas.cercanas, false);
  assert.equal(sin.hojas.mapa, true);
  assert.equal(FORMATOS.find((f) => f.id === 'obra')!.aplicar(sin).radio, 500);
  assert.equal(FORMATOS.find((f) => f.id === 'obra-breve')!.aplicar({ ...sin, radio: 1500 }).radio, 1500);
  // Frase y textos.
  const f = filtroInicial(obras, 'obra', { obra: obra.id });
  assert.match(frase('obra', [obra], f, false, 0, { n: 0, radio: 0 }), / · sin búfer · sin monto$/);
  assert.equal(textoRadio(0), 'sin búfer');
  assert.equal(textoRadio(1500), '1.5 km');
  // Excel: sin búfer no lleva la hoja «Obras cercanas»; con búfer sí.
  assert.ok(!hojasExcel('obra', [obra], f, sin, () => null, [], obras).some((h) => h.nombre === 'Obras cercanas'));
  assert.ok(hojasExcel('obra', [obra], f, OPCIONES_INICIALES, () => null, [], obras).some((h) => h.nombre === 'Obras cercanas'));
});

test('número dentro del grupo (23 nov 2026): 1, 2, 3… en cada grupo, a un lado del «#», en el listado y en el Excel', () => {
  const f = filtroInicial(obras, 'ciudad');
  const del = obrasDeFicha('ciudad', obras, f);
  const ctx = contexto(del, f);
  const o = OPCIONES_INICIALES;
  assert.deepEqual(nivelesEfectivos(o.listado, ctx), ['programa']);
  const cols = columnasEfectivas(o, ctx);
  assert.equal(cols.indexOf('numeroGrupo'), cols.indexOf('numero') + 1);
  // Cada tabla (grupo) empieza en 1 y sigue de uno en uno; el «#» sigue corrido en todo el listado.
  const tablas = tablasListado(del, f, o);
  assert.ok(tablas.length > 1);
  const g = numerosEnGrupo(del, f, o), n = numerosListado(del, f, o);
  let corrido = 0;
  for (const t of tablas) t.forEach((x, i) => { assert.equal(g[x.id], i + 1); assert.equal(n[x.id], ++corrido); });
  assert.deepEqual(tablas.flat().map((x) => x.id), ordenListado(del, f, o).map((x) => x.id));
  // Dos niveles (alcaldía › programa): cuenta dentro del último.
  const o2 = { ...o, listado: { ...o.listado, agrupar: 'alcaldia-programa' as const } };
  for (const t of tablasListado(del, f, o2)) assert.equal(new Set(t.map((x) => x.programa)).size, 1);
  // Sin grupos no sale (sería igual al «#»); apagada en el paso 3, tampoco.
  assert.ok(!columnasEfectivas({ ...o, listado: { ...o.listado, agrupar: 'ninguno' } }, ctx).includes('numeroGrupo'));
  assert.ok(!columnasEfectivas({ ...o, listado: { ...o.listado, columnas: { ...o.listado.columnas, numeroGrupo: false } } }, ctx).includes('numeroGrupo'));
  // Excel: «# en programa» a un lado del «#», con los mismos números.
  const hoja = hojasExcel('ciudad', del, f, o, () => null)[1];
  const valor = (c: unknown) => (c && typeof c === 'object' && 'v' in c ? (c as { v: unknown }).v : c);
  const enc = hoja.filas[0].map(valor);
  assert.deepEqual(enc.slice(0, 3), ['CONS', '#', 'Obra']);
  ordenListado(del, f, o).forEach((x, k) => assert.equal(hoja.filas[k + 1][1], g[x.id]));
  assert.ok(hoja.filas.every((r) => r.length === enc.length));
  assert.equal(hojasExcel('ciudad', del, f, { ...o, listado: { ...o.listado, agrupar: 'ninguno' } }, () => null)[1].filas[0].map(valor).indexOf('#'), -1);
});

test('obras adicionales (23 nov 2026): solo las del análisis; arrancan apagadas y se prenden sin sumarse', () => {
  // La alcaldía con más «Otras acciones».
  const cuenta = new Map<string, number>();
  for (const x of obras) if (esOtraAccion(x)) for (const a of x.alcaldias) cuenta.set(a, (cuenta.get(a) ?? 0) + 1);
  const [alc] = [...cuenta].sort((p, q) => q[1] - p[1])[0];
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: alc });
  const antes = obrasDeFicha('alcaldia', obras, f);
  assert.ok(!antes.some(esOtraAccion), 'arrancan apagadas');
  // Las del análisis: las «Otras acciones» que tocan la alcaldía (y pasan los demás filtros).
  const adicionales = obras.filter((x) => esOtraAccion(x) && pasa(x, { ...f, quitadas: [] }, 'programas'));
  assert.equal(adicionales.length, cuenta.get(alc));
  assert.ok(adicionales.every((x) => x.alcaldias.includes(alc)));
  // Prendidas: entran todas las del análisis y ninguna de otra alcaldía; lo demás no cambia.
  const otras = new Set(obras.filter(esOtraAccion).map((x) => x.programa));
  const prendidas = { ...f, programasFuera: f.programasFuera.filter((p) => !otras.has(p)) };
  const despues = obrasDeFicha('alcaldia', obras, prendidas);
  assert.deepEqual(despues.filter(esOtraAccion).map((x) => x.id).sort(), adicionales.map((x) => x.id).sort());
  assert.equal(despues.filter((x) => !esOtraAccion(x)).length, antes.length);
  // Con una Dirección General elegida, solo las de esa DG.
  const dg = adicionales[0].dg!;
  const conDg = obras.filter((x) => esOtraAccion(x) && pasa(x, { ...prendidas, dgs: [dg], quitadas: [] }, 'programas'));
  assert.ok(conDg.length > 0 && conDg.every((x) => x.dg === dg && x.alcaldias.includes(alc)));
  // No se suman: la frase las dice aparte.
  // Prendidas (26 nov 2026): no entran al total; sin el texto «(no se suman)»; las que tienen DG, en su renglón de DG.
  const fr = frase('alcaldia', despues, prendidas, false, 0);
  assert.ok(!/no se suman/.test(fr) && fr.includes(`${antes.length.toLocaleString('es-MX')} obras`) && fr.includes(`+ ${adicionales.length} obras adicionales`), fr);
  const resumen = hojasExcel('alcaldia', despues, prendidas, OPCIONES_INICIALES, () => null)[0].filas;
  const val = (c: unknown) => (c && typeof c === 'object' && 'v' in c ? (c as { v: unknown }).v : c);
  assert.ok(!resumen.flat().some((c) => /no se suman|sin otras acciones/.test(String(val(c)))));
  const cabDg = resumen.find((r) => val(r[0]) === 'Dirección General')!;
  assert.equal(val(cabDg[cabDg.length - 1]), 'Obras adicionales');
});

test('ficha por cuadrante (26 nov 2026): cada obra en los cuadrantes que toca su trazo, solo de su alcaldía', async () => {
  const { prepararCuadrantes, conSectores } = await import('../../src/obras/creador/sectores');
  const { sectoresDe, SIN_SECTOR } = await import('../../src/obras/creador/opciones');
  const capa = JSON.parse(readFileSync(new URL('../../public/capas/sectores/cuadrantes.geojson', import.meta.url), 'utf8'));
  const cuad = prepararCuadrantes(capa.features);
  assert.equal(cuad.length, 847);
  assert.equal(new Set(cuad.map((c) => c.properties.clave)).size, 847);
  const t0 = Date.now();
  const con = conSectores(obras, geometrias, cuad);
  const ms = Date.now() - t0;
  assert.ok(ms < 20000, `tarda ${ms} ms`);
  // Solo sectores de la alcaldía de la obra; sin ubicación, sin sector.
  const alcDe = new Map(cuad.map((c) => [c.properties.ut, c.properties.alcaldia]));
  for (const o of con) for (const s of o.sectores ?? []) assert.ok(o.alcaldias.includes(alcDe.get(s)!), `${o.titulo}: ${s}`);
  assert.ok(con.filter((o) => !o.coordenadas && !geometrias.get(o.id)).every((o) => o.sectores === null));
  const ubicadas = con.filter((o) => o.coordenadas);
  const sinSector = ubicadas.filter((o) => !o.sectores?.length);
  console.log(`# sectores: ${ms} ms · ${ubicadas.length} obras con ubicación · ${sinSector.length} sin sector (caen fuera de los cuadrantes de su alcaldía)`);
  assert.ok(sinSector.length / ubicadas.length < 0.05);
  // Tipo «sector»: primero la alcaldía, luego los sectores; la ficha trae solo las obras de los sectores elegidos.
  assert.match(faltaElegir('sector', filtroInicial(con, 'sector'), programas)!, /primero la alcaldía/);
  const f = filtroInicial(con, 'sector', { alcaldia: 'Coyoacán' });
  assert.match(faltaElegir('sector', f, programas)!, /cuadrantes/);
  const capaMap = new Map(cuad.filter((c) => c.properties.alcaldia === 'Coyoacán').map((c) => [c.properties.clave, c.properties.alcaldia] as [string, string]));
  const lista = territoriosDisponibles(con, f, 'sectores', capaMap).filter((c) => c.clave !== SIN_SECTOR);
  assert.ok(lista.length > 0 && lista.length <= 74 && lista.every((c) => c.alcaldia === 'Coyoacán'));
  const s = lista[0];
  const fs = { ...f, sectores: [s.clave] };
  const del = obrasDeFicha('sector', con, fs);
  assert.equal(del.length, s.n);
  assert.ok(del.every((o) => sectoresDe(o).some((c) => c.clave === s.clave)));
  assert.match(frase('sector', del, fs, false), new RegExp(`ficha del ${s.nombre}`));
  assert.match(s.nombre, / · Cuadrante \d+-\d+$/);
  assert.ok(hojasExcel('sector', del, fs, OPCIONES_INICIALES, () => null)[0].filas.some((r) => r[0] === 'Cuadrantes (por ubicación)'));
  // Antes de calcular los sectores, no se suelta lo elegido.
  assert.deepEqual(soltarColonias(obras, fs).sectores, [s.clave]);
  // Mapa del reporte (26 nov 2026): con varios cuadrantes vecinos solo se dibuja el borde exterior, sin las líneas entre ellos.
  const { bordeExterior } = await import('../../src/obras/creador/sectores');
  const lados = (fs2: typeof cuad) => fs2.flatMap((c) => c.geometry.coordinates.flat()).reduce((n, r) => n + r.length - 1, 0);
  const vecinos = cuad.filter((c) => c.properties.alcaldia === 'Coyoacán');
  const borde = bordeExterior(vecinos).geometry as GeoJSON.MultiLineString;
  assert.ok(borde.coordinates.length > 0 && borde.coordinates.length < lados(vecinos) * 0.8, `${borde.coordinates.length} de ${lados(vecinos)}`);
  assert.equal((bordeExterior([vecinos[0]]).geometry as GeoJSON.MultiLineString).coordinates.length, new Set(vecinos[0].geometry.coordinates.flat().flatMap((r) => r.slice(0, -1).map((p, i) => [p, r[i + 1]].map(String).sort().join('|')))).size);
});

test('Proyecto de SIPRO (30 nov / 7 dic 2026): agrega fase y avance, pero ya no cambia el estatus (lo da SICOPS)', async () => {
  const { conEnProyecto, ordenEstatus } = await import('../../src/obras/creador/enProyecto');
  const sipro = JSON.parse(readFileSync(new URL('../../src/obras/creador/sipro_proyectos.json', import.meta.url), 'utf8'));
  const claves = new Set<string>(sipro.seguras.map((x: { clave: string }) => x.clave));
  assert.equal(claves.size, sipro.seguras.length);
  const r = conEnProyecto(obras);
  assert.equal(r.length, obras.length);
  r.forEach((x, i) => { assert.equal(x.etapa, obras[i].etapa, 'el estatus es el de SICOPS'); assert.equal(x.avance, obras[i].avance); if (!x.sipro) assert.equal(x, obras[i]); });
  // «En proyecto» y «En planeación» solo se listan si hay obras así.
  const sinProyecto = obras.filter((x) => x.etapa !== 'proyecto' && x.etapa !== 'planeacion');
  assert.deepEqual(ordenEstatus(sinProyecto), ['inaugurada', 'terminada', 'obra']);
  assert.ok(ordenEstatus(obras).includes('proyecto'));
  // Fase «Proyecto ejecutivo» a mano en lo que ya está en obra (capturado distinto de SIN INICIAR).
  r.forEach((x) => {
    const yaEnObra = ['obra', 'terminada', 'inaugurada'].includes(x.etapa ?? '') && !/^sin iniciar$/i.test(x.estatusCapturado?.texto ?? x.estatus ?? '');
    if (x.sipro && yaEnObra) assert.equal(x.sipro.fase, 'Proyecto ejecutivo');
    if (x.sipro && claves.has((x.clave ?? '').trim()) && !yaEnObra) { assert.ok(x.sipro.proyecto && x.sipro.estatus === 'Activo' && x.sipro.fase); assert.ok(x.sipro.avance! >= 0 && x.sipro.avance! <= 100); }
  });
  // Excel: columnas del proyecto y estatus ejecutivo + capturado.
  const f = { ...filtroInicial(r, 'programa', { programas: ['utopias', 'cuidados'] }) };
  const lista = obrasDeFicha('programa', r, f);
  const texto = JSON.stringify(hojasExcel('programa', lista, f, OPCIONES_INICIALES, () => null, [], r));
  assert.match(texto, /Avance del proyecto/);
  assert.match(texto, /En proyecto/);
  assert.match(texto, /Estatus capturado en SICOPS/);
  // «Sin iniciar» / «En proceso» solo pueden salir en la columna de lo capturado, nunca en «Estatus».
  const obrasXl = hojasExcel('programa', lista, f, OPCIONES_INICIALES, () => null, [], r).find((h) => h.nombre === 'Obras')!.filas;
  const iE = (obrasXl[0] as { v: string }[]).findIndex((c) => c.v === 'Estatus');
  assert.ok(obrasXl.slice(1).every((x) => !['Sin iniciar', 'En proceso'].includes(x[iE] as string)));
  assert.ok(obrasXl.slice(1).some((x) => x[iE] === 'En proyecto'));
  assert.doesNotMatch(JSON.stringify(hojasExcel('programa', obrasDeFicha('programa', r, filtroInicial(r, 'programa', { programas: ['repavimentacion'] })), filtroInicial(r, 'programa', { programas: ['repavimentacion'] }), OPCIONES_INICIALES, () => null, [], r)), /SIPRO/);
});

test('estatus de SICOPS en el creador (7 dic 2026): filtro, agrupado, Excel y reporte guardado', () => {
  const f = filtroInicial(obras, 'ciudad');
  const lista = obrasDeFicha('ciudad', obras, f);
  // Cada obra cuenta una sola vez: la suma por estatus + sin clasificar = total.
  const por = (e: Etapa) => obrasDeFicha('ciudad', obras, { ...f, etapas: [e] }).length;
  const sin = lista.filter((x) => !x.etapa).length;
  assert.equal(ETAPAS.reduce((t, e) => t + por(e.id), 0) + sin, lista.length);
  // Excel: «Inaugurada / Entregada» y «Terminada» por separado; «Sin inicio físico» solo en «En obra».
  const hojas = hojasExcel('ciudad', lista, f, OPCIONES_INICIALES, () => null, [], obras);
  const filas = hojas.find((h) => h.nombre === 'Obras')!.filas;
  const enc = (filas[0] as { v: string }[]).map((c) => c.v);
  const col = (n: string) => enc.indexOf(n);
  const valor = (fila: unknown[], n: string) => fila[col(n)] as string;
  assert.ok(col('Estatus') > 0 && col('Sin inicio físico') === col('Estatus') + 1 && col('Estatus capturado en SICOPS') === col('Estatus') + 2);
  const cuerpo = filas.slice(1);
  const nombres = new Set(cuerpo.map((x) => valor(x, 'Estatus')));
  for (const n of nombres) assert.ok(['En planeación', 'En proyecto', 'En obra', 'Terminada', 'Inaugurada / Entregada', 'Sin clasificar'].includes(n), n);
  for (const x of cuerpo) if (valor(x, 'Estatus') !== 'En obra') assert.equal(valor(x, 'Sin inicio físico'), '');
  assert.equal(cuerpo.filter((x) => valor(x, 'Estatus') === 'Terminada').length, lista.filter((x) => x.etapa === 'terminada').length);
  assert.equal(cuerpo.filter((x) => valor(x, 'Estatus') === 'Inaugurada / Entregada').length, lista.filter((x) => x.etapa === 'inaugurada').length);
  // Reporte guardado antes del 7 dic con «Sin iniciar»: abre sin ese filtro (no se traduce a «En obra»).
  const viejo = JSON.parse(reporteAArchivo('ciudad', 'personalizado', f, OPCIONES_INICIALES));
  viejo.filtro.etapas = ['sin_iniciar', 'terminada'];
  assert.deepEqual(leerReporteGuardado(JSON.stringify(viejo), obras)!.filtro.etapas, ['terminada']);
});

test('Yólotl en el reporte (30 nov 2026): pueblo antes del nombre y solo la UT del polígono', async () => {
  const { conPueblo } = await import('../../src/obras/yolotl');
  const r = conPueblo(obras);
  const topilejo = r.filter((x) => /TOPILEJO/.test(x.pueblo?.nombre ?? ''));
  assert.equal(topilejo.length, 7);
  for (const x of topilejo) { assert.match(x.titulo, /^San Miguel Topilejo/); assert.equal(x.colonia, x.coloniaRegistrada); assert.doesNotMatch(x.colonia!, / y \d+ más/); }
  assert.equal(topilejo.filter((x) => x.titulo === 'San Miguel Topilejo (Pblo)').length, 1);
  assert.ok(topilejo.some((x) => x.titulo === 'San Miguel Topilejo - El Arenal' && x.colonia === 'El Arenal'));
  assert.ok(r.filter((x) => /PEDREGAL/.test(x.pueblo?.nombre ?? '')).every((x) => !x.titulo.includes(' - ')));
  r.forEach((x, i) => { assert.deepEqual(x.uts, obras[i].uts); if (!x.pueblo || x.pueblo.uts < 2) assert.equal(x, obras[i]); });
});

test('comentarios de obras (30 nov 2026): solo los visibles salen, y se guardan con el reporte', async () => {
  const { comentarioDe } = await import('../../src/obras/creador/opciones');
  const f = filtroInicial(obras, 'programa', { programas: ['comunidad'] });
  const lista = obrasDeFicha('programa', obras, f);
  const [x, y] = lista;
  const o = { ...OPCIONES_INICIALES, comentarios: { activo: true, obras: { [x.id]: { texto: 'Comentario de prueba A', visible: true }, [y.id]: { texto: 'Comentario de prueba B', visible: false } }, programas: {} } };
  assert.equal(comentarioDe(o, x.id), 'Comentario de prueba A');
  assert.equal(comentarioDe(o, y.id), null);
  const texto = JSON.stringify(hojasExcel('programa', lista, f, o, () => null, [], obras));
  assert.match(texto, /Comentario de prueba A/);
  assert.doesNotMatch(texto, /Comentario de prueba B/);
  assert.equal(comentarioDe({ ...o, comentarios: { ...o.comentarios, activo: false } }, x.id), null);
  assert.deepEqual(leerReporteGuardado(reporteAArchivo('programa', 'personalizado', f, o), obras)!.o.comentarios, o.comentarios);
  assert.deepEqual(leerReporteGuardado(reporteAArchivo('programa', 'personalizado', f, { ...o, comentarios: undefined as never }), obras)!.o.comentarios, { activo: false, obras: {}, programas: {} });
});

test('comentarios de la base (30 nov 2026): por clave, una vez por pueblo, y salen solo si se marcan', async () => {
  const { comentarioDe, comentariosPorObra, conComentariosBase } = await import('../../src/obras/creador/opciones');
  const top = obras.filter((x) => /TOPILEJO/.test(x.pueblo?.nombre ?? ''));
  const una = obras.find((x) => x.programa === 'comunidad')!;
  const base = comentariosPorObra(obras, [{ clave: una.clave!, texto: ' Texto de la base ' }, { clave: top[0].clave!, texto: 'Del pueblo' }]);
  assert.equal(base[una.id], 'Texto de la base');
  assert.equal(top.filter((x) => base[x.id]).length, 1);
  assert.equal(top.find((x) => base[x.id])!.nombre, 'SAN MIGUEL TOPILEJO (PBLO)');
  const sale = (c: { activo: boolean; obras: typeof OPCIONES_INICIALES.comentarios.obras }) => comentarioDe({ comentarios: conComentariosBase({ ...c, programas: {} }, base) }, una.id);
  assert.equal(sale({ activo: true, obras: {} }), null);
  assert.equal(sale({ activo: true, obras: { [una.id]: { texto: '', visible: true } } }), 'Texto de la base');
  assert.equal(sale({ activo: true, obras: { [una.id]: { texto: 'Otro', visible: true } } }), 'Otro');
  assert.equal(sale({ activo: false, obras: { [una.id]: { texto: '', visible: true } } }), null);
});

test('comentarios por programa (1 dic 2026): se ubican en su programa, se editan y salen solo los marcados', async () => {
  const { comentariosDe, comentariosPorPrograma, conComentariosBase, propioDe } = await import('../../src/obras/creador/opciones');
  const esc = obras.filter((x) => x.programa === 'escuela').slice(0, 3), com = obras.find((x) => x.programa === 'comunidad')!;
  const c = (id: string, programaId: number, clave: string | null = null) => ({ id, programaId, semana: '2026-11-16', dg: 'ILIFE', texto: `texto ${id}`, clave });
  const l = comentariosPorPrograma(obras, { programas: [c('1', 68), c('2', 68), c('3', 12, com.clave!.trim()), c('4', 999)], claves: { 68: esc.map((x) => x.clave!.trim()), 999: ['NO_EXISTE'] } });
  assert.deepEqual(l.map((x) => [x.id, x.programa]), [['1', 'escuela'], ['2', 'escuela']], 'el de obra va con su obra; sin obras en el visor, no sale');
  const de = (programas: Record<string, { texto: string; visible: boolean }>, activo = true) => comentariosDe({ comentarios: conComentariosBase({ activo, obras: {}, programas }, {}, l) }, 'escuela').map((x) => x.texto);
  assert.deepEqual(de({}), []);
  assert.deepEqual(de({ 1: { texto: '', visible: true } }), ['texto 1']);
  assert.deepEqual(de({ 1: { texto: 'cambiado', visible: true }, 2: { texto: 'x', visible: false }, [propioDe('escuela')]: { texto: 'agregado', visible: true } }), ['cambiado', 'agregado']);
  assert.deepEqual(de({ 1: { texto: '', visible: true } }, false), []);
  const f = filtroInicial(obras, 'programa', { programas: ['escuela'] });
  const o = { ...OPCIONES_INICIALES, comentarios: { activo: true, obras: {}, programas: { 1: { texto: '', visible: true } } } };
  const hojas = hojasExcel('programa', esc, f, { ...o, comentarios: conComentariosBase(o.comentarios, {}, l) }, () => null, [], obras);
  assert.match(JSON.stringify(hojas.find((h) => h.nombre === 'Comentarios')), /texto 1/);
  assert.deepEqual(leerReporteGuardado(reporteAArchivo('programa', 'personalizado', f, o), obras)!.o.comentarios, o.comentarios);
});

test('comentarios ligados a su obra por nombre (1 dic 2026)', async () => {
  const { ligarComentario } = await import('../../src/obras/creador/ligarComentario');
  const { comentarioDe, comentariosDe, conComentariosBase } = await import('../../src/obras/creador/opciones');
  const esc = obras.filter((x) => x.programa === 'escuela');
  const l = (t: string) => ligarComentario(t, 'ILIFE', esc);
  const nombre = (id: string | null) => esc.find((x) => x.id === id)?.nombre;
  assert.equal(nombre(l('GAMBIA. El día miércoles se termina').obra), 'GAMBIA');
  assert.match(nombre(l('CENTRO DE ATENCIÓN MÚLTIPLE NO, 97.  El día').obra)!, /97/);
  assert.match(nombre(l('PROF. ALFREDO BASURTO GARCIA.  No hay personal').obra)!, /ALFREDO BASURTO/);
  assert.equal(esc.find((x) => x.id === l('REVOLUCIÓN 09DPR1319Q La escalera').obra)?.identificador, '09DPR1319Q');
  assert.equal(l('MANUEL CERVANTEZ IMAZ Falta colocación').tipo, 'parecida');
  assert.equal(l('RAMÓN LÓPEZ VELARDE No tienen fecha').tipo, 'varias');
  assert.equal(l('RAMÓN LÓPEZ VELARDE No tienen fecha').obra, null);
  for (const t of ['La empresa constructora esta pendiente', 'El aula mixtli lleva un 75%', 'PRUEBA 1', 'Gambia está bien', 'GERTRUDIS BOCANEGRA No se tienen']) assert.equal(l(t).obra, null, t);
  // Ligado: sale en su obra, no bajo el programa; «ninguna»: al revés.
  const liga = l('GAMBIA. texto'), x = { id: '9', programa: 'escuela', texto: 'GAMBIA. texto', dg: 'ILIFE', semana: '2026-11-16', liga };
  const con = (v: { texto: string; visible: boolean; obra?: string | null }) => ({ comentarios: conComentariosBase({ activo: true, obras: {}, programas: { 9: v } }, {}, [x]) });
  assert.match(comentarioDe(con({ texto: '', visible: true }), liga.obra!)!, /^GAMBIA\. texto \(ILIFE/);
  assert.equal(comentariosDe(con({ texto: '', visible: true }), 'escuela').length, 0);
  assert.equal(comentarioDe(con({ texto: '', visible: true, obra: null }), liga.obra!), null);
  assert.equal(comentariosDe(con({ texto: '', visible: true, obra: null }), 'escuela').length, 1);
  assert.equal(comentarioDe(con({ texto: '', visible: false }), liga.obra!), null);
});

test('«Proyecto» se prende y apaga (1 dic 2026): fase y avance', async () => {
  const { conEnProyecto } = await import('../../src/obras/creador/enProyecto');
  const con = conEnProyecto(obras);
  const f = filtroInicial(con, 'programa', { programas: ['utopias'] }), lista = obrasDeFicha('programa', con, f);
  const o = (c: Partial<OpcionesReporte['listado']['columnas']>) => ({ ...OPCIONES_INICIALES, listado: { ...OPCIONES_INICIALES.listado, columnas: { ...OPCIONES_INICIALES.listado.columnas, ...c } } });
  const cols = (x: OpcionesReporte) => columnasEfectivas(x, contexto(lista, f));
  assert.ok(cols(o({})).includes('fase') && cols(o({})).includes('avanceProyecto'));
  assert.ok(!cols(o({ fase: false })).includes('fase') && cols(o({ fase: false })).includes('avanceProyecto'));
  assert.ok(!cols(o({ fase: false, avanceProyecto: false })).some((c) => c === 'fase' || c === 'avanceProyecto'));
  const g = filtroInicial(con, 'programa', { programas: ['repavimentacion'] });
  assert.ok(!columnasEfectivas(o({}), contexto(obrasDeFicha('programa', con, g), g)).includes('fase'), 'sin proyectos no sale');
  const enc = (x: OpcionesReporte) => JSON.stringify(hojasExcel('programa', lista, f, x, () => null, [], con).find((h) => h.nombre === 'Obras')!.filas[0]);
  assert.match(enc(o({})), /Fase del proyecto/);
  assert.doesNotMatch(enc(o({ fase: false })), /Fase del proyecto/);
  assert.doesNotMatch(enc(o({ fase: false, avanceProyecto: false })), /SIPRO|proyecto/i);
  // Se guarda con el reporte; uno viejo, sin estas opciones, abre con todo prendido.
  const guardado = { ...o({ fase: false }), listado: { ...o({ fase: false }).listado, enProyecto: false } };
  assert.equal(leerReporteGuardado(reporteAArchivo('programa', 'personalizado', f, guardado), con)!.o.listado.enProyecto, false);
  const { enProyecto: _a, enProyectoMapa: _b, ...viejo } = OPCIONES_INICIALES.listado;
  const abierto = leerReporteGuardado(reporteAArchivo('programa', 'personalizado', f, { ...OPCIONES_INICIALES, listado: viejo as never }), con)!.o.listado;
  assert.ok(abierto.enProyecto && abierto.enProyectoMapa);
});

test('SIPRO en vivo (7 dic 2026): parejas de SICOPS, avance de SIPRO, solo activos; sin avance, el corte fijo', async () => {
  const { conEnProyecto, ponerSiproVivo, fuenteSipro } = await import('../../src/obras/creador/enProyecto');
  const sipro = JSON.parse(readFileSync(new URL('../../src/obras/creador/sipro_proyectos.json', import.meta.url), 'utf8'));
  const CA = 'PLATSOBSE_DGSUS_CONSTRUCCION_UTOPIAS_CENTRAL_ABASTO';
  const obra = (clave: string) => ({ id: clave, clave, nombre: clave, programa: 'utopias', etapa: 'proyecto', estatus: 'SIN INICIAR' }) as never;
  const manual = sipro.seguras.find((x: { idSipro: number }) => x.idSipro === 60);
  assert.ok(manual, 'Casa 3Rs 60 sigue en el corte fijo');
  // Central de Abasto estaba «por confirmar»: el corte fijo no la aplica.
  assert.equal((conEnProyecto([obra(CA)])[0] as { sipro?: unknown }).sipro, undefined);
  // Con parejas de SICOPS y avance de SIPRO: sale con lo de SIPRO, la fase sin «Fase 3:».
  ponerSiproVivo({ corte: '2026-12-07 16:50', leidoSipro: null, parejas: [{ id: 18, clave: CA }, { id: 999, clave: 'OTRA' }],
    proyectos: [{ id: 18, proyecto: 'CENTRAL DE ABASTO', tipo: 'UTOPÍAS', estatus: 'activo', fase: 'Fase 3: Anteproyecto', avance: 14.3, mostrado: '14%', ultima: null },
      { id: 999, proyecto: 'EN PAUSA', tipo: 'UTOPÍAS', estatus: 'pausado', fase: 'Fase 1 Factibilidad', avance: 5, mostrado: null, ultima: null },
      { id: 60, proyecto: manual.proyecto, tipo: 'Casa de las 3Rs', estatus: 'activo', fase: 'Fase 4:Proyecto Ejecutivo', avance: 33.3, mostrado: '33%', ultima: null }] });
  const [ca, pausa, man] = conEnProyecto([obra(CA), obra('OTRA'), obra(manual.clave)]) as unknown as { etapa: string; sipro?: { fase: string; avance: number | null; estatus: string } }[];
  assert.deepEqual([ca.etapa, ca.sipro?.fase, ca.sipro?.avance, ca.sipro?.estatus], ['proyecto', 'Anteproyecto', 14.3, 'Activo']);
  assert.equal(pausa.sipro, undefined, 'en pausa no entra');
  assert.deepEqual([man.etapa, man.sipro?.fase, man.sipro?.avance], ['proyecto', 'Proyecto Ejecutivo', 33.3], 'la Casa 3Rs que SICOPS no confirma sigue, con su avance vivo');
  assert.equal(fuenteSipro().vivo, true);
  // Solo parejas (SIPRO aún sin clave): avance del corte fijo; Central de Abasto ya sale.
  ponerSiproVivo({ corte: null, leidoSipro: null, parejas: [{ id: 18, clave: CA }], proyectos: [] });
  const fija = sipro.porConfirmar.find((x: { idSipro: number }) => x.idSipro === 18);
  assert.equal((conEnProyecto([obra(CA)])[0] as unknown as { sipro?: { avance: number } }).sipro?.avance, fija.avance);
  assert.equal(fuenteSipro().vivo, false);
});

test('datos del reporte en JSON y GeoJSON (7 dic 2026): mismas obras y orden que el listado, solo los campos elegidos', async () => {
  const { datosReporte, jsonReporte, geojsonReporte } = await import('../../src/obras/creador/exportar');
  const f = filtroInicial(obras, 'alcaldia', { alcaldia: 'Iztapalapa' });
  const lista = obrasDeFicha('alcaldia', obras, f);
  const meta = { titulo: 'Iztapalapa', ficha: 'Ficha de alcaldía', fecha: '7 de diciembre de 2026', criterios: 'prueba' };
  // Con las opciones de inicio: sin montos ni clave (no están elegidos).
  const d = datosReporte(lista, f, OPCIONES_INICIALES);
  assert.equal(d.filas.length, lista.length);
  assert.deepEqual(d.filas.map((x) => x.Obra), ordenListado(lista, f, OPCIONES_INICIALES).map((x) => x.titulo));
  assert.ok(d.campos.includes('Obra') && d.campos.includes('Estatus') && d.campos.includes('Estatus capturado en SICOPS'));
  assert.ok(!d.campos.some((c) => /Monto|Clave/.test(c)), d.campos.join(', '));
  for (const fila of d.filas) assert.deepEqual(Object.keys(fila), d.campos, 'tabular: mismos campos en todos los renglones');
  // 9 dic 2026: eje de cada obra, junto al programa.
  assert.deepEqual(d.campos.slice(d.campos.indexOf('Eje'), d.campos.indexOf('Programa') + 1), ['Eje', 'Programa']);
  assert.ok(d.filas.every((x) => /^Eje \d · /.test(String(x.Eje)) || x.Eje === 'Otras obras'));
  assert.ok(new Set(d.filas.map((x) => x.Eje)).size > 1, 'varios ejes');
  // Columnas apagadas no salen; con montos y clave, sí.
  const o = { ...OPCIONES_INICIALES, conMontos: true, listado: { ...OPCIONES_INICIALES.listado, columnas: { ...OPCIONES_INICIALES.listado.columnas, estatus: false, clave: true, monto: true } } };
  const d2 = datosReporte(lista, f, o);
  assert.ok(!d2.campos.includes('Estatus') && d2.campos.includes('Clave') && d2.campos.some((c) => c.startsWith('Monto')));
  const m = montosDelReporte(lista, {}, undefined);
  const campoMonto = d2.campos.find((c) => c.startsWith('Monto'))!;
  assert.equal(d2.filas.reduce((t, x) => t + (Number(x[campoMonto]) || 0), 0).toFixed(2), sumaMontos(lista, m.de).total.toFixed(2));
  // JSON: metadatos + tabla.
  const j = JSON.parse(jsonReporte(d, meta));
  assert.equal(j.reporte.obras, lista.length);
  assert.deepEqual(j.reporte.campos, d.campos);
  // GeoJSON: una Feature por obra, con su trazo; las sin ubicación con geometry null.
  const g = JSON.parse(geojsonReporte(d, ordenListado(lista, f, OPCIONES_INICIALES), geometrias, meta));
  assert.equal(g.type, 'FeatureCollection');
  assert.equal(g.features.length, lista.length);
  assert.ok(g.features.filter((x: { geometry: unknown }) => x.geometry).length > lista.length * 0.9);
  assert.equal(g.reporte.sinUbicacion, g.features.filter((x: { geometry: unknown }) => !x.geometry).length);
  assert.ok(g.features.some((x: { geometry: { type: string } | null }) => x.geometry && x.geometry.type !== 'Point'), 'líneas y polígonos con su trazo');
  assert.deepEqual(g.features[0].properties, d.filas[0]);
});

test('obras sin alcances de obra (7 dic 2026): el filtro deja solo esas y se guarda con el reporte', () => {
  const f = filtroInicial(obras, 'ciudad');
  const todas = obrasDeFicha('ciudad', obras, f);
  const sin = obrasDeFicha('ciudad', obras, { ...f, sinAlcances: true });
  assert.ok(sin.length > 0 && sin.length < todas.length);
  assert.ok(sin.every((x) => !x.alcances.length));
  assert.equal(sin.length, todas.filter((x) => !x.alcances.length).length);
  assert.ok(pasa(todas.find((x) => x.alcances.length)!, { ...f, sinAlcances: true }, 'alcances'), 'el conteo del propio filtro lo ignora');
  assert.match(frase('ciudad', sin, { ...f, sinAlcances: true }, false), /solo obras sin alcances/);
  const guardado = reporteAArchivo('ciudad', 'personalizado', { ...f, sinAlcances: true }, OPCIONES_INICIALES);
  assert.equal(leerReporteGuardado(guardado, obras)!.filtro.sinAlcances, true);
  assert.equal(leerReporteGuardado(reporteAArchivo('ciudad', 'personalizado', f, OPCIONES_INICIALES), obras)!.filtro.sinAlcances, false);
});

test('monto: «Monto de la obra» (Repavimentación) cuenta como monto, va primero y conserva su nombre', () => {
  const x = obras.find((o) => o.programa === 'repavimentacion' && o.info.some((i) => /MONTO DE LA OBRA/i.test(i.indicador)))!;
  assert.ok(x, 'hay repavimentación con monto');
  const v = x.info.find((i) => /MONTO DE LA OBRA/i.test(i.indicador))!.valor;
  assert.equal(montoDe(x), v);
  assert.match(indicadoresDeObra(x)[0].indicador, /MONTO DE LA OBRA/i);
  assert.equal(indicadoresDeObra(x).length, x.info.length, 'no se pierde ningún indicador');
});

test('alcaldías que cruza una línea (14 dic 2026): todas en la columna, la del grupo primero, aun agrupado por alcaldía', () => {
  const f = { ...filtroInicial(obras, 'programa', { programas: ['repavimentacion'] }) };
  const l = obras.filter((o) => o.programa === 'repavimentacion'), x = l.find((o) => o.alcaldias.length > 2)!;
  assert.equal(alcaldiasQueToca(x, []), x.alcaldias.join(', '));
  const t = alcaldiasQueToca(x, [x.alcaldias[2]]);
  assert.ok(t.startsWith(x.alcaldias[2])); assert.equal(t.split(', ').length, x.alcaldias.length);
  assert.ok(!alcaldiaEnTodas(OPCIONES_INICIALES, contexto(l, f)), 'un solo programa se agrupa por alcaldía');
  assert.ok(columnasEfectivas(OPCIONES_INICIALES, contexto(l, f)).includes('alcaldia'));
  assert.ok(!columnasEfectivas(OPCIONES_INICIALES, contexto(l.filter((o) => o.alcaldias.length < 2), f)).includes('alcaldia'));
});
