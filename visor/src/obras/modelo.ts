// Modelo del visor de obras terminadas. Lo comparten el visor y el script de
// API (server/obras.mts). Regla central, igual que en UTOPÍAS:
// lo que no viene en el listado o en las bases queda como pendiente; nunca se
// completa con cifras supuestas.

import type { Capa } from './capas';

/** Las 16 alcaldías con su nombre oficial (NOMGEO del marco geoestadístico). */
export const ALCALDIAS = [
  'Álvaro Obregón', 'Azcapotzalco', 'Benito Juárez', 'Coyoacán', 'Cuajimalpa de Morelos', 'Cuauhtémoc',
  'Gustavo A. Madero', 'Iztacalco', 'Iztapalapa', 'La Magdalena Contreras', 'Miguel Hidalgo', 'Milpa Alta',
  'Tláhuac', 'Tlalpan', 'Venustiano Carranza', 'Xochimilco'
] as const;

export const comparable = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

/* Nombres de colonia y UT (antes en creador/opciones.ts; 9 dic 2026 también los usa el buscador y el filtro de colonia). */
const sinAcentos = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
const ABREVIATURAS: [RegExp, string][] = [
  [/\bSTO\b/g, 'SANTO'], [/\bSTA\b/g, 'SANTA'], [/\bSN\b/g, 'SAN'], [/\bPBLO?\b/g, 'PUEBLO'], [/\bAMPL\b/g, 'AMPLIACION'],
  [/\bU\s*HAB\b/g, 'UNIDAD HABITACIONAL'], [/\bCOL\b/g, 'COLONIA']
];
/** «PEDREGAL DE STO. DOMINGO» y «Pedregal de Santo Domingo» → la misma clave. */
export const claveTexto = (t: string) =>
  ABREVIATURAS.reduce((x, [re, por]) => x.replace(re, por), sinAcentos(t).replace(/[._]/g, ' ').replace(/[^A-Z0-9() -]+/g, ' ')).replace(/\s+/g, ' ').trim();
/** La colonia capturada puede traer varias separadas por coma (obras de línea: «PIEDAD NARVARTE, ALAMOS I, …»): una por una. */
export const separarColonias = (t: string | null | undefined) => (t ?? '').split(',').map((x) => x.trim()).filter(Boolean);

const ALCALDIA_POR_CLAVE = new Map<string, string>(ALCALDIAS.map((a) => [comparable(a), a]));
// Formas abreviadas y errores de captura vistos en el listado.
for (const [k, v] of Object.entries({
  'MAGDALENA CONTRERAS': 'La Magdalena Contreras', CUAJIMALPA: 'Cuajimalpa de Morelos', GAM: 'Gustavo A. Madero',
  'GUSTAVO A MADERO': 'Gustavo A. Madero', 'GUATAVO A MADERO': 'Gustavo A. Madero', CUAHUTEMOC: 'Cuauhtémoc'
})) ALCALDIA_POR_CLAVE.set(k, v);

export const alcaldiaOficial = (s: string): string | null => ALCALDIA_POR_CLAVE.get(comparable(s)) ?? null;

/** «IZTACALCO, IZTAPALAPA» → ['Iztacalco', 'Iztapalapa']; lo que no se reconoce se omite. */
export function alcaldiasDe(texto: string | null | undefined): string[] {
  const salida: string[] = [];
  for (const pedazo of String(texto ?? '').split(/[,;/]| Y /i)) {
    const a = alcaldiaOficial(pedazo);
    if (a && !salida.includes(a)) salida.push(a);
  }
  return salida;
}

/**
 * Estatus ejecutivo de la obra (7 dic 2026): el que CALCULA SICOPS (utils/estatusObra.js, modelo del 1 dic 2026) con lo
 * que ya se captura; no se calcula aquí. Lo deja en el servidor estatus-sicops/estatus_visor.js y la API lo manda en
 * `estatusObra`. `obras.estatus` (lo capturado: SIN INICIAR, EN PROCESO, TERMINADA…) no cambia y se muestra aparte como
 * «Estatus capturado en SICOPS». «Sin iniciar» ya no es estatus: es la característica `sinInicioFisico` de una obra
 * «En obra». Las canceladas no llegan al visor. Si una obra no trae estatus calculado, queda «Sin clasificar» (a la vista).
 */
export type Etapa = 'planeacion' | 'proyecto' | 'obra' | 'terminada' | 'inaugurada';
export interface InfoEtapa { id: Etapa; nombre: string; singular: string; corto: string; color: string }
/** Colores reservados del estatus: gris planeación, morado proyecto, amarillo obra, verde terminada, azul inaugurada. */
export const ETAPAS: InfoEtapa[] = [
  { id: 'planeacion', nombre: 'En planeación', singular: 'En planeación', corto: 'Planeación', color: '#64748b' },
  { id: 'proyecto', nombre: 'En proyecto', singular: 'En proyecto', corto: 'Proyecto', color: '#7c3aed' },
  { id: 'obra', nombre: 'En obra', singular: 'En obra', corto: 'En obra', color: '#eab308' },
  { id: 'terminada', nombre: 'Terminadas', singular: 'Terminada', corto: 'Terminadas', color: '#16a34a' },
  { id: 'inaugurada', nombre: 'Inauguradas / Entregadas', singular: 'Inaugurada / Entregada', corto: 'Inauguradas', color: '#2563eb' }
];
/** Lo mismo en «Crear reporte» (antes llevaba además «En proyecto» de SIPRO; ahora «En proyecto» lo da SICOPS). */
export const ETAPAS_REPORTE = ETAPAS;
/** Orden de los estatus en las fichas. */
export const ORDEN_ESTATUS: Etapa[] = ['inaugurada', 'terminada', 'obra', 'proyecto', 'planeacion'];
export const ETAPA = new Map(ETAPAS.map((e) => [e.id, e]));
/** Los que solo se muestran en fichas y resúmenes si hay obras así (los otros tres siempre). */
export const ETAPAS_SI_HAY: Etapa[] = ['proyecto', 'planeacion'];
export const SIN_CLASIFICAR = { nombre: 'Sin clasificar', color: '#9ca3af' };
/**
 * «En planeación» (7 dic 2026, indicación del usuario): todo lo que no tiene frente definido. Son las obras que SICOPS pone
 * en planeación (caminos de Camina libre sin lugar) MÁS las metas «por definir» de Parques Alegría y Puentes peatonales,
 * que el tablero de SICOPS también suma ahí (35 + 49 = 84 al 7 dic). Las metas no tienen ubicación ni estatus propio.
 */
export const PLANEACION_INCLUYE_POR_DEFINIR = true;
/** La clave que manda la API → estatus del visor; lo desconocido (o «cancelada», que no se muestra) → null. */
export function etapaDe(estatusObra: unknown): Etapa | null {
  return typeof estatusObra === 'string' && ETAPA.has(estatusObra as Etapa) ? (estatusObra as Etapa) : null;
}
/** Estatus capturado para mostrar: «En proceso» (de EN PROCESO); sin dato, «Sin dato». */
export function textoCapturado(o: Pick<Obra, 'estatus' | 'estatusCapturado'>): string {
  const t = (o.estatusCapturado ? o.estatusCapturado.texto : o.estatus)?.trim();
  return t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : 'Sin dato';
}
/** «Estatus capturado en SICOPS» (o en SIG SOBSE). */
export const etiquetaCapturado = (o: Pick<Obra, 'estatusCapturado'>) => `Estatus capturado en ${o.estatusCapturado?.en === 'SIG SOBSE' ? 'SIG SOBSE' : 'SICOPS'}`;
/** «En obra · sin inicio físico» (o solo el estatus). */
export function textoEstatus(o: Pick<Obra, 'etapa' | 'sinInicioFisico'>): string {
  if (!o.etapa) return SIN_CLASIFICAR.nombre;
  // 9 dic 2026: «sin inicio físico» ya no se muestra (pedido del usuario); el dato sigue en Excel, JSON y GeoJSON.
  return ETAPA.get(o.etapa)!.singular;
}

/**
 * Programas. Los 13 del listado de obras terminadas tienen nombre corto y color propios
 * (`CONOCIDOS`); el resto se arma con lo que trae reportes_ps (server/obras.mts)
 * y llega en la respuesta del API. `registrarProgramas` deja la lista completa en PROGRAMAS.
 */
export interface Programa {
  id: string; corto: string; nombre: string; color: string; claves: string[]; forma: 'punto' | 'linea' | 'poligono';
  /** Eje de la tabla del área (26 nov 2026, server/eje_programas.csv): número, o null = fuera de los ejes. Sin el campo, el eje sale de EJES. */
  eje?: number | null;
}

/**
 * Índice del informe: 7 ejes (5 del índice impreso + 6 «Grandes obras» y 7 «Servicios») con sus apartados; cada apartado agrupa programas (ids).
 * El eje se asigna por programa y NO con el campo «eje» de las bases (SICOPS y SIG SOBSE
 * ponen el mismo programa en ejes distintos). `otros`: programas que no tienen apartado
 * en el índice pero que la base pone en ese eje. Lo que no está aquí va a «Otras obras».
 * 26 nov 2026: los programas que eran «Otras acciones» y en la base ya traen `clave_eje` (todas sus obras el mismo) van en
 * `otros` de ese eje: Mantenimiento a UTOPÍAS (CUIDADO → 1), Estaciones de policías y Casas de gobierno (ESPACIO_PUBLICO → 4),
 * Obras adicionales (GRANDES_OBRAS → 6) y Balizamiento de vialidades (SERVICIOS → 7). Los que no traen eje siguen en «Otras acciones».
 * Colores: los del índice del informe (muestreados de la imagen que pasó el usuario el 10 nov 2026), los 7 tal cual.
 * Antes el 3 y el 4 iban en café y gris para no chocar con el estatus; ahora el estatus tiene su propio modo del mapa.
 */
export interface Apartado { clave: string; nombre: string; programas: string[] }
export interface Eje { n: number; nombre: string; corto: string; color: string; apartados: Apartado[]; otros: string[] }
export const EJES: Eje[] = [
  { n: 1, nombre: 'Obras que transforman las tareas del cuidado y del bienestar', corto: 'Cuidado y bienestar', color: '#a68ab3', otros: ['albergues', 'clinicas-condesa', 'mantenimiento-utopias'], apartados: [
    { clave: '1.1', nombre: 'Utopías', programas: ['utopias'] },
    { clave: '1.2', nombre: 'Casa de las 3Rs del cuidado', programas: ['cuidados'] },
    { clave: '1.3', nombre: 'Centro integral de bienestar y convivencia animal', programas: ['inmueble-cuidados-para-bienestar-animal', 'centro-animal'] }
  ] },
  { n: 2, nombre: 'Obras que transforman la movilidad sustentable', corto: 'Movilidad sustentable', color: '#e65ea8', otros: ['metrobus'], apartados: [
    { clave: '2.1', nombre: 'Nuevas líneas del Cablebús', programas: ['cablebus'] },
    { clave: '2.2', nombre: 'Nueva línea del Trolebús', programas: ['trolebus-ruta-14'] },
    { clave: '2.3', nombre: 'Modernización integral del Tren Ligero «El Ajolote»', programas: ['modernizacion-tren-ligero'] },
    { clave: '2.4', nombre: 'Construcción y rehabilitación de puentes peatonales', programas: ['peatonales'] },
    { clave: '2.5', nombre: 'Rehabilitación de puentes vehiculares', programas: ['vehiculares'] }
  ] },
  { n: 3, nombre: 'Obras que transforman la economía local y fomentan el empleo', corto: 'Economía local y empleo', color: '#4d9db4', otros: ['pasos-desnivel', 'agencia-empleo', 'aldea-juvenil', 'central-abastos-demolicion'], apartados: [
    { clave: '3.1', nombre: 'Rehabilitación e impulso a los mercados públicos', programas: ['mercados', 'mercados-publicos-captacion-agua-lluvia-mercados', 'mercados-publicos'] }
  ] },
  { n: 4, nombre: 'Obras que transforman el espacio público y contribuyen al derecho a la ciudad', corto: 'Espacio público', color: '#4ea15b', otros: ['skate-park', 'estaciones-policias', 'casas-gobierno'], apartados: [
    { clave: '4.1', nombre: 'Ciudad iluminada: camina libre, camina segura', programas: ['camina'] },
    { clave: '4.2', nombre: 'Ciudad iluminada: comunidad segura', programas: ['comunidad'] },
    { clave: '4.3', nombre: 'Yólotl Anáhuac', programas: ['yolotl'] },
    { clave: '4.4', nombre: 'Parques Alegría', programas: ['parques'] },
    { clave: '4.5', nombre: '1, 2, 3 por mi escuela. Renovar para transformar', programas: ['escuela'] },
    { clave: '4.6', nombre: 'Módulos de vigilancia', programas: ['modulos'] },
    { clave: '4.7', nombre: 'Centro de resguardo temporal', programas: ['centro-resguardo-temporal'] }
  ] },
  { n: 5, nombre: 'Obras que reciben el Mundial y perduran para siempre', corto: 'Mundial', color: '#fdac51', otros: [], apartados: [
    { clave: '5.1', nombre: 'Iluminación de las calles del Centro Histórico', programas: ['iluminacion-calles-centro-historico'] },
    { clave: '5.2', nombre: 'Iluminación artística de edificios relevantes en el Centro Histórico', programas: ['iluminacion-artistica-edificios-centro-historico'] },
    { clave: '5.3', nombre: 'Rehabilitación de 316 canchas de futbol', programas: ['balon-vuelve-al-barrio'] },
    { clave: '5.4', nombre: 'Modernización de centros de transferencia modal', programas: ['cetram'] },
    { clave: '5.5', nombre: 'Construcción y rehabilitación de infraestructura ciclista', programas: ['ciclovia-gran-tenochtitlan', 'biciestacionamientos'] }
  ] },
  { n: 6, nombre: 'Grandes obras que transforman la ciudad', corto: 'Grandes obras', color: '#5abfe9', apartados: [],
    otros: ['jardin-flotante-tlallipan', 'universidad-artes', 'instalaciones-administrativas-ssc', 'hospital-policias-reubicacion-oficinas', 'adicionales'] },
  { n: 7, nombre: 'Servicios que transforman la ciudad', corto: 'Servicios', color: '#31b6aa', apartados: [], otros: ['repavimentacion', 'base-carpeta-carril-confinado-metrobus', 'balizamiento-vialidades'] }
];
/** Grupo para los programas que no están en el índice. */
// 26 nov 2026: «Otras obras» (antes «Otras acciones»); nunca se cuentan en el marcador ni en los conteos de estatus, año o DG.
export const OTRAS = { nombre: 'Otras obras', detalle: 'Fuera de los ejes del informe; no se cuentan. Ocultas al inicio, un clic las muestra', color: '#9ca3af' };
/** «Otras acciones»: programas fuera de los ejes. Nunca se suman al marcador de obras. */
export const esOtraAccion = (o: { programa: string }) => !lugarDe(o.programa).eje;

export interface Lugar { eje: Eje | null; apartado: Apartado | null; orden: number }
const LUGAR = new Map<string, Lugar>();
for (const e of EJES) {
  for (const a of e.apartados) for (const p of a.programas) LUGAR.set(p, { eje: e, apartado: a, orden: LUGAR.size });
  for (const p of e.otros) LUGAR.set(p, { eje: e, apartado: null, orden: LUGAR.size });
}
/** Eje y apartado del índice al que pertenece un programa. */
export const lugarDe = (programa: string): Lugar => LUGAR.get(programa) ?? { eje: null, apartado: null, orden: 1e6 };
/** Orden del índice (1.1, 1.2… 5.5, luego lo que no está en él, en su orden original). */
export const porIndice = (a: { id: string }, b: { id: string }) => lugarDe(a.id).orden - lugarDe(b.id).orden;

/**
 * Direcciones Generales de la Secretaría (catalogo_dgs de SICOPS). Colores de la paleta del Informe,
 * fuera de los cuatro reservados a los estatus (verde, azul, amarillo, rojo).
 */
export interface Dg { clave: string; corto: string; nombre: string; color: string }
export const DGS: Dg[] = [
  { clave: 'DGCOP', corto: 'DGCOP', nombre: 'Dirección General de Construcción de Obras Públicas', color: '#672c7b' },
  { clave: 'ILIFE', corto: 'ILIFE', nombre: 'Instituto Local de la Infraestructura Física Educativa', color: '#d81878' },
  { clave: 'DGPEST', corto: 'DGPEST', nombre: 'Dirección General de Proyectos Estratégicos y Servicios Técnicos', color: '#007878' },
  { clave: 'DGOIV', corto: 'DGOIV', nombre: 'Dirección General de Obras de Infraestructura Vial', color: '#3e6777' },
  { clave: 'DGOT', corto: 'DGOT', nombre: 'Dirección General de Obras para el Transporte', color: '#c14118' },
  { clave: 'DGSUS', corto: 'DGSUS', nombre: 'Dirección General de Servicios Urbanos y Sustentabilidad', color: '#8a6d3b' }
];
const DG_POR_CLAVE = new Map(DGS.map((d) => [d.clave, d]));
export const dgDe = (clave: string | null): Dg | null => (clave ? DG_POR_CLAVE.get(clave) ?? { clave, corto: clave, nombre: clave, color: '#6f6478' } : null);
/** Cuántas obras de la lista lleva cada Dirección General (mayor primero; «Sin dirección» al final). */
export function porDg(obras: Obra[]): { dg: Dg | null; n: number }[] {
  const c = new Map<string | null, number>();
  for (const o of obras) c.set(o.dg, (c.get(o.dg) ?? 0) + 1);
  return [...c].map(([k, n]) => ({ dg: dgDe(k), n })).sort((a, b) => (a.dg ? 0 : 1) - (b.dg ? 0 : 1) || b.n - a.n);
}

/** Grupos (ya en orden del índice) partidos por eje; `eje: null` = otras obras. */
export function porEje<T extends { programa: { id: string } }>(grupos: T[]): { eje: Eje | null; grupos: T[] }[] {
  const salida: { eje: Eje | null; grupos: T[] }[] = [];
  for (const g of grupos) {
    const eje = lugarDe(g.programa.id).eje;
    const ultimo = salida[salida.length - 1];
    if (ultimo && ultimo.eje === eje) ultimo.grupos.push(g);
    else salida.push({ eje, grupos: [g] });
  }
  return salida;
}
/**
 * Colores de programa: morados, rosas, naranjas, cafés y grises. Verde, amarillo, rojo y
 * azul NO se usan aquí: están reservados para el estatus (terminada, en proceso, sin
 * iniciar, inaugurada).
 */
export const CONOCIDOS: Programa[] = [
  { id: 'escuela', corto: 'Escuelas', nombre: '1, 2, 3 por mi escuela, renovar para transformar', color: '#6d28d9', claves: ['POR MI ESCUELA'], forma: 'punto' },
  { id: 'camina', corto: 'Camina libre', nombre: 'Ciudad iluminada: camina libre, camina segura', color: '#d946ef', claves: ['CAMINA LIBRE', 'CAMINA SEGURA'], forma: 'linea' },
  { id: 'comunidad', corto: 'Comunidad segura', nombre: 'Ciudad iluminada: comunidad segura', color: '#ec4899', claves: ['COMUNIDAD SEGURA'], forma: 'poligono' },
  { id: 'mercados', corto: 'Mercados', nombre: 'Mantenimiento a mercados públicos', color: '#92400e', claves: ['MANTENIMIENTO A MERCADOS', 'MANTENIMIENTO A LOS MERCADOS'], forma: 'punto' },
  { id: 'modulos', corto: 'Módulos de policía', nombre: 'Mantenimiento de módulos de policías', color: '#3b0764', claves: ['MODULOS DE POLICIA'], forma: 'punto' },
  { id: 'parques', corto: 'Parques Alegría', nombre: 'Parques Alegría', color: '#c084fc', claves: ['PARQUES ALEGRIA'], forma: 'poligono' },
  { id: 'albergues', corto: 'Albergues CAMHU', nombre: 'Albergues CAMHU (rehabilitación de infraestructura pública)', color: '#78716c', claves: ['ALBERGUES'], forma: 'punto' },
  { id: 'cuidados', corto: 'Casa de las 3Rs', nombre: 'Sistema Público de Cuidados «Casa de las 3Rs»', color: '#be185d', claves: ['CASA DE LAS 3RS', '3RS'], forma: 'punto' },
  { id: 'yolotl', corto: 'Yolotl Anáhuac', nombre: 'Yolotl Anáhuac', color: '#a78bfa', claves: ['YOLOTL'], forma: 'poligono' },
  { id: 'adicionales', corto: 'Obras adicionales', nombre: 'Obras adicionales', color: '#44403c', claves: ['OBRAS ADICIONALES'], forma: 'punto' },
  { id: 'peatonales', corto: 'Puentes peatonales', nombre: 'Rehabilitación y construcción de puentes peatonales', color: '#9333ea', claves: ['PUENTES PEATONALES'], forma: 'punto' },
  { id: 'vehiculares', corto: 'Puentes vehiculares', nombre: 'Rehabilitación y construcción de puentes vehiculares', color: '#a21caf', claves: ['PUENTES VEHICULARES'], forma: 'punto' },
  { id: 'repavimentacion', corto: 'Repavimentación', nombre: 'Repavimentación', color: '#ea580c', claves: ['REPAVIMENTACION'], forma: 'linea' }
];
export const PROGRAMAS: Programa[] = [...CONOCIDOS].sort(porIndice);
export const PROGRAMA = new Map(PROGRAMAS.map((p) => [p.id, p]));
/** Para los programas que no son de los 13 conocidos (misma regla: sin verde, amarillo, rojo ni azul). */
export const PALETA_PROGRAMAS = ['#581c87', '#c2410c', '#9d174d', '#7e22ce', '#7c2d12', '#db2777', '#57534e', '#a855f7', '#9a3412', '#f472b6', '#86198f', '#fb923c', '#4a044e', '#a8a29e', '#831843', '#e879f9', '#431407', '#71717a', '#701a75', '#fdba74', '#3f3f46', '#c026d3', '#b45309', '#f9a8d4', '#2e1065', '#d6d3d1', '#e9d5ff', '#78350f', '#500724', '#ddd6fe', '#292524', '#f5d0fe', '#6b21a8'];
export function registrarProgramas(lista: Programa[]) {
  // Los conocidos conservan su color; los demás toman la paleta (sin colores de estatus).
  let n = 0;
  // Con la tabla de ejes (la API manda `eje` en cada programa): nombre y eje de la API; los conocidos conservan color y forma.
  const conTabla = lista.some((p) => p.eje !== undefined);
  lista = lista.map((p) => {
    const k = CONOCIDOS.find((x) => x.id === p.id);
    if (conTabla) return k ? { ...k, nombre: p.nombre, corto: p.corto, eje: p.eje ?? null } : { ...p, color: p.color || PALETA_PROGRAMAS[n++ % PALETA_PROGRAMAS.length] };
    return k ?? { ...p, color: PALETA_PROGRAMAS[n++ % PALETA_PROGRAMAS.length] };
  });
  if (conTabla) {
    // El eje de cada programa sale de la tabla; el orden dentro del eje, el de la API (más obras primero).
    LUGAR.clear();
    lista.forEach((p, i) => { const e = p.eje ? EJES.find((x) => x.n === p.eje) : null; if (e) LUGAR.set(p.id, { eje: e, apartado: null, orden: e.n * 1000 + i }); });
  }
  lista.sort(porIndice);
  PROGRAMAS.splice(0, PROGRAMAS.length, ...lista);
  PROGRAMA.clear();
  for (const p of lista) PROGRAMA.set(p.id, p);
}

/** Programa conocido (id) que corresponde a un texto de programa de las bases, o null. */
export function programaDe(texto: string | null | undefined): string | null {
  const t = comparable(String(texto ?? ''));
  return CONOCIDOS.find((p) => p.claves.some((k) => t.includes(comparable(k))))?.id ?? null;
}

/** Una obra de las bases (sig_sobse o SICOPS; si estaba en las dos, el registro con el avance más reciente). */
/** Proyecto de SIPRO de una obra «En proyecto» (solo «Crear reporte»). `avance` es del proyecto, no físico. */
export interface ProyectoSipro { proyecto: string; estatus: string; fase: string; avance: number | null }

export interface Obra {
  sipro?: ProyectoSipro;
  id: string;
  /** Nombre tal como viene en la base. */
  nombre: string;
  /** Nombre para pantalla. */
  titulo: string;
  programa: string;
  /** Estatus ejecutivo calculado por SICOPS; null = sin clasificar. */
  etapa: Etapa | null;
  /** En obra sin avance físico (SICOPS). Solo puede ser true con etapa «obra». */
  sinInicioFisico?: boolean;
  /** En obra sin avance físico y con contrato de obra y de supervisión: foco rojo (SICOPS). */
  sinAvanceConContrato?: boolean;
  /** Sigue con seguimiento físico aunque lo capturado diga otra cosa (SICOPS). */
  seguimientoActivo?: boolean;
  /** Estatus capturado tal cual y dónde (SICOPS obras.estatus; SIG SOBSE en las que no están en SICOPS). */
  estatusCapturado?: { texto: string | null; en: string };
  anio: number | null;
  eje: string | null;
  /** Dirección General responsable (clave: DGCOP, ILIFE…), o null si la base no la trae. */
  dg: string | null;
  /** Longitud registrada en la base (SIG SOBSE «long (km)»), en km; null si no la trae. */
  longitudKm: number | null;
  /** Nivel escolar registrado en SICOPS (columna obras.tipo: PRIMARIA, PREESCOLAR, SECUNDARIA, CAM, CAI); null si no lo trae. */
  nivelEscolar: string | null;
  /** Identificador de SICOPS (obras.identificador): en las escuelas es la CCT (09DPR2497Z); null si no lo trae. */
  identificador: string | null;
  /** Alcaldías donde está (la primera es la principal). */
  alcaldias: string[];
  /** Colonia que se muestra: la(s) Unidad(es) Territorial(es) IECM 2024 de su trazo («A», «A y B», «A, B y 3 más»);
   *  si la obra no tiene ubicación (o cae fuera de su alcaldía), la colonia registrada en la base. */
  colonia: string | null;
  /** Todas las UT 2024 que toca su trazo, de la que más abarca a la que menos (null si no tiene ubicación). */
  uts: string[] | null;
  /** Sectores de los cuadrantes que toca su trazo (25 nov 2026). No viene del API: lo calcula el «Crear reporte»
   *  (creador/sectores.ts) al elegir la ficha por sector; sin calcular, no está. */
  sectores?: string[] | null;
  /** Programa de origen en las bases, antes de la tabla de ejes (26 nov 2026); p. ej. un puente peatonal que la tabla manda a
   *  «Puente peatonal Huipulco-Estadio» sigue siendo de 'peatonales' para su meta. Sin la tabla, = programa. */
  origen?: string;
  /** Colonia tal como está registrada en la base. */
  coloniaRegistrada: string | null;
  ubicacion: string | null;
  /** Estatus capturado en SICOPS (o SIG SOBSE): SIN INICIAR, EN PROCESO, TERMINADA, INAUGURADA… No es el estatus ejecutivo. */
  estatus: string | null;
  /** Base de donde salen ubicación y detalle. */
  fuente: 'sig_sobse' | 'ps_sicops_final' | null;
  clave: string | null;
  /** Punto para ubicar la obra (en líneas y polígonos, un punto sobre ella). */
  coordenadas: [number, number] | null;
  /** De dónde salió la ubicación si no viene de la geometría de la base. */
  ubicacionDe: 'base' | 'google_maps' | null;
  fotos: string[];
  /** % de avance físico más reciente, su fecha (AAAA-MM-DD) y de dónde sale. */
  avance: number | null;
  avanceFecha: string | null;
  avanceDe: string | null;
  /** Terminada o inaugurada: se muestra 100 % y aquí queda lo que registraba la base (o null). */
  avancePorEstatus: boolean;
  avanceBase: number | null;
  /** Otros registros de la misma obra que se descartaron (avance menos reciente). */
  tambien: { fuente: string; clave: string; avance: number | null; fecha: string | null }[];
  /** Yólotl Anáhuac: la UT es parte de un polígono (pueblo); avance y alcances son los del polígono completo. */
  pueblo: { clave: string; id: string; nombre: string; cveut: string; hectareas: number; uts: number } | null;
  /** Alcances de obra (reportes_ps.alcances): concepto, acción, cantidad y unidad. */
  alcances: { concepto: string; accion: string | null; cantidad: number | null; unidad: string | null; tipo: string | null; fuente: string }[];
  /** Información general (reportes_ps.informacion_general): indicadores con valor o texto (sin ceros). */
  info: { indicador: string; valor: number | null; texto: string | null; unidad: string | null; fuente: string; fecha: string | null }[];
  orden: number;
}

export interface Datos {
  obras: Obra[];
  geometrias: Map<string, GeoJSON.Geometry>;
  capas: Capa[];
  generado: string | null;
  /** Huella de las obras (cargar.ts): la recarga automática solo cambia los datos si cambió. */
  huella?: string;
  /** Estatus ejecutivo de SICOPS en la API: cuándo se calculó; null = el servidor no lo manda (versión anterior). */
  estatusSicops?: { generado: string | null } | null;
}

const SIGLAS = new Set(['CDMX', 'SSC', 'IMSS', 'ISSSTE', 'UNAM', 'IPN', 'CETIS', 'CBTIS', 'CONALEP', 'DIF', 'INVI', 'RTP', 'CFE', 'CTM', 'FGJ', 'SEP', 'PILARES', 'CAM', 'CAI', 'CENDI', 'USAER', 'II', 'III', 'IV', 'VI', 'VII', 'VIII', 'IX', 'XI', 'XII']);
const MINUSCULAS = new Set(['de', 'del', 'la', 'las', 'los', 'y', 'e', 'el', 'en', 'a', 'con', 'por']);

/** «ESC. PRIM. BENITO JUAREZ» → «Esc. Prim. Benito Juarez»; conserva siglas y números romanos. */
export function tituloDe(nombre: string): string {
  let primera = true;
  return nombre
    .replace(/"([^"]*)"/g, '“$1”')
    .split(/(\s+|\/|-|\(|\)|“|”|\.|,)/)
    .map((p) => {
      if (/^\d+$/.test(p)) { primera = false; return p; }
      if (!/[A-Za-zÁÉÍÓÚÑÜáéíóúñü]/.test(p)) return p;
      const may = p.toUpperCase();
      let r: string;
      if (SIGLAS.has(may)) r = may;
      else if (!primera && MINUSCULAS.has(p.toLowerCase())) r = p.toLowerCase();
      else r = p.charAt(0).toUpperCase() + p.slice(1).toLowerCase();
      primera = false;
      return r;
    })
    .join('')
    .replace(/\bGustavo a\.? Madero\b/g, 'Gustavo A. Madero');
}

export const formatoEntero = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 0 });
/** Avance tal como viene en la base (26 nov 2026): sin redondear a entero; 99.9 se ve 99.9 %, no 100 %. Las bases traen hasta 2 decimales. */
export const textoAvance = (n: number) => `${(Math.round(n * 100) / 100).toLocaleString('es-MX', { maximumFractionDigits: 2 })}%`;

/** $2,006 millones / $1.97 millones / $28,505 */
export function formatoMonto(n: number): string {
  if (n >= 1e9) return `$${(n / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 0 })} millones`;
  if (n >= 1e6) return `$${(n / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 2 })} millones`;
  return `$${n.toLocaleString('es-MX', { maximumFractionDigits: 0 })}`;
}

export const enlaceGoogleMaps = ([lng, lat]: [number, number]) =>
  `https://www.google.com/maps/search/?api=1&query=${lat.toFixed(6)},${lng.toFixed(6)}`;

/** Filtros del explorador: estatus, años, Direcciones Generales y programas (vacío = todos; se pueden elegir varios). */
export interface Filtro {
  etapas: Etapa[]; anios: number[]; programas: string[];
  /** Direcciones Generales (clave: DGCOP, ILIFE…), debajo de los años (16 nov 2026). Vacío o sin el campo = todas. */
  dgs?: string[];
  /** «Otras obras» (programas fuera de los ejes) se muestran solo si se piden; al inicio, ocultas. */
  otras?: boolean;
  /** Colonia (UT 2024) elegida dentro de una alcaldía o desde el buscador (9 dic 2026). No se guarda en el equipo. */
  colonia?: ColoniaFiltro | null;
}
/** Colonia del filtro: `clave` = claveTexto del nombre; entra la obra si alguna de sus UT o de sus colonias registradas la trae. */
export interface ColoniaFiltro { clave: string; nombre: string; alcaldia: string; /** 'ut' (capa IECM 2024) o 'colonia' (registrada en la base); sin el campo, UT. */ tipo?: 'ut' | 'colonia' }
/** «UT Ajusco III» o «colonia Xoco», para los textos. */
export const textoZona = (c: ColoniaFiltro) => `${c.tipo === 'colonia' ? 'colonia' : 'UT'} ${c.nombre}`;
export const SIN_FILTRO: Filtro = { etapas: [], anios: [], programas: [], dgs: [], otras: false, colonia: null };
const CLAVES_COLONIA = new WeakMap<Obra, Set<string>>();
/** Claves de las colonias de una obra: sus UT 2024 (por ubicación) y las colonias registradas en la base. */
export function clavesColonia(o: Obra): Set<string> {
  let s = CLAVES_COLONIA.get(o);
  if (!s) {
    s = new Set([...(o.uts ?? []), ...separarColonias(o.coloniaRegistrada)].map(claveTexto).filter(Boolean));
    CLAVES_COLONIA.set(o, s);
  }
  return s;
}
const CLAVES_COLONIA_REG = new WeakMap<Obra, Set<string>>();
/** Solo las colonias registradas en la base (el desplegable «Colonia» de la alcaldía, 9 dic 2026). */
export function clavesColoniaRegistrada(o: Obra): Set<string> {
  let s = CLAVES_COLONIA_REG.get(o);
  if (!s) {
    s = new Set(separarColonias(o.coloniaRegistrada).map(claveTexto).filter(Boolean));
    CLAVES_COLONIA_REG.set(o, s);
  }
  return s;
}
/** Filtro guardado con la forma anterior (un solo estatus, sin Direcciones Generales) → la actual. */
/** Los estatus del modelo anterior (en_proceso, sin_iniciar…) ya no existen: se quitan del filtro, no se traducen. */
export function normalizarFiltro(f: Partial<Filtro> & { etapa?: string | null }): Filtro {
  const etapas = (Array.isArray(f.etapas) ? f.etapas : f.etapa ? [f.etapa] : []).filter((e): e is Etapa => ETAPA.has(e as Etapa));
  return { ...SIN_FILTRO, ...f, etapas, dgs: Array.isArray(f.dgs) ? f.dgs.filter((d) => typeof d === 'string') : [], colonia: null };
}

export const pasaFiltro = (o: Obra, f: Filtro) =>
  (!f.etapas.length || (!!o.etapa && f.etapas.includes(o.etapa))) && (!f.anios.length || (o.anio != null && f.anios.includes(o.anio))) && (!f.programas.length || f.programas.includes(o.programa)) &&
  (!f.dgs?.length || (!!o.dg && f.dgs.includes(o.dg))) &&
  (!f.colonia || (o.alcaldias.includes(f.colonia.alcaldia) && (f.colonia.tipo === 'colonia' ? clavesColoniaRegistrada(o) : clavesColonia(o)).has(f.colonia.clave))) &&
  (!!f.otras || !!lugarDe(o.programa).eje || f.programas.includes(o.programa));

/**
 * Metas por programa (obras comprometidas en el informe). Lo que falta para la meta y aún no está
 * registrado en las bases se muestra «por definir» (sin referencia geográfica): se suma al total del
 * programa, al marcador y al año indicado, pero no tiene estatus, ubicación ni Dirección General, así que
 * no cuenta si se filtra por estatus o por Dirección General.
 */
export const METAS: Record<string, { meta: number; anio: number }> = {
  parques: { meta: 52, anio: 2026 }, // Parques Alegría: 52, con 15 sin referencia en 2026 (6 nov 2026)
  peatonales: { meta: 130, anio: 2026 } // Puentes peatonales: 130, 66 en 2026 con 34 sin referencia (6 nov 2026)
};
/**
 * Metas «por definir»: 26 nov 2026 se quitaron del marcador; 1 dic 2026 el usuario pidió sumarlas otra vez para que el total
 * sea el de SICOPS (2,364 = 2,313 + 51). Cada una va en el eje de su programa y en su Dirección General (la misma regla de
 * SICOPS: la que más obras del programa tiene en el año de la meta; si no hay, en todos). Sin eje o sin DG no cuentan.
 */
export const SUMAR_POR_DEFINIR = true;
export interface PorDefinir { programa: string; meta: number; anio: number; registradas: number; faltan: number; dg: string | null }
export function porDefinir(obras: Obra[], f: Filtro): PorDefinir[] {
  return SUMAR_POR_DEFINIR ? calcularPorDefinir(obras, f) : [];
}
export function calcularPorDefinir(obras: Obra[], f: Filtro): PorDefinir[] {
  // 7 dic 2026: las metas por definir (sin frente) son «En planeación», como en SICOPS; con otro estatus elegido no entran.
  if (f.etapas.length && !f.etapas.includes('planeacion')) return [];
  const masComunDg = (l: Obra[]) => { const c = new Map<string, number>(); for (const o of l) if (o.dg) c.set(o.dg, (c.get(o.dg) ?? 0) + 1); return [...c].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null; };
  return Object.entries(METAS).flatMap(([programa, { meta, anio }]) => {
    if (f.programas.length && !f.programas.includes(programa)) return [];
    if (f.anios.length && !f.anios.includes(anio)) return [];
    // Cuentan por su programa de origen: las que la tabla de ejes manda a otro programa o fuera de los ejes siguen siendo de la meta.
    const propias = obras.filter((o) => (o.origen ?? o.programa) === programa);
    if (propias.length >= meta) return [];
    const dg = masComunDg(propias.filter((o) => o.anio === anio)) ?? masComunDg(propias);
    if (!dg || !lugarDe(programa).eje) return [];
    if (f.dgs?.length && !f.dgs.includes(dg)) return [];
    return [{ programa, meta, anio, registradas: propias.length, faltan: meta - propias.length, dg }];
  });
}
/** Reparto por DG de las obras y las metas por definir. */
export function porDgCon(obras: Obra[], faltan: { faltan: number; dg?: string | null }[]): { dg: Dg | null; n: number }[] {
  const c = new Map<string | null, number>();
  for (const o of obras) c.set(o.dg, (c.get(o.dg) ?? 0) + 1);
  for (const x of faltan) c.set(x.dg ?? null, (c.get(x.dg ?? null) ?? 0) + x.faltan);
  return [...c].map(([k, n]) => ({ dg: dgDe(k), n })).sort((a, b) => (a.dg ? 0 : 1) - (b.dg ? 0 : 1) || b.n - a.n);
}

/** Obras por alcaldía (una obra en dos alcaldías aparece en ambas), en orden alfabético. */
export function porAlcaldia(obras: Obra[]): { alcaldia: string; obras: Obra[] }[] {
  const grupos = new Map<string, Obra[]>();
  for (const o of obras) for (const a of o.alcaldias) grupos.set(a, [...(grupos.get(a) ?? []), o]);
  return [...grupos].map(([alcaldia, lista]) => ({ alcaldia, obras: lista })).sort((a, b) => a.alcaldia.localeCompare(b.alcaldia, 'es'));
}

/** Obras por programa, en el orden del catálogo. */
export function porPrograma(obras: Obra[]): { programa: Programa; obras: Obra[] }[] {
  return PROGRAMAS.map((programa) => ({ programa, obras: obras.filter((o) => o.programa === programa.id) })).filter((g) => g.obras.length);
}

/** Las obras de la FeatureCollection que entrega el API (server/). */
export function leerObras(fc: GeoJSON.FeatureCollection & { programas?: Programa[]; estatusDe?: { generado?: string | null } | null }): { obras: Obra[]; geometrias: Map<string, GeoJSON.Geometry>; estatusSicops: { generado: string | null } | null } {
  if (fc.programas?.length) registrarProgramas(fc.programas);
  const geometrias = new Map<string, GeoJSON.Geometry>();
  const obras = fc.features.map((f, orden) => {
    const p = (f.properties ?? {}) as Record<string, unknown>;
    const id = String(p.id);
    if (f.geometry) geometrias.set(id, f.geometry);
    return {
      id,
      nombre: String(p.nombre),
      titulo: tituloDe(String(p.nombre)),
      programa: String(p.programa),
      origen: p.origen ? String(p.origen) : String(p.programa),
      etapa: etapaDe(p.estatusObra),
      ...(p.sinInicioFisico === true ? { sinInicioFisico: true } : {}),
      ...(p.sinAvanceConContrato === true ? { sinAvanceConContrato: true } : {}),
      ...(p.seguimientoActivo === true ? { seguimientoActivo: true } : {}),
      ...(p.estatusCapturado && typeof p.estatusCapturado === 'object' ? { estatusCapturado: p.estatusCapturado as Obra['estatusCapturado'] } : {}),
      anio: typeof p.anio === 'number' ? p.anio : null,
      eje: (p.eje as string) || null,
      dg: (p.dg as string) || null,
      longitudKm: typeof p.longitudKm === 'number' ? p.longitudKm : null,
      nivelEscolar: typeof p.nivelEscolar === 'string' && p.nivelEscolar.trim() ? p.nivelEscolar.trim() : null,
      identificador: typeof p.identificador === 'string' && p.identificador.trim() ? p.identificador.trim() : null,
      alcaldias: (p.alcaldias as string[]) ?? [],
      ...(() => {
        const uts = Array.isArray(p.ut2024) && p.ut2024.length ? (p.ut2024 as string[]).map((u) => tituloDe(String(u))) : null;
        const registrada = p.colonia ? tituloDe(String(p.colonia)) : null;
        const corta = uts ? (uts.length <= 2 ? uts.join(' y ') : `${uts.slice(0, 2).join(', ')} y ${uts.length - 2} más`) : null;
        return { colonia: corta ?? registrada, uts, coloniaRegistrada: registrada };
      })(),
      ubicacion: p.ubicacion ? tituloDe(String(p.ubicacion)) : null,
      estatus: (p.estatus as string) || null,
      fuente: (p.fuente as Obra['fuente']) ?? null,
      clave: (p.clave as string) || null,
      coordenadas: Array.isArray(p.punto) ? (p.punto as [number, number]) : null,
      ubicacionDe: (p.ubicacionDe as Obra['ubicacionDe']) ?? null,
      fotos: (p.fotos as string[]) ?? [],
      avance: typeof p.avance === 'number' ? p.avance : null,
      avanceFecha: (p.avanceFecha as string) || null,
      avanceDe: (p.avanceDe as string) || null,
      avancePorEstatus: p.avancePorEstatus === true,
      avanceBase: typeof p.avanceBase === 'number' ? p.avanceBase : null,
      tambien: (p.tambien as Obra['tambien']) ?? [],
      alcances: (p.alcances as Obra['alcances']) ?? [],
      pueblo: (p.pueblo as Obra['pueblo']) ?? null,
      info: (p.info as Obra['info']) ?? [],
      orden
    } satisfies Obra;
  });
  return { obras, geometrias, estatusSicops: fc.estatusDe ? { generado: fc.estatusDe.generado ?? null } : null };
}
