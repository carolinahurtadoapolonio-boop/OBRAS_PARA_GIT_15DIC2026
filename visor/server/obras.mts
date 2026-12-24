// Obras del visor leídas EN VIVO de reportes_ps (base unificada de sig_sobse + SICOPS,
// que el servicio reportes-ps-sync reconstruye cada 3 minutos). SOLO LECTURA.
//
// Qué se toma tal cual de reportes_ps (no se recalcula):
//   - una fila por obra (el cruce entre las dos fuentes ya viene hecho),
//   - avance_pct (el avance correcto, ya resuelto de la fuente que corresponde).
// Qué se agrega aquí, para el visor:
//   - id estable: clave_unica (obras.id cambia en cada refresco y NUNCA se usa como referencia),
//   - programa: programa_texto; si viene vacío (obras que solo están en SICOPS), el nombre del
//     catálogo de SICOPS por programa_id_sicops (programas_sicops.json),
//   - fotos: las URL de reportes_ps son rutas del backend de SICOPS (/uploads/…): se les antepone
//     su dominio,
//   - ubicación de la liga de Google Maps si la obra no tiene geometría (caché google_maps.json),
//   - regla del visor: obra terminada o inaugurada = 100 % (lo que traía la base va en avanceBase).

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import type pg from 'pg';
import { CONOCIDOS, PALETA_PROGRAMAS, alcaldiasDe, comparable, etapaDe, programaDe, tituloDe, type Programa } from '../src/obras/modelo.ts';
import { leerTabla, nombreBonito, normTabla, reglaDe, type Regla } from './ejesTabla.mts';

export const SICOPS_ARCHIVOS = 'https://srv1574556.hstgr.cloud/ps-sicops';
const MAX_FOTOS = 24;

/** La consulta completa en UNA sentencia: lee una foto consistente aunque la tabla se reconstruya a la vez. */
const CONSULTA = `
  select o.clave_unica, o.sig_sobse_tabla, o.sig_sobse_id, o.sicops_id, o.nombre_obra, o.programa_texto, o.programa_id_sicops,
         o.dg_texto, o.dg_id_sicops, o.longitud_km, to_jsonb(o)->>'nivel_escolar' nivel_escolar, to_jsonb(o)->>'identificador' identificador,
         o.nombre_eje, to_jsonb(o)->>'clave_eje' clave_eje, o.estatus, o.anio, o.alcaldia, o.colonia, o.calle, o.url_google_maps,
         ST_AsGeoJSON(ST_SimplifyPreserveTopology(o.geom, 0.00001), 6)::json geometria,
         case when o.geom is not null and not ST_IsEmpty(o.geom)
              then json_build_array(round(ST_X(ST_PointOnSurface(o.geom))::numeric, 6), round(ST_Y(ST_PointOnSurface(o.geom))::numeric, 6)) end punto,
         o.monto, o.avance_pct, o.avance_pct_sicops, o.avance_real_sig_sobse, o.avance_actualizado_en, o.sincronizado_en,
         (select coalesce(json_agg(f.url), '[]'::json) from (
            select url from fotos f where f.obra_id = o.id and f.url ~* '\\.(jpe?g|png|webp)$' order by f.id desc limit ${MAX_FOTOS}
          ) f) fotos,
         (select coalesce(json_agg(json_build_object('c', a.concepto, 'a', a.accion, 'n', a.cantidad, 'u', a.unidad_medida, 't', a.tipo_alcance, 'f', a.fuente) order by a.id), '[]'::json)
            from alcances a where a.obra_id = o.id) alcances,
         (select coalesce(json_agg(json_build_object('i', g.indicador, 'n', g.valor_numero, 'x', g.valor_texto, 'u', g.unidad_medida, 'f', g.fuente, 'd', g.actualizado_en) order by g.id), '[]'::json)
            from informacion_general g where g.obra_id = o.id) info
    from obras o
   where o.fecha_baja is null and coalesce(o.estatus, '') not ilike 'CANCELAD%'`;

interface Fila {
  clave_unica: string; sig_sobse_tabla: string | null; sig_sobse_id: string | null; sicops_id: string | null;
  nombre_obra: string | null; programa_texto: string | null; programa_id_sicops: number | null; nombre_eje: string | null;
  /** clave_eje de reportes_ps (CUIDADO, ESPACIO_PUBLICO, …); null si la columna no existe o viene vacía. */
  clave_eje?: string | null;
  /** Programa de SIG SOBSE (en las unificadas SICOPS + SIG, el de SIG). */
  programa_sig?: string | null;
  dg_texto: string | null; dg_id_sicops: number | null; longitud_km: string | number | null;
  /** Nivel escolar de SICOPS (obras.tipo, copiado por la sincronización); null si no lo trae. */
  nivel_escolar: string | null;
  /** Identificador de SICOPS (obras.identificador; en escuelas, la CCT), copiado por la sincronización; null si no lo trae. */
  identificador: string | null;
  estatus: string | null; anio: number | null; alcaldia: string | null; colonia: string | null; calle: string | null; url_google_maps: string | null;
  geometria: GeoJSON.Geometry | null; punto: [string, string] | null;
  monto: string | null; avance_pct: string | null; avance_pct_sicops: string | null; avance_real_sig_sobse: string | null;
  avance_actualizado_en: Date | null; sincronizado_en: Date | null; fotos: string[];
  alcances: { c: string | null; a: string | null; n: string | number | null; u: string | null; t: string | null; f: string }[];
  info: { i: string | null; n: string | number | null; x: string | null; u: string | null; f: string; d: string | null }[];
}

const fuenteNombre = (f: string) => (f === 'ps_sicops_final' ? 'SICOPS' : f === 'sig_sobse' ? 'SIG SOBSE' : f);

/** Alcances de obra (tabla alcances), tal cual; solo se omiten filas sin concepto ni cantidad. */
function alcancesDe(r: Fila) {
  return (r.alcances ?? [])
    .filter((a) => (a.c ?? '').trim() || a.n != null)
    .map((a) => ({
      concepto: (a.c ?? '').trim(), accion: (a.a ?? '').trim() || null, cantidad: num(a.n), unidad: (a.u ?? '').trim() || null,
      // «SIN CLASIFICAR» es lo que trae casi todo: solo se conserva EJECUTADO / PROYECTADO.
      tipo: a.t && !/SIN CLASIFICAR/i.test(a.t) ? a.t : null, fuente: fuenteNombre(a.f)
    }));
}

/**
 * Información general (tabla informacion_general). Un 0 es un campo sin capturar (p. ej. 997 montos
 * en 0): se omite. Si el mismo indicador viene de las dos fuentes, queda el más reciente (luego SICOPS).
 */
function infoDe(r: Fila) {
  const porIndicador = new Map<string, { indicador: string; valor: number | null; texto: string | null; unidad: string | null; fuente: string; fecha: string | null }>();
  for (const g of r.info ?? []) {
    const valor = num(g.n), texto = (g.x ?? '').trim() || null;
    if (!g.i || (!texto && (valor == null || valor === 0))) continue;
    const x = { indicador: g.i.trim(), valor: texto ? null : valor, texto, unidad: (g.u ?? '').trim() || null, fuente: fuenteNombre(g.f), fecha: g.d ? String(g.d).slice(0, 10) : null };
    const k = `${x.indicador}|${x.unidad ?? ''}`;
    const y = porIndicador.get(k);
    if (!y || (x.fecha ?? '') > (y.fecha ?? '') || ((x.fecha ?? '') === (y.fecha ?? '') && x.fuente === 'SICOPS')) porIndicador.set(k, x);
  }
  // Sin monto en información general (Cablebús, Trolebús, Tren Ligero, Metrobús…), el de la obra (obras.monto).
  const lista = [...porIndicador.values()];
  const monto = num(r.monto);
  if (monto && monto > 0 && !lista.some((x) => /PESOS/i.test(x.unidad ?? '') && x.valor)) {
    lista.unshift({ indicador: 'MONTO DE INVERSION', valor: monto, texto: null, unidad: 'PESOS', fuente: r.sig_sobse_id != null ? 'SIG SOBSE' : 'SICOPS', fecha: null });
  }
  return lista;
}

export interface Coleccion extends GeoJSON.FeatureCollection {
  generado: string | null;
  sincronizado: string | null;
  /** 'tabla' (26 nov 2026): eje y programa salen de server/eje_programas.csv; cada programa trae `eje` (número o null). */
  ejesDe?: 'tabla';
  /** Estatus ejecutivo de SICOPS (7 dic 2026): cuándo se calculó. Sin el campo, la API no tiene el archivo y no hay estatus. */
  estatusDe?: { generado: string | null; regla: string | null };
  programas: (Programa & { n: number })[];
}

/**
 * Estatus ejecutivo de SICOPS (7 dic 2026). Lo calcula SICOPS (utils/estatusObra.js) y lo deja en un archivo
 * estatus-sicops/estatus_visor.js (cron cada 5 min, solo lectura). Aquí NO se calcula: solo se lee.
 *   obras: { [obras.id de SICOPS]: [estatusObra, sinInicioFisico, sinAvanceConContrato, seguimientoActivo, obras.estatus capturado] }
 *   sig:   { [clave_unica]: estatusObra } de las obras solo de SIG SOBSE cuyo estatus capturado ya define la categoría
 *          (terminada, inaugurada, cancelada: en la regla de SICOPS esas tres dependen solo de lo capturado).
 * Sin archivo (o ilegible) → null: las obras van sin estatus («Sin clasificar») y la página avisa.
 */
export interface EstatusSicops { generado: string | null; regla: string | null; obras: Record<string, [string, boolean, boolean, boolean, string | null]>; sig: Record<string, string> }
export function leerEstatusSicops(archivo: string): EstatusSicops | null {
  try {
    const j = JSON.parse(readFileSync(archivo, 'utf8'));
    if (!j || typeof j.obras !== 'object' || j.obras === null) return null;
    return { generado: typeof j.generado === 'string' ? j.generado : null, regla: typeof j.regla?.sha256 === 'string' ? j.regla.sha256.slice(0, 12) : null, obras: j.obras, sig: j.sig && typeof j.sig === 'object' ? j.sig : {} };
  } catch {
    return null;
  }
}

// ── Archivos de apoyo (junto al servidor) ──────────────────────────────────
function leerJson<T>(dir: string, nombre: string, vacio: T): T {
  const f = path.join(dir, nombre);
  return existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')) as T) : vacio;
}

// ── Unidades territoriales (IECM 2024): «Colonia (UT)» de cada obra con ubicación ──
// Pedido del 8 nov 2026: las colonias del visor son las UT 2024 (ARCHIVOS DE TRABAJO /COLONIAS).
// Se cruzan con el trazo de la obra: punto → su UT; línea → las UT que recorre; polígono → las UT que cubre.
// Solo cuentan las UT de la alcaldía de la obra; si el trazo cae fuera de ella, se usa la colonia registrada.
type Ut = { ut: string; alcaldia: string; anillos: number[][][][]; caja: [number, number, number, number] };
const sinAcentos = (t: string) => t.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]/g, '');
function prepararUts(fs: { properties: { ut: string; alcaldia: string }; geometry: { coordinates: number[][][][] } }[]): Ut[] {
  return fs.map((f) => {
    const pts = f.geometry.coordinates.flat(2);
    const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
    return { ut: f.properties.ut, alcaldia: sinAcentos(f.properties.alcaldia), anillos: f.geometry.coordinates, caja: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  });
}
function dentroAnillo(p: number[], a: number[][]) {
  let c = false;
  for (let i = 0, j = a.length - 1; i < a.length; j = i++) {
    const [xi, yi] = a[i], [xj, yj] = a[j];
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}
const dentroPoligono = (p: number[], poli: number[][][]) => dentroAnillo(p, poli[0]) && !poli.slice(1).some((h) => dentroAnillo(p, h));
const utDePunto = (uts: Ut[], p: number[]) => uts.find((u) => p[0] >= u.caja[0] && p[0] <= u.caja[2] && p[1] >= u.caja[1] && p[1] <= u.caja[3] && u.anillos.some((poli) => dentroPoligono(p, poli)));
/**
 * UT 2024 de la obra, de la que más abarca a la que menos. Muestras: el punto; las líneas cada ~40 m;
 * los polígonos con una malla de hasta ~400 puntos interiores (no el borde, que toca a las vecinas).
 * Polígonos: se descartan las UT con menos del 5 % de las muestras (roces de borde); líneas: toda UT recorrida ~120 m. `fuera`: el trazo cae en otra alcaldía.
 */
function utsDeGeometria(uts: Ut[], g: GeoJSON.Geometry | null, punto: [number, number] | null, alcaldias: string[]): { uts: string[]; fuera: boolean } {
  if (!uts.length || !g) return { uts: [], fuera: false };
  const muestras: number[][] = [];
  const recorrer = (linea: number[][]) => {
    for (let i = 0; i < linea.length; i++) {
      muestras.push(linea[i]);
      const b = linea[i + 1];
      if (!b) continue;
      const pasos = Math.min(200, Math.floor(Math.hypot(b[0] - linea[i][0], b[1] - linea[i][1]) / 0.0004));
      for (let k = 1; k < pasos; k++) muestras.push([linea[i][0] + ((b[0] - linea[i][0]) * k) / pasos, linea[i][1] + ((b[1] - linea[i][1]) * k) / pasos]);
    }
  };
  const cubrir = (poli: number[][][]) => {
    const xs = poli[0].map((p) => p[0]), ys = poli[0].map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const paso = Math.max((x1 - x0) / 20, (y1 - y0) / 20, 0.00005);
    let n = 0;
    for (let x = x0 + paso / 2; x < x1; x += paso) for (let y = y0 + paso / 2; y < y1; y += paso) if (dentroPoligono([x, y], poli)) { muestras.push([x, y]); n++; }
    if (!n) recorrer(poli[0]);
  };
  const ver = (x: GeoJSON.Geometry) => {
    if (x.type === 'Point') muestras.push(x.coordinates);
    else if (x.type === 'MultiPoint') muestras.push(...x.coordinates);
    else if (x.type === 'LineString') recorrer(x.coordinates);
    else if (x.type === 'MultiLineString') x.coordinates.forEach(recorrer);
    else if (x.type === 'Polygon') cubrir(x.coordinates);
    else if (x.type === 'MultiPolygon') x.coordinates.forEach(cubrir);
    else if (x.type === 'GeometryCollection') x.geometries.forEach(ver);
  };
  ver(g);
  if (!muestras.length && punto) muestras.push(punto);
  const propias = new Set(alcaldias.map(sinAcentos));
  const cuenta = new Map<string, number>();
  let total = 0, ajenas = 0;
  for (const p of muestras) {
    const u = utDePunto(uts, p);
    if (!u) continue;
    total++;
    if (propias.size && !propias.has(u.alcaldia)) { ajenas++; continue; }
    cuenta.set(u.ut, (cuenta.get(u.ut) ?? 0) + 1);
  }
  const enAlcaldia = total - ajenas;
  // Líneas: toda UT por la que pase ~120 m (3 muestras), sin importar el largo de la ruta (9 nov 2026: con un % mínimo,
  // La Gran Tenochtitlan quedaba con una sola colonia). Polígonos: se descartan roces de borde (< 5 %).
  const esLinea = /Line/.test(g.type) || (g.type === 'GeometryCollection' && g.geometries.some((x) => /Line/.test(x.type)));
  const lista = [...cuenta].sort((a, b) => b[1] - a[1]).filter(([, n], i) => i === 0 || (esLinea ? n >= 3 : n >= enAlcaldia * 0.05)).map(([ut]) => ut);
  return { uts: lista, fuera: total > 0 && enAlcaldia === 0 };
}

// ── Programas (misma regla que tenía exportar.mts) ─────────────────────────
// Clave de programa sin artículos ni «mantenimiento / rehabilitación / construcción»
// («1,2,3 POR MI ESCUELA…» = «123 POR MI ESCUELA…»).
const VACIAS = new Set('DE DEL A LOS LAS LA Y EL EN O MANTENIMIENTO REHABILITACION CONSTRUCCION'.split(' '));
const claveTexto = (p: string) => comparable(p).replace(/\b1 2 3\b/g, '123').split(' ').filter((w) => !VACIAS.has(w)).join(' ');
export function familia(p: string): string {
  const t = comparable(p);
  // Darle mantenimiento a una UTOPÍA no es construirla: «Mantenimiento a UTOPÍAS» es otro programa
  // (sin esto, la regla de abajo los juntaba y Construcción de UTOPÍAS contaba 72 en vez de 56).
  if (t.includes('UTOPIA') && t.includes('MANTENIMIENTO')) return 'mantenimiento-utopias';
  // Construir un mercado o captar agua de lluvia en él no es darle mantenimiento: programa aparte.
  if (!t.includes('CONSTRUCCION DE MERCADOS') && !t.includes('CAPTACION')) {
    const conocido = programaDe(p);
    if (conocido) return conocido;
  }
  return claveTexto(p).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'sin-programa';
}

// ── Google Maps (obras sin geometría) ──────────────────────────────────────
const enCdmx = (p: [number, number] | null) => (p && p[0] > -99.4 && p[0] < -98.9 && p[1] > 19 && p[1] < 19.6 ? p : null);
function coordenadasDeUrl(u: string): [number, number] | null {
  const d = decodeURIComponent(u);
  const m = d.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) ?? d.match(/\/(?:search|place)\/(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/) ?? d.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/) ?? d.match(/[?&]q(?:uery)?=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/);
  return enCdmx(m ? [Number(m[2]), Number(m[1])] : null);
}
async function resolverCorta(url: string): Promise<[number, number] | null> {
  let destino = url;
  try {
    for (let i = 0; i < 4 && /goo\.gl|app\.goo/.test(destino); i++) {
      const r = await fetch(destino, { redirect: 'manual', signal: AbortSignal.timeout(8000) });
      const sig = r.headers.get('location');
      if (!sig) break;
      destino = sig;
    }
  } catch { /* sin red: queda sin punto */ }
  return coordenadasDeUrl(destino);
}

const num = (x: unknown) => (x === null || x === undefined || x === '' || !Number.isFinite(Number(x)) ? null : Math.round(Number(x) * 100) / 100);
const dia = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);

/**
 * La misma obra registrada en las dos fuentes con nombres distintos que reportes_ps no cruzó
 * (no está en `correspondencia`): un registro SOLO de SIG SOBSE y otro SOLO de SICOPS con la
 * MISMA clave_unica y la misma alcaldía. Se unen en una sola obra: manda SICOPS (nombre,
 * programa, estatus, avance; así lo pidió la revisión), y lo que le falte se toma de SIG SOBSE
 * (geometría, colonia, monto, información general, alcances, fotos).
 * Casos al 6 nov 2026: Centro Integral de Bienestar y Convivencia Animal Xolotl
 * (SIG punto 4012 + SICOPS 950) y Hospital de Policías (SIG punto 3208 + SICOPS 663).
 */
export const unificadas: string[] = [];
function unificarPorClave(filas: Fila[]): Fila[] {
  const porClave = new Map<string, Fila[]>();
  for (const f of filas) porClave.set(f.clave_unica, [...(porClave.get(f.clave_unica) ?? []), f]);
  const fuera = new Set<Fila>();
  const salida: Fila[] = [];
  unificadas.length = 0;
  for (const grupo of porClave.values()) {
    if (grupo.length !== 2) continue;
    const sic = grupo.find((f) => f.sicops_id != null && f.sig_sobse_id == null);
    const sig = grupo.find((f) => f.sig_sobse_id != null && f.sicops_id == null);
    if (!sic || !sig || comparable(sic.alcaldia ?? '') !== comparable(sig.alcaldia ?? '')) continue;
    salida.push({
      ...sic,
      sig_sobse_tabla: sig.sig_sobse_tabla, sig_sobse_id: sig.sig_sobse_id,
      nombre_eje: sic.nombre_eje ?? sig.nombre_eje, clave_eje: sic.clave_eje || sig.clave_eje || null, programa_sig: sig.programa_texto, anio: sic.anio ?? sig.anio,
      colonia: sic.colonia ?? sig.colonia, calle: sic.calle ?? sig.calle, url_google_maps: sic.url_google_maps ?? sig.url_google_maps,
      geometria: sic.geometria ?? sig.geometria, punto: sic.punto ?? sig.punto,
      monto: sic.monto ?? sig.monto,
      dg_texto: sig.dg_texto ?? sic.dg_texto, dg_id_sicops: sic.dg_id_sicops ?? sig.dg_id_sicops,
      longitud_km: sic.longitud_km ?? sig.longitud_km,
      avance_pct: sic.avance_pct ?? sig.avance_pct, avance_real_sig_sobse: sig.avance_pct,
      avance_actualizado_en: sic.avance_actualizado_en ?? sig.avance_actualizado_en,
      fotos: [...(sic.fotos ?? []), ...(sig.fotos ?? [])],
      alcances: [...(sic.alcances ?? []), ...(sig.alcances ?? [])],
      info: [...(sic.info ?? []), ...(sig.info ?? [])]
    });
    fuera.add(sic); fuera.add(sig);
    unificadas.push(`${sic.nombre_obra} (SICOPS ${sic.sicops_id}) + ${sig.nombre_obra} (SIG ${sig.sig_sobse_tabla} ${sig.sig_sobse_id})`);
  }
  return [...filas.filter((f) => !fuera.has(f)), ...salida];
}

/**
 * Dirección General de la obra: el texto de SIG SOBSE (DGCOP, ILIFE…) y, si no lo trae, el catálogo
 * de SICOPS (catalogo_dgs, 8 nov 2026). Si las dos bases difieren (6 obras), manda SIG SOBSE.
 */
const DG_SICOPS: Record<number, string> = { 1: 'DGCOP', 2: 'DGOT', 3: 'DGPEST', 4: 'DGSUS', 5: 'DGOIV', 6: 'ILIFE' };
const DG_CONOCIDAS = new Set(Object.values(DG_SICOPS));
function dgDe(r: Fila): string | null {
  const t = (r.dg_texto ?? '').trim().toUpperCase();
  if (DG_CONOCIDAS.has(t)) return t;
  return (r.dg_id_sicops != null && DG_SICOPS[r.dg_id_sicops]) || (t || null);
}

/**
 * Obras que la revisión asigna a un programa distinto del de la base (por clave_unica).
 * Eje 3 (economía local y empleo): tres «Obras adicionales» de SIG SOBSE, cada una como su propio programa.
 */
const PROGRAMA_POR_CLAVE: Record<string, string> = {
  PLATSOBSE_DGCOP_OBRAS_ADIC_AGENCIA_DEL_EMPLEO_2: 'agencia-empleo',
  PLATSOBSE_DGCOP_OBRAS_ADIC_ALDEA_JUVENIL_3: 'aldea-juvenil',
  PLATSOBSE_DGCOP_OBRAS_ADIC_CENTRAL_DE_ABASTOS_DEMOLICION_4: 'central-abastos-demolicion',
  // Mercado CETRAM Huipulco (2025): en SIG viene como «Mercados públicos»; cuenta en Mercados (269, 6 nov 2026).
  PLATSOBSE_DGCOP_MTTO_MERCADOS_MERCADO_CETRAM_HUIPULCO_65: 'mercados',
  // Levantamiento topográfico de los puentes atirantados (SICOPS 2026, sin ubicación): no es un puente. Va en
  // «Otras acciones» (se ve, no se suma) para que Puentes vehiculares quede en 133, como pidió el usuario (13 nov 2026).
  PLATSOBSE_DGOT_PUENTES_VEHICULARES_LEVANTAMIENTO_MONITOREO_TOPOGRAFICO_ATIRANTADOS: 'levantamiento-puentes-atirantados'
};
/**
 * Obras que la revisión asigna a una Dirección General distinta de la de la base (por clave_unica).
 * Pasos a desnivel «utópicos» de Cuauhtémoc (SIG SOBSE 2026): en SIG vienen con DGCOP; el área pidió pasarlos a DGOT
 * (18 nov 2026), como los otros 8 pasos a desnivel. Su clave ya dice DGOT.
 */
const DG_POR_CLAVE: Record<string, string> = {
  PLATSOBSE_DGOT_PASOS_UTOPICOS_ALFREDO_CHAVERO: 'DGOT',
  PLATSOBSE_DGOT_PASOS_UTOPICOS_DAVALOS: 'DGOT',
  PLATSOBSE_DGOT_PASOS_UTOPICOS_FERNANDO_RAMIREZ: 'DGOT',
  PLATSOBSE_DGOT_PASOS_UTOPICOS_PINO_SUAREZ: 'DGOT',
  PLATSOBSE_DGOT_PASOS_UTOPICOS_TLAXCOAQUE: 'DGOT'
};
/**
 * (12 nov 2026) Desde el 12 nov el sincronizador une por clave única a Xolotl (SIG punto 4012 + SICOPS 950) y al
 * Hospital de Policías (SIG punto 3208 + SICOPS 663), que antes unía `unificarPorClave` aquí. Su programa sigue
 * siendo el de SICOPS, como pidió la revisión: en SIG SOBSE vienen como «Centro de rehabilitación animal» y
 * «Obras adicionales» (esta última no cuenta en ningún eje y la obra salía de la ficha).
 */
const PROGRAMA_DE_SICOPS = new Set([
  'PLATSOBSE_DGSUS_nan_CENTRO DE REHABILITACION ANIMAL XOLOTL_CR1',
  'PLATSOBSE_DGCOP_OBRAS_ADIC_HOSPITAL_DE_POLICIAS_DEMOLICIONES_Y_REHUBICACION_DE_OFICINAS_1'
]);
/**
 * Registros que no se muestran (observaciones del 6 nov 2026, 12:45 h): frentes de puentes vehiculares de
 * SICOPS sin ubicación que no forman parte de la cuenta del informe (133 vehiculares, 33 en 2026).
 * Solo se dejan fuera del visor; en las bases no se toca nada.
 */
const FUERA_DEL_VISOR = new Set([
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_AV_PACIFICO',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CALLE_SANTIAGO_ESQUINA_CON_TLALPAN',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CUADRANTE_CENTRO_PUENTES_VEHICULARES_POR_EMERGENCIA',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CUADRANTE_NORTE_PUENTES_VEHICULARES_POR_EMERGENCIA',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CUADRANTE_ORIENTE_PUENTES_VEHICULARES_POR_EMERGENCIA',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CUADRANTE_PONIENTE_PUENTES_VEHICULARES_POR_EMERGENCIA',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_CUADRANTE_SUR_PUENTES_VEHICULARES_POR_EMERGENCIA',
  'PLATSOBSE_DGOT_PUENTES_VEHICULARES_TREBOL_CONSTITUCION_DE_1917'
]);
const NOMBRE_PROGRAMA: Record<string, string> = {
  'agencia-empleo': 'Agencia del Empleo',
  'aldea-juvenil': 'Aldea Juvenil',
  'central-abastos-demolicion': 'Central de Abastos (demolición)',
  'levantamiento-puentes-atirantados': 'Levantamiento y monitoreo topográfico de puentes atirantados'
};

/** Comentarios de SICOPS para el creador (1 dic 2026): los deja reportes-ps-sync en un archivo. Solo con sesión de
 *  administrador; no van en /obras. De cada programa de SICOPS se dan las claves de sus obras, para ubicarlo en el visor. */
export interface ComentariosSicops {
  programas: { id: string; programaId: number; programa: string | null; semana: string | null; dg: string | null; texto: string; clave: string | null }[];
  obras: { clave: string; texto: string }[];
  claves: Record<string, string[]>;
}
export async function comentariosSicops(pool: pg.Pool, archivo: string): Promise<ComentariosSicops> {
  if (!existsSync(archivo)) return { programas: [], obras: [], claves: {} };
  const j = JSON.parse(readFileSync(archivo, 'utf8')) as { programas?: Record<string, unknown>[]; obras?: Record<string, unknown>[] };
  const t = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const programas = (j.programas ?? []).filter((x) => t(x.texto)).map((x) => ({ id: String(x.id), programaId: Number(x.programa_id), programa: t(x.programa), semana: t(x.semana), dg: t(x.dg), texto: t(x.texto)!, clave: t(x.clave) }));
  const obras = (j.obras ?? []).filter((x) => t(x.clave) && t(x.texto)).map((x) => ({ clave: t(x.clave)!, texto: t(x.texto)! }));
  const ids = [...new Set(programas.map((x) => x.programaId).filter(Number.isFinite))];
  const claves: Record<string, string[]> = {};
  if (ids.length) {
    const { rows } = await pool.query<{ p: number; clave: string }>('select programa_id_sicops p, trim(clave_unica) clave from obras where fecha_baja is null and clave_unica is not null and programa_id_sicops = any($1)', [ids]);
    for (const r of rows) (claves[r.p] ??= []).push(r.clave);
  }
  return { programas, obras, claves };
}

export class FuenteObras {
  private catalogo: Record<string, string>;
  private gmaps: Record<string, [number, number] | null>;
  private gmapsCambio = false;
  /** Yólotl Anáhuac por Unidad Territorial (IECM 2022) recortada a su polígono: server/yolotl_ut.geojson. */
  /** Unidades territoriales IECM 2024 (server/ut_cdmx_2024.geojson): «Colonia (UT)» de cada obra. */
  private uts: Ut[];
  private yolotl: { geometry: GeoJSON.Geometry; properties: { pueblo_clave: string; pueblo: string; cveut: string; ut: string; hectareas: number; punto: [number, number] } }[];

  /** Tabla de ejes y programas del área (server/eje_programas.csv). Vacía = como antes (eje por programa en el visor). */
  private reglas: Regla[];

  constructor(private pool: pg.Pool, private dir: string, private archivoEstatus = path.join(dir, 'estatus_sicops.json')) {
    this.reglas = existsSync(path.join(dir, 'eje_programas.csv')) ? leerTabla(readFileSync(path.join(dir, 'eje_programas.csv'), 'utf8')) : [];
    this.catalogo = leerJson(dir, 'programas_sicops.json', { programas: {} as Record<string, string> }).programas;
    this.gmaps = leerJson(dir, 'google_maps.json', {} as Record<string, [number, number] | null>);
    this.yolotl = leerJson(dir, 'yolotl_ut.geojson', { features: [] as FuenteObras['yolotl'] }).features;
    this.uts = prepararUts(leerJson(dir, 'ut_cdmx_2024.geojson', { features: [] as Parameters<typeof prepararUts>[0] }).features);
  }

  /** Punto de la liga de Google Maps (de la caché; las ligas cortas nuevas se resuelven, hasta 20 por vuelta). */
  private async puntoGoogle(url: string, presupuesto: { n: number }): Promise<[number, number] | null> {
    if (url in this.gmaps) return this.gmaps[url];
    const directo = coordenadasDeUrl(url);
    if (directo || !/goo\.gl|app\.goo/.test(url)) return directo;
    if (presupuesto.n-- <= 0) return null;
    this.gmaps[url] = await resolverCorta(url);
    this.gmapsCambio = true;
    return this.gmaps[url];
  }

  async leer(): Promise<Coleccion> {
    const rows = unificarPorClave((await this.pool.query<Fila>(CONSULTA)).rows).filter((r) => !FUERA_DEL_VISOR.has(r.clave_unica));

    // id estable y único: clave_unica; si dos filas la comparten, se distingue con el id de su fuente.
    const veces = new Map<string, number>();
    for (const r of rows) veces.set(r.clave_unica, (veces.get(r.clave_unica) ?? 0) + 1);
    const idDe = (r: Fila) =>
      veces.get(r.clave_unica)! === 1 ? r.clave_unica : `${r.clave_unica}~${r.sicops_id ? `sicops-${r.sicops_id}` : `sig-${r.sig_sobse_tabla}-${r.sig_sobse_id}`}`;
    const deSicops = (r: Fila) => (r.programa_id_sicops != null ? this.catalogo[String(r.programa_id_sicops)] : null);
    const programaTexto = (r: Fila) => (PROGRAMA_DE_SICOPS.has(r.clave_unica) && deSicops(r)) || r.programa_texto || deSicops(r) || '';

    // Programa «de origen» (como siempre) y fila de la tabla de ejes (26 nov 2026).
    const actual = (r: Fila) => PROGRAMA_POR_CLAVE[r.clave_unica] ?? familia(programaTexto(r));
    const tabla = this.reglas.length > 0;
    const reglaFila = new Map<Fila, Regla | null>();
    if (tabla) for (const r of rows) reglaFila.set(r, reglaDe(this.reglas, { programaSig: r.programa_sig !== undefined ? r.programa_sig : r.programa_texto, programaSicops: deSicops(r), programaSicopsId: r.programa_id_sicops, nombre: r.nombre_obra ?? '' }));
    // Cada programa de la tabla (eje + PROGRAMA CORRECTO) toma el id del programa de origen que más obras le aporta
    // (así conserva icono, color y metas); si ese id ya lo tomó otro, uno nuevo. Las obras sin fila quedan con su id de
    // origen, o «<id>-sin-eje» si ese id ya es de un programa de la tabla.
    const claveRegla = (g: Regla) => `${g.eje}|${normTabla(g.programa)}`;
    const grupos = new Map<string, { regla: Regla; n: number; ids: Map<string, number> }>();
    for (const [r, g] of reglaFila) {
      if (!g) continue;
      const x = grupos.get(claveRegla(g)) ?? { regla: g, n: 0, ids: new Map<string, number>() };
      x.n++;
      x.ids.set(actual(r), (x.ids.get(actual(r)) ?? 0) + 1);
      grupos.set(claveRegla(g), x);
    }
    const idDeGrupo = new Map<string, string>();
    const usados = new Set<string>();
    // Primero los programas «generales» de la tabla (filas sin condición); los que solo existen por condición por obra
    // (p. ej. Intervención integral de Santa Úrsula, Obras adicionales) llevan id propio y no le quitan el suyo a nadie.
    const general = new Set(this.reglas.filter((g) => !g.cond.length).map(claveRegla));
    for (const [k, x] of [...grupos].sort((a, b) => Number(general.has(b[0])) - Number(general.has(a[0])) || b[1].n - a[1].n || a[0].localeCompare(b[0]))) {
      const mejor = general.has(k) ? [...x.ids].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).find(([id]) => !usados.has(id) && id !== 'sin-programa') : undefined;
      const fijo = x.regla.id && !usados.has(x.regla.id) ? x.regla.id : undefined;
      const id = fijo ?? (mejor ? mejor[0] : `${normTabla(x.regla.programa).toLowerCase().replace(/ /g, '-').slice(0, 60)}-eje-${x.regla.eje}`);
      usados.add(id);
      idDeGrupo.set(k, id);
    }
    const reglaDeId = new Map<string, Regla>();
    for (const [k, id] of idDeGrupo) reglaDeId.set(id, grupos.get(k)!.regla);
    const programaFinal = (r: Fila) => {
      if (!tabla) return actual(r);
      const g = reglaFila.get(r);
      if (g) return idDeGrupo.get(claveRegla(g))!;
      return usados.has(actual(r)) ? `${actual(r)}-sin-eje` : actual(r);
    };

    // Programas presentes con nombre, color y forma (los 13 conocidos conservan los suyos).
    const conteo = new Map<string, { n: number; nombres: Map<string, number>; formas: Map<string, number> }>();
    for (const r of rows) {
      const texto = programaTexto(r);
      const id = programaFinal(r);
      const c = conteo.get(id) ?? { n: 0, nombres: new Map(), formas: new Map() };
      c.n++;
      c.nombres.set(texto, (c.nombres.get(texto) ?? 0) + 1);
      const forma = !r.geometria ? 'punto' : /Line/.test(r.geometria.type) ? 'linea' : /Polygon/.test(r.geometria.type) ? 'poligono' : 'punto';
      c.formas.set(forma, (c.formas.get(forma) ?? 0) + 1);
      conteo.set(id, c);
    }
    const masComun = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1])[0][0];
    const oracion = (t: string) => { const x = tituloDe(t).toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };
    let color = 0;
    const programas = [...conteo]
      .sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]))
      .map(([id, c]) => {
        const g = reglaDeId.get(id);
        const base = id.replace(/-sin-eje$/, '');
        const k = CONOCIDOS.find((p) => p.id === base);
        const corto = (n: string) => (n.length > 28 ? `${n.slice(0, 26).trim()}…` : n);
        // Con la tabla: nombre (PROGRAMA CORRECTO) y eje de la tabla; los conocidos conservan color, forma e icono.
        if (g) {
          const nombre = nombreBonito(g.programa);
          return k && base === id
            ? { ...k, nombre, corto: corto(nombre), eje: g.eje, n: c.n }
            : { id, nombre, corto: corto(nombre), color: PALETA_PROGRAMAS[color++ % PALETA_PROGRAMAS.length], claves: [], forma: masComun(c.formas) as Programa['forma'], eje: g.eje, n: c.n };
        }
        const sinEje = tabla ? { eje: null } : {};
        if (k) return base === id ? { ...k, ...sinEje, n: c.n } : { ...k, id, ...sinEje, color: PALETA_PROGRAMAS[color++ % PALETA_PROGRAMAS.length], n: c.n };
        const nombre = NOMBRE_PROGRAMA[base] ?? (id === 'sin-programa' ? 'Sin programa' : oracion(masComun(c.nombres)).replace(/\b(cdmx|ssc|erum|dgit|dro|cetram|utopias?)\b/gi, (w) => (/^utop/i.test(w) ? (w.length > 6 ? 'UTOPÍAS' : 'UTOPÍA') : w.toUpperCase())));
        return { id, nombre, corto: corto(nombre), color: PALETA_PROGRAMAS[color++ % PALETA_PROGRAMAS.length], claves: [], forma: masComun(c.formas) as Programa['forma'], ...sinEje, n: c.n };
      });

    const presupuesto = { n: 20 };
    const estatus = leerEstatusSicops(this.archivoEstatus);
    const features: GeoJSON.Feature[] = [];
    let sincronizado: Date | null = null;
    for (const r of rows) {
      if (r.sincronizado_en && (!sincronizado || r.sincronizado_en > sincronizado)) sincronizado = r.sincronizado_en;
      let punto: [number, number] | null = r.punto ? [Number(r.punto[0]), Number(r.punto[1])] : null;
      let ubicacionDe: 'base' | 'google_maps' | null = punto ? 'base' : null;
      if (!punto && r.url_google_maps) {
        punto = await this.puntoGoogle(r.url_google_maps, presupuesto);
        if (punto) ubicacionDe = 'google_maps';
      }
      const enSig = r.sig_sobse_id != null, enSicops = r.sicops_id != null;
      // De qué fuente viene avance_pct (solo para decirlo en la ficha; el valor no se toca).
      const avance = num(r.avance_pct), deSicops = num(r.avance_pct_sicops), deSig = num(r.avance_real_sig_sobse);
      const avanceDe = avance == null ? null : enSicops && deSicops === avance ? 'SICOPS' : enSig && deSig === avance ? 'SIG SOBSE' : enSicops && !enSig ? 'SICOPS' : enSig && !enSicops ? 'SIG SOBSE' : 'reportes_ps';
      const fuente = enSicops && (!enSig || avanceDe === 'SICOPS') ? 'ps_sicops_final' : 'sig_sobse';
      const tambien = enSig && enSicops
        ? [fuente === 'ps_sicops_final' ? { fuente: 'SIG SOBSE', clave: r.clave_unica, avance: deSig, fecha: null } : { fuente: 'SICOPS', clave: r.clave_unica, avance: deSicops, fecha: null }]
        : [];
      // Estatus ejecutivo: el que calculó SICOPS (por obras.id de SICOPS) o, en las solo de SIG, el de su cierre capturado.
      const est = estatus && r.sicops_id != null ? estatus.obras[String(r.sicops_id)] : undefined;
      const estatusObra = est ? est[0] : estatus && r.sicops_id == null ? estatus.sig[r.clave_unica] : undefined;
      const etapa = etapaDe(estatusObra);
      // Regla del visor: terminada o inaugurada = 100 %, salvo que SICOPS la tenga con seguimiento físico activo
      // (inaugurada con avance menor a 100 %: la inauguración no cierra el seguimiento).
      const porEstatus = (etapa === 'terminada' || etapa === 'inaugurada') && avance !== 100 && !est?.[3];
      const geometria: GeoJSON.Geometry | null = r.geometria ?? (punto ? { type: 'Point', coordinates: punto } : null);
      // UT 2024 que toca su trazo (dentro de su alcaldía).
      const alcaldias = alcaldiasDe(r.alcaldia);
      const ut2024 = utsDeGeometria(this.uts, geometria, punto, alcaldias);
      features.push({
        type: 'Feature',
        geometry: geometria as GeoJSON.Geometry,
        properties: {
          id: idDe(r), nombre: r.nombre_obra ?? '', programa: programaFinal(r), origen: actual(r), etapa, anio: r.anio, eje: tabla ? (reglaFila.get(r)?.ejeNombre ?? null) : r.nombre_eje || null, dg: DG_POR_CLAVE[r.clave_unica] ?? dgDe(r), longitudKm: num(r.longitud_km), ...(r.nivel_escolar ? { nivelEscolar: r.nivel_escolar } : {}), ...(r.identificador ? { identificador: r.identificador } : {}),
          alcaldias, colonia: r.colonia || null, ...(ut2024.uts.length ? { ut2024: ut2024.uts } : {}), ...(ut2024.fuera ? { utFuera: true } : {}), ubicacion: r.calle || null,
          estatus: r.estatus, ...(estatusObra ? { estatusObra } : {}),
          // Estatus capturado, para mostrarlo aparte: el de SICOPS (obras.estatus) o, si no está en SICOPS, el de reportes_ps (SIG SOBSE).
          ...(estatus ? { estatusCapturado: est ? { texto: est[4], en: 'SICOPS' } : { texto: r.estatus, en: r.sicops_id == null ? 'SIG SOBSE' : 'reportes_ps' } } : {}),
          ...(est?.[1] && etapa === 'obra' ? { sinInicioFisico: true } : {}), ...(est?.[2] && etapa === 'obra' ? { sinAvanceConContrato: true } : {}), ...(est?.[3] ? { seguimientoActivo: true } : {}),
          fuente, clave: r.clave_unica, punto, ubicacionDe,
          fotos: (r.fotos ?? []).map((u) => (/^https?:/.test(u) ? u : `${SICOPS_ARCHIVOS}${u.startsWith('/') ? '' : '/'}${u}`)),
          avance: porEstatus ? 100 : avance, avanceFecha: dia(r.avance_actualizado_en), avanceDe,
          ...(porEstatus ? { avancePorEstatus: true, avanceBase: avance } : {}),
          tambien,
          alcances: alcancesDe(r),
          info: infoDe(r)
        }
      });
    }
    if (this.gmapsCambio) {
      try { writeFileSync(path.join(this.dir, 'google_maps.json'), JSON.stringify(this.gmaps, null, 1) + '\n'); this.gmapsCambio = false; } catch { /* solo caché */ }
    }
    // Orden: por programa (los más numerosos primero) y nombre.
    const posicion = new Map(programas.map((p, i) => [p.id, i]));
    // Yólotl Anáhuac: cada polígono (pueblo) se muestra como las UT que lo forman (17 en total).
    // Estatus, avance, alcances e información general son los del polígono completo.
    const piezas = new Map<string, FuenteObras['yolotl']>();
    for (const u of this.yolotl) piezas.set(u.properties.pueblo_clave, [...(piezas.get(u.properties.pueblo_clave) ?? []), u]);
    const expandidas = features.flatMap((f) => {
      const p = f.properties!;
      const ps = p.origen === 'yolotl' || p.programa === 'yolotl' ? piezas.get(String(p.clave)) : undefined;
      if (!ps?.length) return [f];
      return ps.map((u): GeoJSON.Feature => ({
        type: 'Feature', geometry: u.geometry,
        properties: {
          ...p, id: `${p.id}~UT-${u.properties.cveut}`, nombre: u.properties.ut, punto: u.properties.punto, ubicacionDe: 'base', colonia: u.properties.ut,
          pueblo: { clave: p.clave, id: p.id, nombre: p.nombre, cveut: u.properties.cveut, hectareas: u.properties.hectareas, uts: ps.length }
        }
      }));
    });
    features.splice(0, features.length, ...expandidas);
    for (const pr of programas) pr.n = features.filter((f) => f.properties!.programa === pr.id).length;
    features.sort((a, b) => (posicion.get(a.properties!.programa) ?? 999) - (posicion.get(b.properties!.programa) ?? 999) || String(a.properties!.nombre).localeCompare(String(b.properties!.nombre), 'es'));
    return { type: 'FeatureCollection', generado: dia(sincronizado), sincronizado: sincronizado?.toISOString() ?? null, ...(tabla ? { ejesDe: 'tabla' as const } : {}), ...(estatus ? { estatusDe: { generado: estatus.generado, regla: estatus.regla } } : {}), programas, features };
  }
}
