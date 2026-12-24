// API de obras del visor /OBRAS/ — lee reportes_ps EN VIVO y SOLO EN LECTURA.
//
//   npm run api          (desarrollo, puerto 3051)
//   npm run api:build    (un solo archivo: server/dist/obras-api.mjs, para PM2)
//
// Rutas (bajo API_BASE, por omisión /api):
//   GET {base}/obras        FeatureCollection con todas las obras. Filtros opcionales (listas con coma):
//                           etapa=planeacion,proyecto,obra,terminada,inaugurada (estatus de SICOPS) · anio=2025,2026 · programa=escuela,mercados
//                           alcaldia=Coyoacán · eje=1..5|otras · fuente=sicops|sig_sobse · con_fotos=1 · q=texto en el nombre
//   GET {base}/obras/:id    una obra (id = clave_unica; estable entre refrescos)
//   GET {base}/salud        estado: obras, última sincronización de reportes_ps
//   POST {base}/admin/entrar · GET {base}/admin/sesion   acceso de administrador (creador de reportes; ver admin.mts)
//
// Configuración: server/.env (no se versiona) o variables de entorno:
//   REPORTES_PS_HOST, REPORTES_PS_PORT, REPORTES_PS_DB, REPORTES_PS_USER, REPORTES_PS_PASSWORD
//   PORT (3051), HOST (127.0.0.1), API_BASE (/api), CORS_ORIGINS (https://plataformasobse.info), CACHE_SEGUNDOS (5)
//   ADMIN_USUARIO, ADMIN_CLAVE, ADMIN_SECRETO, ADMIN_HORAS (los escribe `node admin-clave.mjs <USUARIO>`)

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import dotenv from 'dotenv';
import express from 'express';
import pg from 'pg';
import { alcaldiaOficial, comparable, lugarDe } from '../src/obras/modelo.ts';
import { comentariosSicops, FuenteObras, type Coleccion } from './obras.mts';
import { rutasAdmin } from './admin.mts';

const DIR = path.dirname(fileURLToPath(import.meta.url));
// .env junto al script (server/dist/) o en server/.
dotenv.config({ path: [path.join(DIR, '.env'), path.join(DIR, '..', '.env')], quiet: true });

const E = process.env;
const PORT = Number(E.PORT ?? 3051);
const HOST = E.HOST ?? '127.0.0.1';
const BASE = (E.API_BASE ?? '/api').replace(/\/$/, '');
const CACHE_MS = Number(E.CACHE_SEGUNDOS ?? 5) * 1000;
const ORIGENES = (E.CORS_ORIGINS ?? 'https://plataformasobse.info').split(',').map((s) => s.trim()).filter(Boolean);

for (const k of ['REPORTES_PS_HOST', 'REPORTES_PS_DB', 'REPORTES_PS_USER', 'REPORTES_PS_PASSWORD']) {
  if (!E[k]) { console.error(`[obras-api] falta ${k} (server/.env)`); process.exit(1); }
}

// Cuenta de solo lectura y, además, cada transacción forzada a solo lectura: nunca se escribe en reportes_ps.
const pool = new pg.Pool({
  host: E.REPORTES_PS_HOST, port: Number(E.REPORTES_PS_PORT ?? 5432), database: E.REPORTES_PS_DB,
  user: E.REPORTES_PS_USER, password: E.REPORTES_PS_PASSWORD,
  ssl: /^(true|1|require)$/i.test(E.REPORTES_PS_SSL ?? '') ? { rejectUnauthorized: false } : undefined,
  max: 3, idleTimeoutMillis: 30000, connectionTimeoutMillis: 15000,
  statement_timeout: 60000, application_name: 'obras-api',
  options: '-c default_transaction_read_only=on'
});
pool.on('error', (e) => console.error('[obras-api] conexión', e.message));
const fuente = new FuenteObras(pool, DIR, E.ESTATUS_SICOPS_JSON || path.join(DIR, 'estatus_sicops.json'));

// ── Caché: reportes_ps cambia cada ~23 s; se relee como mucho cada CACHE_SEGUNDOS ──
interface Instantanea { datos: Coleccion; json: Buffer; gz: Buffer; etag: string; leido: number; porId: Map<string, GeoJSON.Feature> }
let actual: Instantanea | null = null;
let enCurso: Promise<Instantanea> | null = null;

async function releer(): Promise<Instantanea> {
  const datos = await fuente.leer();
  const json = Buffer.from(JSON.stringify(datos));
  return {
    datos, json, gz: gzipSync(json), leido: Date.now(),
    etag: `"${createHash('sha1').update(json).digest('base64url').slice(0, 20)}"`,
    porId: new Map(datos.features.map((f) => [String(f.properties!.id), f]))
  };
}
async function instantanea(): Promise<Instantanea> {
  if (actual && Date.now() - actual.leido < CACHE_MS) return actual;
  enCurso ??= releer().then((x) => (actual = x)).finally(() => { enCurso = null; });
  // 13 nov 2026: con copia de menos de 30 s se responde con ella y se relee por detrás.
  if (actual && Date.now() - actual.leido < 30_000) {
    enCurso.catch((e) => console.error('[obras-api] se sirve la copia anterior:', (e as Error).message));
    return actual;
  }
  // Si la base falla pero hay una copia anterior, se sirve esa (se avisa en la cabecera).
  try { return await enCurso; }
  catch (e) {
    if (actual) { console.error('[obras-api] se sirve la copia anterior:', (e as Error).message); return actual; }
    throw e;
  }
}

// ── Filtros ────────────────────────────────────────────────────────────────
const lista = (v: unknown) => (typeof v === 'string' && v.trim() ? v.split(',').map((s) => s.trim()).filter(Boolean) : null);
function filtrar(features: GeoJSON.Feature[], q: Record<string, unknown>) {
  const etapas = lista(q.etapa), anios = lista(q.anio)?.map(Number), programas = lista(q.programa), ejes = lista(q.eje);
  const alcaldias = lista(q.alcaldia)?.map((a) => alcaldiaOficial(a) ?? a), fuentes = lista(q.fuente)?.map((f) => (/sicops/i.test(f) ? 'ps_sicops_final' : 'sig_sobse'));
  const texto = typeof q.q === 'string' && q.q.trim() ? comparable(q.q) : null;
  const conFotos = q.con_fotos === '1' || q.con_fotos === 'true';
  return features.filter(({ properties: p }) => {
    if (!p) return false;
    if (etapas && !etapas.includes(p.etapa)) return false;
    if (anios && !anios.includes(p.anio)) return false;
    if (programas && !programas.includes(p.programa)) return false;
    if (alcaldias && !(p.alcaldias as string[]).some((a) => alcaldias.includes(a))) return false;
    if (ejes && !ejes.includes(String(lugarDe(p.programa).eje?.n ?? 'otras'))) return false;
    if (fuentes && !fuentes.includes(p.fuente)) return false;
    if (conFotos && !(p.fotos as string[]).length) return false;
    if (texto && !comparable(String(p.nombre)).includes(texto)) return false;
    return true;
  });
}

// ── HTTP ───────────────────────────────────────────────────────────────────
const app = express();
app.disable('x-powered-by');
app.set('etag', false);
// Apache (mismo servidor) pasa la IP del visitante en X-Forwarded-For: la usa el límite de intentos del acceso admin.
app.set('trust proxy', 'loopback');
const RUTA_ENTRAR = `${BASE}/admin/entrar`;
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && (ORIGENES.includes('*') || ORIGENES.includes(o))) { res.setHeader('Access-Control-Allow-Origin', o); res.setHeader('Vary', 'Origin'); }
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');
    return res.sendStatus(204);
  }
  // Solo lectura: lo único que se acepta además de GET es el inicio de sesión del administrador.
  if (req.method !== 'GET' && req.method !== 'HEAD' && !(req.method === 'POST' && req.path === RUTA_ENTRAR)) return res.sendStatus(405);
  next();
});
rutasAdmin(app, BASE, E, () => comentariosSicops(pool, E.COMENTARIOS_JSON || path.join(DIR, 'comentarios_sicops.json')),
  async () => JSON.parse(await readFile(E.SIPRO_VISOR_JSON || path.join(DIR, 'sipro_visor.json'), 'utf8')));

function enviar(req: express.Request, res: express.Response, json: Buffer, gz: Buffer | null, etag: string, leido: number) {
  res.setHeader('Content-Type', 'application/geo+json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', etag);
  res.setHeader('X-Datos-Leidos', new Date(leido).toISOString());
  if (req.headers['if-none-match'] === etag) return res.sendStatus(304);
  if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding, Origin');
    return res.end(gz ?? gzipSync(json));
  }
  res.end(json);
}

app.get(`${BASE}/obras`, async (req, res) => {
  try {
    const s = await instantanea();
    const hayFiltro = Object.keys(req.query).some((k) => ['etapa', 'anio', 'programa', 'alcaldia', 'eje', 'fuente', 'con_fotos', 'q'].includes(k));
    if (!hayFiltro) return enviar(req, res, s.json, s.gz, s.etag, s.leido);
    const features = filtrar(s.datos.features, req.query as Record<string, unknown>);
    const json = Buffer.from(JSON.stringify({ ...s.datos, features }));
    enviar(req, res, json, null, `"${createHash('sha1').update(json).digest('base64url').slice(0, 20)}"`, s.leido);
  } catch (e) {
    console.error('[obras-api]', e);
    res.status(503).json({ error: 'No se pudo leer reportes_ps' });
  }
});

app.get(`${BASE}/obras/:id`, async (req, res) => {
  try {
    const s = await instantanea();
    const f = s.porId.get(req.params.id);
    if (!f) return res.status(404).json({ error: 'Obra no encontrada' });
    res.setHeader('Cache-Control', 'no-cache');
    res.json({ ...f, programa: s.datos.programas.find((p) => p.id === f.properties!.programa) ?? null, sincronizado: s.datos.sincronizado });
  } catch (e) {
    console.error('[obras-api]', e);
    res.status(503).json({ error: 'No se pudo leer reportes_ps' });
  }
});

app.get(`${BASE}/salud`, async (_req, res) => {
  try {
    const s = await instantanea();
    res.json({ ok: true, obras: s.datos.features.length, sincronizado: s.datos.sincronizado, leido: new Date(s.leido).toISOString() });
  } catch (e) {
    res.status(503).json({ ok: false, error: (e as Error).message });
  }
});

app.use((_req, res) => res.status(404).json({ error: 'Ruta no encontrada' }));

const servidor = app.listen(PORT, HOST, () => console.log(`[obras-api] http://${HOST}:${PORT}${BASE}/obras · reportes_ps en ${E.REPORTES_PS_HOST} (solo lectura)`));
// Primera lectura en cuanto arranca, para que la primera visita no espere.
instantanea().catch((e) => console.error('[obras-api] primera lectura:', e.message));
const cerrar = () => servidor.close(() => pool.end().finally(() => process.exit(0)));
process.on('SIGINT', cerrar);
process.on('SIGTERM', cerrar);
