import { readFileSync } from 'node:fs';
// npm run obras:test — modelo y datos EN VIVO del API (server/, que lee reportes_ps).
// Con el API corriendo (npm run api); otra URL: OBRAS_API=https://…/obras npm run obras:test

import assert from 'node:assert/strict';
import test from 'node:test';
import { ETAPAS, SIN_CLASIFICAR, textoEstatus, textoCapturado, etiquetaCapturado, calcularPorDefinir, SUMAR_POR_DEFINIR, PROGRAMAS, alcaldiaOficial, alcaldiasDe, etapaDe, leerObras, pasaFiltro, porAlcaldia, porPrograma, programaDe, EJES, lugarDe, porEje, porDefinir, esOtraAccion, porDg, normalizarFiltro, type Etapa } from '../../src/obras/modelo';

/** Programa sin el sufijo «-sin-eje» (26 nov 2026: obras sin clave_eje, fuera de los ejes pero del mismo programa). */
const familia = (o: { programa: string; origen?: string }) => o.origen ?? o.programa.replace(/-sin-eje$/, '');

test('alcaldías y etapas', () => {
  assert.equal(alcaldiaOficial('GUATAVO A. MADERO'), 'Gustavo A. Madero');
  assert.deepEqual(alcaldiasDe('XOCHIMILCO, TLAHUAC'), ['Xochimilco', 'Tláhuac']);
  // Estatus de SICOPS (7 dic 2026): la página no clasifica, solo acepta las claves que manda la API.
  for (const e of ['planeacion', 'proyecto', 'obra', 'terminada', 'inaugurada']) assert.equal(etapaDe(e), e);
  // Lo capturado (TERMINADA, SIN INICIAR…), lo del modelo anterior, «cancelada» y lo ausente no se traducen: sin clasificar.
  for (const e of ['TERMINADA', 'SIN INICIAR', 'EN PROCESO', 'en_proceso', 'sin_iniciar', 'en_proyecto', 'cancelada', '', null, undefined, 3]) assert.equal(etapaDe(e), null, String(e));
});

test('programas conocidos: construir o captar agua en mercados no es darles mantenimiento', () => {
  assert.equal(programaDe('123 POR MI ESCUELA RENOVAR PARA TRANSFORMAR'), 'escuela');
  assert.equal(programaDe('MANTENIMIENTO A LOS MERCADOS PUBLICOS'), 'mercados');
  assert.equal(programaDe('CONSTRUCCION DE MERCADOS PUBLICOS'), null);
});

const API = process.env.OBRAS_API ?? 'http://127.0.0.1:3051/api/obras';
const fc = await (await fetch(API)).json();
const { obras, geometrias, estatusSicops: estatusApi } = leerObras(fc);

test('datos: una obra por fila de reportes_ps, con id estable (clave_unica)', () => {
  assert.ok(obras.length > 2000, `obras: ${obras.length}`);
  assert.equal(new Set(obras.map((o) => o.id)).size, obras.length);
  // El id es la clave única (solo si dos obras la comparten se le agrega la fuente): nunca obras.id de reportes_ps.
  for (const o of obras) assert.ok(o.id === o.clave || o.id.startsWith(`${o.clave}~`), o.id);
  assert.ok(obras.some((o) => o.fuente === 'sig_sobse') && obras.some((o) => o.fuente === 'ps_sicops_final'));
  assert.ok(!obras.some((o) => /CANCELAD/.test(o.estatus ?? '')), 'sin canceladas');
  assert.ok(!obras.some((o) => o.programa === 'sin-programa'), 'toda obra con programa');
  assert.equal(obras.filter((o) => o.programa === 'balon-vuelve-al-barrio').length, 316);
  // Fotos: URL absolutas del backend de SICOPS.
  for (const o of obras) for (const f of o.fotos) assert.match(f, /^https:\/\//);
});

test('datos: avance entre 0 y 100, con fecha que no pasa de hoy', () => {
  const hoy = new Date().toISOString().slice(0, 10);
  for (const o of obras) {
    if (o.avance != null) assert.ok(o.avance >= 0 && o.avance <= 100.01, `${o.nombre}: ${o.avance}`);
    if (o.avanceFecha) assert.ok(o.avanceFecha <= hoy, `${o.nombre}: ${o.avanceFecha}`);
  }
});

test('datos: programas con color y ubicación dentro de la CDMX', () => {
  assert.ok(PROGRAMAS.length > 13);
  for (const o of obras) assert.ok(PROGRAMAS.some((p) => p.id === o.programa), o.programa);
  for (const o of obras.filter((x) => x.coordenadas)) {
    const [x, y] = o.coordenadas!;
    assert.ok(x > -99.4 && x < -98.9 && y > 19 && y < 19.6, `${o.nombre} fuera de la CDMX`);
  }
  // Repavimentación se dibuja como calle. Tolerancia: errores de programa en reportes_ps
  // (p. ej. el mercado La Paz viene con programa_texto REPAVIMENTACION).
  const noLinea = obras.filter((o) => o.programa === 'repavimentacion' && !/Line/.test(geometrias.get(o.id)?.type ?? ''));
  assert.ok(noLinea.length <= 2, noLinea.map((o) => o.clave).join(', '));
});

test('filtros y agrupación', () => {
  const terminadas = obras.filter((o) => pasaFiltro(o, { etapas: ['terminada'], anios: [], programas: [] }));
  assert.ok(terminadas.length && terminadas.every((o) => o.etapa === 'terminada'));
  const doble = obras.find((o) => o.alcaldias.length > 1);
  if (doble) for (const a of doble.alcaldias) assert.ok(porAlcaldia(obras).find((g) => g.alcaldia === a)!.obras.includes(doble));
  assert.equal(porPrograma(obras).reduce((t, g) => t + g.obras.length, 0), obras.length);
});

test('colores: los de estatus (verde, amarillo, rojo, azul) no se usan para programas', () => {
  const tono = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    if (d < 0.12) return null; // gris: no tiene tono
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return (h * 60 + 360) % 360;
  };
  // Los ejes llevan los colores del índice del informe (decisión del usuario, 10 nov 2026), aunque el 3 y el 4 caigan
  // en azul y verde: el estatus tiene su propio modo del mapa. Los programas siguen sin usar los tonos del estatus.
  for (const p of PROGRAMAS) {
    const h = tono(p.color);
    if (h === null) continue;
    // Prohibidos: rojo (<12 o >348), amarillo (40–70), verde (75–165), azul (190–245).
    const prohibido = h < 12 || h > 348 || (h >= 40 && h <= 70) || (h >= 75 && h <= 165) || (h >= 190 && h <= 245);
    assert.ok(!prohibido, `${p.nombre}: ${p.color} (tono ${Math.round(h)}°)`);
  }
});

test('índice del informe: cada programa en su eje (tabla del área, 26 nov 2026), en orden', () => {
  // La API manda el eje de cada programa (server/eje_programas.csv); los apartados 1.1…5.5 ya no se usan.
  assert.equal(lugarDe('escuela').eje?.n, 4);
  assert.equal(lugarDe('modulos').eje?.n, 4);
  assert.equal(lugarDe('peatonales').eje?.n, 2);
  assert.equal(lugarDe('vehiculares').eje?.n, 2);
  assert.equal(lugarDe('mercados').eje?.n, 3);
  assert.equal(lugarDe('cuidados').eje?.n, 1);
  assert.equal(lugarDe('albergues').eje?.n, 1);
  assert.equal(lugarDe('repavimentacion').eje?.n, 7);
  assert.equal(PROGRAMAS.find((p) => p.id === 'mercados')?.nombre, 'Rehabilitación e impulso a los mercados públicos');
  const grupos = porEje(porPrograma(obras));
  // Ejes en orden 1…7 y al final las obras fuera del índice; ningún eje se repite.
  const ns = grupos.map((g) => g.eje?.n ?? 99);
  assert.deepEqual(ns, [...ns].sort((a, b) => a - b));
  assert.equal(new Set(ns).size, ns.length);
  assert.equal(grupos.reduce((t, g) => t + g.grupos.reduce((u, x) => u + x.obras.length, 0), 0), obras.length);
});

test('índice: «El balón vuelve al barrio» son las 316 canchas del eje 5', () => {
  assert.equal(lugarDe('balon-vuelve-al-barrio').eje?.n, 5);
  assert.equal(obras.filter((o) => o.programa === 'balon-vuelve-al-barrio').length, 316);
  for (const id of ['utopias', 'cablebus', 'trolebus-ruta-14', 'modernizacion-tren-ligero', 'cetram', 'centro-resguardo-temporal', 'inmueble-cuidados-para-bienestar-animal', 'iluminacion-calles-centro-historico', 'iluminacion-artistica-edificios-centro-historico', 'ciclovia-gran-tenochtitlan'])
    assert.ok(obras.some((o) => familia(o) === id), `sin obras del programa ${id}`);
});

test('avance: toda obra terminada o inaugurada está al 100 %', () => {
  // Salvo seguimiento activo en SICOPS (inaugurada con avance < 100 %: la inauguración no cierra el seguimiento físico).
  for (const o of obras) if ((o.etapa === 'terminada' || o.etapa === 'inaugurada') && !o.seguimientoActivo) assert.equal(o.avance, 100, `${o.nombre} (${o.estatus})`);
  // Lo que traía reportes_ps se conserva sin tocar en avanceBase.
  for (const o of obras.filter((x) => x.avancePorEstatus)) assert.ok(o.avanceBase === null || o.avanceBase < 100, o.nombre);
});

test('ficha: alcances e información general de reportes_ps (sin ceros)', () => {
  assert.ok(obras.filter((o) => o.alcances.length).length > 1000, 'obras con alcances');
  assert.ok(obras.filter((o) => o.info.length).length > 900, 'obras con información general');
  for (const o of obras) for (const i of o.info) assert.ok(i.texto || (i.valor != null && i.valor !== 0), `${o.nombre}: ${i.indicador} en 0`);
  // Ejemplo: San Gregorio Atlapulco (Yólotl Anáhuac) trae sus dos alcances.
  const sg = obras.find((o) => o.clave === 'PLATSOBSE-DGSUS-YOLOTL-SAN_GREGORIO_ATLAPULCO_(PBLO)-62');
  assert.deepEqual(sg?.alcances.map((a) => [a.concepto, a.cantidad]), [['FONDEO EN FACHADAS', 130153], ['NUMERO DE CASAS', 1332]]);
});

test('observaciones: Construcción de UTOPÍAS son 56 (Mantenimiento aparte) y el Metrobús va en el eje 2', () => {
  assert.equal(obras.filter((o) => familia(o) === 'utopias').length, 56);
  assert.equal(obras.filter((o) => familia(o) === 'mantenimiento-utopias').length, 16);
  assert.equal(lugarDe('metrobus').eje?.n, 2);
  // Montos del eje 2 que solo vienen en el registro de la obra (obras.monto).
  for (const id of ['cablebus', 'trolebus-ruta-14', 'modernizacion-tren-ligero', 'metrobus'])
    for (const o of obras.filter((x) => familia(x) === id)) assert.ok(o.info.some((i) => /PESOS/i.test(i.unidad ?? '') && i.valor), `${o.nombre} sin monto`);
});

test('observaciones: el Centro de Bienestar Animal es una sola obra (nombre de SICOPS) y Albergues CAMHU', () => {
  const xolotl = obras.filter((o) => /XOLOTL/.test(o.nombre));
  assert.equal(xolotl.length, 1);
  assert.equal(xolotl[0].nombre, 'CENTRO INTEGRAL DE BIENESTAR Y CONVIVENCIA ANIMAL XOLOTL');
  assert.equal(lugarDe(xolotl[0].programa).eje?.n, 1);
  // 26 nov 2026: + 4 de DGPEST (Atlampa, Eduardo Molina, Granaditas, Servimet) con el programa ALBERGUES (id 99) del catálogo de SICOPS.
  assert.ok(obras.filter((o) => familia(o) === 'albergues').length >= 6);
});

test('tabla de ejes: filas con CONDICION ESPECIFICA (obras adicionales por obra) y lo que no está en la tabla', () => {
  const de = (nombre: string) => obras.find((o) => o.nombre === nombre)!;
  for (const [nombre, eje] of [['ALDEA JUVENIL', 3], ['CENTRAL DE ABASTOS (DEMOLICION)', 3], ['TALUD ALVARO OBREGON', 4], ['TALUD CONTADERO', 4], ['HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)', 6]] as const) {
    assert.ok(de(nombre), nombre);
    assert.equal(lugarDe(de(nombre).programa).eje?.n, eje, nombre);
  }
  // Indicados por el usuario (26 nov 2026): Agencia del Empleo eje 3, Casas de gobierno eje 4, Albergues eje 1.
  assert.equal(lugarDe(de('AGENCIA DEL EMPLEO').programa).eje?.n, 3);
  assert.ok(obras.filter((o) => familia(o) === 'casas-gobierno').every((o) => lugarDe(o.programa).eje?.n === 4));
  assert.ok(obras.filter((o) => familia(o) === 'albergues').every((o) => lugarDe(o.programa).eje?.n === 1));
  // Mismo programa 34 de SICOPS que el hospital, pero sin fila en la tabla: fuera de los ejes.
  assert.ok(esOtraAccion(de('TALLER TATUADO')));
  assert.equal(lugarDe('skate-park').eje?.n, 4);
  assert.equal(obras.filter((o) => familia(o) === 'skate-park').length, 1);
  // 30 nov 2026: «Intervención integral» se desagregó; sus obras regresan a su programa (Camina, Comunidad y Yólotl al eje 4; Repavimentación al 7).
  assert.ok(!PROGRAMAS.some((p) => /INTERVENCION INTEGRAL/i.test(p.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, ''))));
  for (const [fam, eje] of [['camina', 4], ['comunidad', 4], ['yolotl', 4], ['repavimentacion', 7]] as const) assert.ok(obras.filter((o) => familia(o) === fam).every((o) => lugarDe(o.programa).eje?.n === eje), fam);
  assert.equal(lugarDe(de('PUEBLO DE SANTA URSULA (LAS FLORES)').programa).eje?.n, 4);
});

test('observaciones: Yólotl Anáhuac por UT (17), con los alcances del polígono completo', () => {
  const y = obras.filter((o) => familia(o) === 'yolotl');
  assert.equal(y.length, 17);
  assert.ok(y.every((o) => o.pueblo && o.id.includes('~UT-')));
  assert.equal(new Set(y.map((o) => o.pueblo!.clave)).size, 8);
  assert.equal(y.filter((o) => /TOPILEJO/.test(o.pueblo!.nombre)).length, 7);
  assert.equal(y.filter((o) => /SANTA URSULA I-IV/.test(o.pueblo!.nombre)).length, 4);
  const sg = y.find((o) => /GREGORIO/.test(o.pueblo!.nombre))!;
  assert.deepEqual(sg.alcances.map((a) => a.cantidad), [130153, 1332]);
  // Todos los pueblos en el eje 4 (30 nov 2026: «Intervención integral» se desagregó).
  assert.ok(y.every((o) => lugarDe(o.programa).eje?.n === 4));
});

test('observaciones: eje 6 (Grandes obras), eje 7 (Servicios) y «Otras obras» ocultas al inicio', () => {
  for (const id of ['jardin-flotante-tlallipan', 'universidad-artes', 'instalaciones-administrativas-ssc']) assert.equal(lugarDe(id).eje?.n, 6, id);
  assert.equal(lugarDe('repavimentacion').eje?.n, 7);
  assert.equal(lugarDe('base-carpeta-carril-confinado-metrobus').eje?.n, 7);
  // 26 nov 2026: fuera de la tabla del área → Otras acciones.
  for (const id of ['mantenimiento-utopias', 'balizamiento-vialidades', 'transformadores']) assert.equal(lugarDe(id).eje, null, id);
  const otras = obras.filter((o) => !lugarDe(o.programa).eje);
  assert.ok(otras.length > 0);
  assert.ok(otras.every((o) => !pasaFiltro(o, { etapas: [], anios: [], programas: [] })), 'otras ocultas al inicio');
  assert.ok(otras.every((o) => pasaFiltro(o, { etapas: [], anios: [], programas: [], otras: true })), 'otras visibles al pedirlas');
});

test('observaciones: «Otras acciones» no se suman; metas con obras sin referencia en 2026', () => {
  const sinFiltro = { etapas: [], anios: [], programas: [] };
  // El cálculo de las metas (aunque ya no se sumen: SUMAR_POR_DEFINIR = false desde el 26 nov 2026).
  const meta = (programa: string, f = sinFiltro) => calcularPorDefinir(obras, f).find((x) => familia(x) === programa);
  const p = meta('parques')!;
  assert.equal(p.meta, 52);
  assert.equal(p.registradas + p.faltan, 52);
  const pt = meta('peatonales')!;
  assert.equal(pt.registradas + pt.faltan, 130);
  const en2026 = (programa: string) => obras.filter((o) => familia(o) === programa && o.anio === 2026).length + (meta(programa, { ...sinFiltro, anios: [2026] })?.faltan ?? 0);
  assert.equal(en2026('peatonales'), 66, 'puentes peatonales 2026: 66');
  assert.equal(meta('parques', { ...sinFiltro, anios: [2025] }), undefined, 'lo sin referencia va en 2026');
  assert.equal(calcularPorDefinir(obras, { ...sinFiltro, etapas: ['terminada'] as Etapa[] }).length, 0, 'sin estatus');
  assert.equal(SUMAR_POR_DEFINIR, true, '1 dic 2026: se suman, como en SICOPS');
  assert.deepEqual(porDefinir(obras, sinFiltro), calcularPorDefinir(obras, sinFiltro));
  for (const x of porDefinir(obras, sinFiltro)) { assert.ok(lugarDe(x.programa).eje, 'en su eje'); assert.ok(x.dg, 'en su DG'); }
  assert.equal(lugarDe('parques').eje?.n, 4);
  assert.equal(lugarDe('peatonales').eje?.n, 2);
  assert.equal(porDefinir(obras, sinFiltro).find((x) => x.programa === 'parques')?.dg, 'DGSUS');
  assert.equal(porDefinir(obras, sinFiltro).find((x) => x.programa === 'peatonales')?.dg, 'DGOT');
  assert.equal(calcularPorDefinir(obras.map((o) => ({ ...o, dg: null })), sinFiltro).length, 0, 'sin DG no cuentan');
  assert.ok(obras.filter(esOtraAccion).every((o) => !pasaFiltro(o, sinFiltro)));
});

test('observaciones 6 nov 12:45: mercados 270 (269 + San Felipe de Jesús separado el 8 nov), vehiculares 133 (33 en 2026), pasos a desnivel en el eje 3', () => {
  assert.equal(obras.filter((o) => familia(o) === 'mercados').length, 270);
  const veh = obras.filter((o) => familia(o) === 'vehiculares');
  assert.equal(veh.length, 133);
  assert.equal(veh.filter((o) => o.anio === 2026).length, 33);
  assert.equal(lugarDe('pasos-desnivel').eje?.n, 3);
});

test('Dirección General: toda obra trae la suya y porDg suma el total (8 nov 2026)', () => {
  assert.ok(obras.every((o) => o.dg), 'obras sin Dirección General: ' + obras.filter((o) => !o.dg).length);
  const escuelas = obras.filter((o) => o.programa === 'escuela');
  const grupos = porDg(escuelas);
  assert.equal(grupos.reduce((t, g) => t + g.n, 0), escuelas.length);
  assert.ok(grupos.length >= 2, '1, 2, 3 por mi escuela se reparte en más de una Dirección');
});

test('filtro de estatus múltiple: terminadas + inauguradas = suma de cada una (8 nov 2026)', () => {
  const f = (etapas: Etapa[]) => obras.filter((o) => pasaFiltro(o, { etapas, anios: [], programas: [] })).length;
  assert.equal(f(['terminada', 'inaugurada']), f(['terminada']) + f(['inaugurada']));
  assert.deepEqual(normalizarFiltro({ etapa: 'terminada', anios: [], programas: [] } as never).etapas, ['terminada']);
  // Filtro guardado con estatus del modelo anterior: se quitan (no se traducen a los nuevos).
  assert.deepEqual(normalizarFiltro({ etapas: ['en_proceso', 'sin_iniciar', 'terminada', 'obra'], anios: [], programas: [] } as never).etapas, ['terminada', 'obra']);
});

test('estatus de SICOPS en la página (7 dic 2026): lo que manda la API, sin segunda fórmula; sin dato = sin clasificar', () => {
  const f = (props: Record<string, unknown>) => ({ type: 'Feature' as const, geometry: null as never, properties: { id: String(props.id), nombre: 'X', programa: 'escuela', alcaldias: [], ...props } });
  const fc = { type: 'FeatureCollection' as const, estatusDe: { generado: '2026-12-07T23:00:00Z' }, features: [
    f({ id: 1, estatus: 'SIN INICIAR', estatusObra: 'obra', sinInicioFisico: true, sinAvanceConContrato: true, seguimientoActivo: true, estatusCapturado: { texto: 'SIN INICIAR', en: 'SICOPS' } }),
    f({ id: 2, estatus: 'SIN INICIAR', estatusObra: 'proyecto' }),
    f({ id: 3, estatus: 'SIN INICIAR', estatusObra: 'planeacion' }),
    f({ id: 4, estatus: 'TERMINADO', estatusObra: 'terminada' }),
    f({ id: 5, estatus: 'INAUGURADA', estatusObra: 'inaugurada', seguimientoActivo: true }),
    f({ id: 6, estatus: 'TERMINADA' }),
    f({ id: 7, estatus: 'EN PROCESO', estatusObra: 'otra_cosa' }),
    f({ id: 8, estatus: 'TERMINADA', estatusObra: 'terminada', estatusCapturado: { texto: 'TERMINADA', en: 'SIG SOBSE' } })
  ] };
  const { obras: l, estatusSicops } = leerObras(fc as never);
  assert.deepEqual(estatusSicops, { generado: '2026-12-07T23:00:00Z' });
  assert.deepEqual(l.map((o) => o.etapa), ['obra', 'proyecto', 'planeacion', 'terminada', 'inaugurada', null, null, 'terminada']);
  // «Sin iniciar» ya no es estatus: es una característica de «En obra».
  // 9 dic 2026: «sin inicio físico» ya no se muestra; el dato sigue en la obra.
  assert.equal(textoEstatus(l[0]), 'En obra');
  assert.equal(l[0].sinInicioFisico, true);
  assert.ok(l[0].sinAvanceConContrato && l[0].seguimientoActivo);
  assert.equal(textoEstatus(l[1]), 'En proyecto');
  assert.equal(textoEstatus(l[4]), 'Inaugurada / Entregada');
  assert.equal(textoEstatus(l[5]), 'Sin clasificar');
  // Lo capturado se conserva aparte, con su etiqueta.
  assert.equal(etiquetaCapturado(l[0]), 'Estatus capturado en SICOPS');
  assert.equal(textoCapturado(l[0]), 'Sin iniciar');
  assert.equal(etiquetaCapturado(l[7]), 'Estatus capturado en SIG SOBSE');
  assert.equal(textoCapturado(l[3]), 'Terminado');
  // Filtros: planeación ≠ proyecto ≠ obra; terminada e inaugurada no se juntan; lo sin clasificar no entra a ninguno.
  const n = (etapas: Etapa[]) => l.filter((o) => pasaFiltro(o, { etapas, anios: [], programas: [], otras: true })).length;
  assert.deepEqual([n(['planeacion']), n(['proyecto']), n(['obra']), n(['terminada']), n(['inaugurada'])], [1, 1, 1, 2, 1]);
  assert.equal(n([]), 8);
  // Servidor sin el estatus (versión anterior): no se reclasifica con lo capturado.
  const viejo = leerObras({ type: 'FeatureCollection', features: [f({ id: 9, estatus: 'TERMINADA' })] } as never);
  assert.equal(viejo.estatusSicops, null);
  assert.equal(viejo.obras[0].etapa, null);
  // Los cinco estatus, sus nombres y colores distintos.
  assert.deepEqual(ETAPAS.map((e) => e.singular), ['En planeación', 'En proyecto', 'En obra', 'Terminada', 'Inaugurada / Entregada']);
  assert.equal(new Set([...ETAPAS.map((e) => e.color), SIN_CLASIFICAR.color]).size, 6);
});

test('estatus de SICOPS en vivo (7 dic 2026): la API lo trae y cada obra tiene uno de los cinco o queda a la vista sin clasificar', () => {
  assert.ok(estatusApi, 'la API no trae estatusDe: falta estatus_sicops.json en el servidor');
  const sin = obras.filter((o) => !o.etapa);
  assert.ok(sin.length <= 10, `${sin.length} obras sin estatus de SICOPS`);
  for (const e of ['proyecto', 'obra', 'terminada', 'inaugurada'] as Etapa[]) assert.ok(obras.some((o) => o.etapa === e), `sin obras «${e}»`);
  for (const o of obras) if (o.sinInicioFisico) assert.equal(o.etapa, 'obra', o.nombre);
  for (const o of obras) if (o.estatusCapturado?.en === 'SICOPS' && /^SIN INICIAR$/i.test(o.estatusCapturado.texto ?? '') && o.etapa === 'obra') assert.ok(o.sinInicioFisico, `${o.nombre}: SIN INICIAR en obra = sin inicio físico`);
});

test('filtro por Dirección General en el visor (16 nov 2026): una o varias; metas por definir en su DG; filtro guardado de antes = todas', () => {
  const sinFiltro = { etapas: [] as Etapa[], anios: [] as number[], programas: [] as string[] };
  const n = (f: Parameters<typeof pasaFiltro>[1]) => obras.filter((o) => pasaFiltro(o, f)).length;
  const visibles = obras.filter((o) => pasaFiltro(o, sinFiltro));
  const porClave = new Map(porDg(visibles).map((g) => [g.dg?.clave ?? null, g.n]));
  assert.equal(n({ ...sinFiltro, dgs: ['DGCOP'] }), porClave.get('DGCOP'));
  assert.equal(n({ ...sinFiltro, dgs: ['DGCOP', 'DGOIV'] }), porClave.get('DGCOP')! + porClave.get('DGOIV')!);
  assert.equal(n({ ...sinFiltro, dgs: [] }), visibles.length, 'vacío = todas');
  assert.equal([...porClave.values()].reduce((t, x) => t + x, 0), visibles.length);
  assert.ok(obras.filter((o) => pasaFiltro(o, { ...sinFiltro, dgs: ['ILIFE'], anios: [2025] })).every((o) => o.dg === 'ILIFE' && o.anio === 2025));
  assert.ok(calcularPorDefinir(obras, sinFiltro).length > 0);
  assert.deepEqual(calcularPorDefinir(obras, { ...sinFiltro, dgs: ['DGSUS'] }).map((x) => x.programa), ['parques']);
  assert.deepEqual(calcularPorDefinir(obras, { ...sinFiltro, dgs: ['DGOT'] }).map((x) => x.programa), ['peatonales']);
  assert.equal(calcularPorDefinir(obras, { ...sinFiltro, dgs: ['ILIFE'] }).length, 0);
  assert.deepEqual(normalizarFiltro({ etapas: [], anios: [2025], programas: [] }).dgs, []);
  assert.deepEqual(normalizarFiltro({ etapas: [], anios: [], programas: [], dgs: ['DGOT', 3 as never] }).dgs, ['DGOT']);
});

test('pasos a desnivel: los 13 son de DGOT (los 5 «utópicos» de Cuauhtémoc venían con DGCOP en SIG; pedido del área, 18 nov 2026)', () => {
  const pasos = obras.filter((o) => familia(o) === 'pasos-desnivel');
  assert.ok(pasos.length >= 13, `pasos a desnivel: ${pasos.length}`);
  assert.deepEqual(pasos.filter((o) => o.dg !== 'DGOT').map((o) => o.titulo), []);
});

test('tabla de ejes (26 nov 2026): lectura y ajustes acordados', async () => {
  const { leerTabla, reglaDe, nombreBonito } = await import('../../server/ejesTabla.mts');
  const reglas = leerTabla(readFileSync(new URL('../../server/eje_programas.csv', import.meta.url), 'utf8'));
  const r = (programaSig: string | null, programaSicops: string | null, nombre = 'X') => reglaDe(reglas, { programaSig, programaSicops, nombre });
  assert.equal(r(null, 'CONSTRUCCION DE 100 UTOPIAS')?.eje, 1, 'UTOPÍAS renombrado en SICOPS');
  assert.equal(r(null, 'REHABILITACIÓN DE BASE Y/O CARPETA DEL CARRIL CONFINADO DEL METROBÚS')?.eje, 7, 'carril confinado: eje 7');
  assert.match(r('ILUMINACION ARTISTICA DE EDIFICIOS DEL CENTRO HISTORICO', null)!.programa, /EDIFICIOS/);
  assert.match(r('ILUMINACION DE CALLES DEL CENTRO HISTORICO', null)!.programa, /CALLES/);
  assert.equal(r('OBRAS ADICIONALES', 'HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)', 'HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)')?.eje, 6);
  assert.equal(r('OBRAS ADICIONALES', 'HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)', 'AGENCIA DEL EMPLEO')?.eje, 3);
  assert.equal(r('OBRAS ADICIONALES', 'HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)', 'TALLER TATUADO'), null);
  assert.equal(r(null, 'CASAS DE GOBIERNO')?.eje, 4);
  // Observación del área (27 nov 2026): obra solo de SICOPS con programa 101 «OBRAS ADICIONALES».
  const ixta = r(null, 'OBRAS ADICIONALES', 'COORDINACIÓN TERRITORIAL SAN JUAN IXTAYOPAN');
  assert.equal(ixta?.eje, 4);
  // Fuera de los ejes (1 dic 2026), aunque su programa sea de puentes vehiculares.
  assert.equal(r('REHABILITACION DE PUENTES VEHICULARES', null, 'Levantamiento y Monitoreo Topográfico — Puentes Atirantados (Rojo Gómez, Telecomunicaciones)'), null);
  assert.ok(esOtraAccion(obras.find((o) => /Puentes Atirantados/i.test(o.nombre))!));
  // Programa 102 de SICOPS (30 nov 2026).
  const pilares = reglaDe(reglas, { programaSig: null, programaSicops: 'REHUBICACION PILARES', programaSicopsId: 102, nombre: 'X' });
  assert.equal(pilares?.eje, 4);
  assert.equal(nombreBonito(pilares!.programa), 'Reubicación de PILARES');
  assert.equal(nombreBonito(ixta!.programa), 'Rehabilitación de Coordinación Territorial San Juan Ixtayopan');
  // Programas propios en el eje 3 (1 dic 2026).
  for (const [obra, nombre, id] of [['ALDEA JUVENIL', 'Aldea Juvenil', 'aldea-juvenil'], ['CENTRAL DE ABASTOS (DEMOLICION)', 'Demoliciones Central de Abastos', 'central-abastos-demolicion']]) {
    const g = r('OBRAS ADICIONALES', null, obra);
    assert.equal(g?.eje, 3); assert.equal(g?.id, id); assert.equal(nombreBonito(g!.programa), nombre);
  }
  assert.equal(nombreBonito(r('OBRAS ADICIONALES', null, 'TALUD CONTADERO')!.programa), 'Obras adicionales');
  assert.equal(r(null, 'OBRAS ADICIONALES', 'OTRA OBRA'), null);
  assert.equal(r(null, 'ALBERGUES')?.eje, 1);
  assert.equal(r('CIUDAD ILUMINADA, CAMINA LIBRE, CAMINA SEGURA', null, 'CALZ. DE TLALPAN')?.eje, 4);
  assert.equal(r('CIUDAD ILUMINADA, CAMINA LIBRE, CAMINA SEGURA', null, 'OTRA CALLE')?.eje, 4);
  assert.equal(r(null, 'BALIZAMIENTO DE VIALIDADES'), null);
  assert.equal(nombreBonito('1,2,3 POR MI ESCUELA, RENOVAR PARA TRANSFORMAR'), '1, 2, 3 por mi escuela, renovar para transformar');
  assert.ok(esOtraAccion({ programa: 'balizamiento-vialidades' }));
  // Observación del área: módulos (96, 27) y estaciones (56) son programas distintos del eje 4; el programa_id manda.
  assert.equal(reglaDe(reglas, { programaSig: null, programaSicops: 'MANTENIMIENTO DE MODULOS DE POLICIAS', programaSicopsId: 96, nombre: 'X' })?.programa, 'MANTENIMIENTO A MODULOS DE POLICIAS');
  assert.equal(reglaDe(reglas, { programaSig: null, programaSicops: 'MANTENIMIENTO DE MODULOS DE POLICIAS', programaSicopsId: 27, nombre: 'X' })?.programa, 'MANTENIMIENTO A MODULOS DE POLICIAS');
  assert.equal(reglaDe(reglas, { programaSig: 'MODULOS DE POLICIAS', programaSicops: 'ESTACIONES DE POLICIAS', programaSicopsId: 56, nombre: 'X' })?.programa, 'CONSTRUCCION DE ESTACIONES DE POLICIAS');
  assert.equal(nombreBonito('CONSTRUCCION DE ESTACIONES DE POLICIAS'), 'Construcción de estaciones de policías');
  const est = obras.filter((o) => familia(o) === 'estaciones-policias');
  assert.equal(est.length, 6);
  assert.ok(est.every((o) => o.programa === 'estaciones-policias' && lugarDe(o.programa).eje?.n === 4));
  assert.ok(obras.filter((o) => familia(o) === 'modulos').every((o) => o.programa === 'modulos'));
  assert.equal(PROGRAMAS.find((p) => p.id === 'modulos')?.nombre, 'Mantenimiento a módulos de policías');
});

test('metas «por definir»: las obras sin eje del programa cuentan como registradas (26 nov 2026)', () => {
  const base = { ...obras.find((o) => o.programa === 'parques')! };
  const sinFiltro = normalizarFiltro({});
  const antes = calcularPorDefinir(obras, sinFiltro).find((p) => p.programa === 'parques');
  const movidas = obras.map((o, i) => (o.programa === 'parques' && i % 2 ? { ...o, programa: 'parques-sin-eje' } : o));
  assert.deepEqual(calcularPorDefinir(movidas, sinFiltro).find((p) => p.programa === 'parques'), antes);
  assert.ok(base);
});

test('regla de SICOPS para el lector del servidor (7 dic 2026): copia exacta y los 18 casos del paquete de SICOPS', async () => {
  const { createRequire } = await import('node:module');
  const { createHash } = await import('node:crypto');
  const dir = new URL('../../../estatus-sicops/', import.meta.url);
  const archivo = new URL('regla_sicops/estatusObra.js', dir);
  assert.equal(createHash('sha256').update(readFileSync(archivo)).digest('hex'), '71f000c2cf9d567005fbbe42f9221a41b56ff5e55272ecb53b5c104d90f35574', 'copia del servidor de SICOPS del 2 dic 2026');
  const regla = createRequire(import.meta.url)(archivo.pathname);
  const { casos } = JSON.parse(readFileSync(new URL('casos_prueba.json', dir), 'utf8'));
  assert.equal(casos.length, 18);
  for (const c of casos) {
    const e = c.entrada;
    const r = regla.clasificarEstatusObra({ estatus: e['obras.estatus'], modalidad: e['obras.modalidad_seguimiento'] ?? 'OPERATIVO', metaSinDefinir: e.metaSinDefinir, proyectoPorEtapa: e.proyectoPorEtapa,
      tieneContrato: e.tieneContrato, tieneSupervision: e.tieneSupervision, sinInicioFisico: e.sinAvanceFisicoRegistrado });
    assert.deepEqual([r.estatus, r.sinInicioFisico, r.sinAvanceConContrato], [c.esperado.estatusObra, c.esperado.sinInicioFisico, c.esperado.sinAvanceConContrato], `${c.id} ${c.caso}`);
  }
  // Las solo de SIG SOBSE: el lector solo toma los cierres (dependen solo de lo capturado); lo demás queda sin clasificar.
  const cierre = (t: string) => regla.clasificarEstatusObra({ estatus: t }).estatus;
  assert.deepEqual(['TERMINADA', 'TERMINADO', 'INAUGURADA', 'ENTREGADO', 'CANCELADA'].map(cierre), ['terminada', 'terminada', 'inaugurada', 'inaugurada', 'cancelada']);
  // El lector usa las mismas expresiones SQL de la regla, sin reescribirlas.
  const lector = readFileSync(new URL('estatus_visor.js', dir), 'utf8');
  for (const f of ['sqlEstatusObra', 'sqlSinInicioFisico', 'condicionTieneContrato', 'condicionTieneSupervision', 'sqlSeguimientoActivo']) assert.match(lector, new RegExp(`r\\.${f}\\("o"\\)`));
  assert.match(lector, /default_transaction_read_only=on/);
});

test('API: archivo del estatus de SICOPS (7 dic 2026): se lee tal cual; sin archivo o roto = sin estatus', async () => {
  const { leerEstatusSicops } = await import('../../server/obras.mts');
  const { mkdtempSync, writeFileSync } = await import('node:fs');
  const { tmpdir } = await import('node:os');
  const d = mkdtempSync(`${tmpdir()}/estatus-`);
  assert.equal(leerEstatusSicops(`${d}/no-existe.json`), null);
  writeFileSync(`${d}/roto.json`, '{');
  assert.equal(leerEstatusSicops(`${d}/roto.json`), null);
  writeFileSync(`${d}/bien.json`, JSON.stringify({ generado: '2026-12-07T23:00:00Z', regla: { sha256: '71f000c2cf9d5670' }, obras: { 525: ['obra', true, true, true, 'SIN INICIAR'] }, sig: { CLAVE: 'terminada' } }));
  const e = leerEstatusSicops(`${d}/bien.json`)!;
  assert.deepEqual(e.obras['525'], ['obra', true, true, true, 'SIN INICIAR']);
  assert.equal(e.sig.CLAVE, 'terminada');
  assert.equal(e.regla, '71f000c2cf9d');
});

test('«En planeación» = sin frente definido (7 dic 2026): obras de SICOPS en planeación + metas por definir, como el tablero de SICOPS', () => {
  const sin = { anios: [] as number[], programas: [] as string[] };
  const metas = (etapas: Etapa[]) => porDefinir(obras, { ...sin, etapas }).reduce((t, x) => t + x.faltan, 0);
  const todas = metas([]);
  assert.ok(todas > 0);
  assert.equal(metas(['planeacion']), todas, 'con «En planeación» entran las metas');
  assert.equal(metas(['planeacion', 'obra']), todas);
  for (const e of ['proyecto', 'obra', 'terminada', 'inaugurada'] as Etapa[]) assert.equal(metas([e]), 0, `con «${e}» no entran`);
  // Ninguna de las obras en planeación tiene ubicación (por eso no salen en el mapa).
  for (const o of obras.filter((x) => x.etapa === 'planeacion')) assert.equal(o.coordenadas, null, o.nombre);
});
