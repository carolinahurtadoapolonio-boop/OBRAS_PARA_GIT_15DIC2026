/**
 * Proyectos de SIPRO para el creador de reportes del visor (7 dic 2026).
 *
 * Programa independiente (no toca sincronizar.js ni comentarios.js). Corre por cron cada 5 minutos desde
 * /opt/reportes-ps-sync (usa su .env y su módulo pg). Junta dos cosas y las deja en un archivo que la API de obras entrega
 * solo con sesión de administrador:
 *   1. Avance de cada proyecto: GET de la ruta de SIPRO /api/visor-obras/avance (SIPRO lo calcula con la misma fórmula de
 *      la tarjeta del Panorama). La clave va en la cabecera X-Clave-Visor y se lee de un archivo del servidor; nunca se
 *      escribe en el código ni en el registro. Orden: SIPRO_CLAVE_ARCHIVO si está definida; si no, la llave que guarda
 *      el propio SIPRO en este mismo servidor (/root/llaves/sipro_clave_visor.llave, así sigue sola si SIPRO la cambia);
 *      si no existe, /opt/obras-api/sipro_clave (para cuando SIPRO viva en otro servidor).
 *   2. Parejas SIPRO–obra confirmadas por el área en SICOPS (sipro_sicops_correspondencia), SOLO LECTURA.
 * Si una de las dos falla, se conserva la parte anterior del archivo; si fallan las dos, el archivo no se toca.
 */
require("dotenv").config();
const fs = require("fs");
const http = require("http");
const https = require("https");
const { Client } = require("pg");

const ARCHIVO = process.env.SIPRO_VISOR_JSON || "/opt/obras-api/sipro_visor.json";
const CLAVES = process.env.SIPRO_CLAVE_ARCHIVO ? [process.env.SIPRO_CLAVE_ARCHIVO] : ["/root/llaves/sipro_clave_visor.llave", "/opt/obras-api/sipro_clave"];
const RUTA = process.env.SIPRO_AVANCE_URL || "https://srv1574556.hstgr.cloud/sipro-api/api/visor-obras/avance";

const ahora = () => new Date().toISOString();
const numero = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.round(Number(v) * 10) / 10);
const texto = (v) => (v === null || v === undefined ? null : String(v).trim() || null);

function pedirSipro(clave) {
  return new Promise((ok, mal) => {
    const req = (RUTA.startsWith("http:") ? http : https).get(RUTA, { headers: { "X-Clave-Visor": clave, Accept: "application/json" }, timeout: 30000 }, (res) => {
      let cuerpo = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { cuerpo += c; if (cuerpo.length > 20e6) req.destroy(new Error("respuesta demasiado grande")); });
      res.on("end", () => {
        if (res.statusCode !== 200) return mal(new Error(`SIPRO respondió ${res.statusCode}`));
        try { ok(JSON.parse(cuerpo)); } catch { mal(new Error("SIPRO no devolvió JSON")); }
      });
    });
    req.on("timeout", () => req.destroy(new Error("SIPRO no respondió en 30 s")));
    req.on("error", mal);
  });
}

async function avanceSipro() {
  const archivo = CLAVES.find((f) => fs.existsSync(f));
  if (!archivo) throw new Error(`falta el archivo de la clave (${CLAVES.join(" o ")})`);
  const clave = fs.readFileSync(archivo, "utf8").trim();
  if (!clave) throw new Error(`el archivo de la clave está vacío (${archivo})`);
  const d = await pedirSipro(clave).catch((e) => { throw new Error(`${e.message} (clave de ${archivo})`); });
  if (!d || !Array.isArray(d.proyectos) || !d.proyectos.length) throw new Error("SIPRO no mandó proyectos");
  const proyectos = d.proyectos.map((p) => ({
    id: Number(p.id_sipro), proyecto: texto(p.proyecto), tipo: texto(p.tipo), estatus: texto(p.estatus), fase: texto(p.fase_actual),
    avance: numero(p.avance_proyecto), mostrado: texto(p.avance_mostrado), ultima: texto(p.ultima_captura),
  })).filter((p) => Number.isInteger(p.id));
  return { corte: texto(d.corte), proyectos };
}

async function parejasSicops() {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
    user: process.env.REPORTES_PS_SYNC_USER, password: process.env.REPORTES_PS_SYNC_PASSWORD,
    database: "ps_sicops_final", ssl: false,
    options: "-c default_transaction_read_only=on", connectionTimeoutMillis: 15000, statement_timeout: 30000,
  });
  try {
    await c.connect();
    const r = await c.query(`
      SELECT c.id_sipro::int AS id, trim(o.clave_unica) AS clave
      FROM sipro_sicops_correspondencia c JOIN obras o ON o.id = c.obra_id
      WHERE o.fecha_baja IS NULL AND nullif(trim(o.clave_unica), '') IS NOT NULL
      ORDER BY 1`);
    return r.rows;
  } finally {
    await c.end().catch(() => {});
  }
}

(async () => {
  let antes = null;
  try { antes = JSON.parse(fs.readFileSync(ARCHIVO, "utf8")); } catch { /* primera vez */ }
  const [a, p] = await Promise.allSettled([avanceSipro(), parejasSicops()]);
  if (a.status === "rejected") console.error(`${ahora()} avance de SIPRO no actualizado: ${a.reason.message}`);
  if (p.status === "rejected") console.error(`${ahora()} parejas de SICOPS no actualizadas: ${p.reason.message}`);
  if (a.status === "rejected" && p.status === "rejected") { process.exitCode = 1; return; }
  const nuevo = {
    corte: a.status === "fulfilled" ? a.value.corte : antes?.corte ?? null,
    leidoSipro: a.status === "fulfilled" ? ahora() : antes?.leidoSipro ?? null,
    proyectos: a.status === "fulfilled" ? a.value.proyectos : antes?.proyectos ?? [],
    parejas: p.status === "fulfilled" ? p.value : antes?.parejas ?? [],
  };
  const igual = antes && JSON.stringify({ ...antes, leidoSipro: null }) === JSON.stringify({ ...nuevo, leidoSipro: null });
  if (igual && a.status === "fulfilled" && antes.leidoSipro && Date.now() - Date.parse(antes.leidoSipro) < 3600e3) return;
  fs.writeFileSync(`${ARCHIVO}.tmp`, JSON.stringify(nuevo), { mode: 0o600 });
  fs.renameSync(`${ARCHIVO}.tmp`, ARCHIVO);
  if (!igual) console.log(`${ahora()} sipro: ${nuevo.proyectos.length} proyectos, ${nuevo.parejas.length} parejas`);
  if (a.status === "rejected" || p.status === "rejected") process.exitCode = 1;
})();
