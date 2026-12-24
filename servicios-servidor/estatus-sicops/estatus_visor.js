/**
 * Estatus ejecutivo de SICOPS para el visor de obras (7 dic 2026).
 *
 * Programa independiente (no toca sincronizar.js, comentarios.js ni sipro_visor.js). Corre por cron cada 5 minutos desde
 * /opt/reportes-ps-sync (usa su .env y su módulo pg). SOLO LECTURA (sesión read only).
 *
 * El estatus NO se calcula aquí: se usa la regla de SICOPS (utils/estatusObra.js, modelo del 1 dic 2026). Se carga,
 * en este orden, la del propio SICOPS en este servidor (/opt/ps-sicops-final/backend/utils/estatusObra.js; así, si SICOPS
 * cambia su regla, el visor la sigue sola) o, si no existe, la copia de regla_sicops/ (servidor del 2 dic 2026,
 * sha256 71f000c2…). ESTATUS_REGLA manda si se define.
 *
 * Deja /opt/obras-api/estatus_sicops.json (ESTATUS_SICOPS_JSON), que lee la API de obras:
 *   obras: { [obras.id de SICOPS]: [estatusObra, sinInicioFisico, sinAvanceConContrato, seguimientoActivo, obras.estatus] }
 *          (obras con fecha_baja nula; sinInicioFisico ya acotado a «obra», como en SICOPS)
 *   sig:   { [clave_unica]: estatusObra } de las obras de reportes_ps que no están en SICOPS, SOLO si su estatus capturado
 *          ya define la categoría con la misma regla (cancelada, inaugurada, terminada: dependen solo de lo capturado).
 *          Las demás no se clasifican (la página las muestra «Sin clasificar»).
 * Si algo falla, el archivo anterior no se toca.
 */
require("dotenv").config();
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { Client } = require("pg");

const ARCHIVO = process.env.ESTATUS_SICOPS_JSON || "/opt/obras-api/estatus_sicops.json";
const REGLAS = [process.env.ESTATUS_REGLA, "/opt/ps-sicops-final/backend/utils/estatusObra.js", path.join(__dirname, "regla_sicops", "estatusObra.js")].filter(Boolean);
const CIERRES = new Set(["cancelada", "inaugurada", "terminada"]);
const ahora = () => new Date().toISOString();

function cargarRegla() {
  const archivo = REGLAS.find((f) => fs.existsSync(f));
  if (!archivo) throw new Error(`no se encontró la regla de SICOPS (${REGLAS.join(" o ")})`);
  const r = require(archivo);
  for (const k of ["sqlEstatusObra", "sqlSinInicioFisico", "condicionTieneContrato", "condicionTieneSupervision", "sqlSeguimientoActivo", "clasificarEstatusObra"]) {
    if (typeof r[k] !== "function") throw new Error(`la regla de ${archivo} no trae ${k}`);
  }
  return { r, archivo, sha256: crypto.createHash("sha256").update(fs.readFileSync(archivo)).digest("hex") };
}

const conectar = (database) => new Client({
  host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
  user: process.env.REPORTES_PS_SYNC_USER, password: process.env.REPORTES_PS_SYNC_PASSWORD,
  database, ssl: false, options: "-c default_transaction_read_only=on", connectionTimeoutMillis: 15000, statement_timeout: 120000,
});

async function consultar(database, sql) {
  const c = conectar(database);
  try { await c.connect(); return (await c.query(sql)).rows; } finally { await c.end().catch(() => {}); }
}

(async () => {
  try {
    const { r, archivo, sha256 } = cargarRegla();
    const sicops = await consultar("ps_sicops_final", `
      SELECT o.id, o.estatus, est.e,
             (est.e = 'obra' AND est.sif) AS sif,
             (est.e = 'obra' AND est.sif AND est.tc AND est.ts) AS sac,
             est.seg
        FROM obras o
        CROSS JOIN LATERAL (SELECT ${r.sqlEstatusObra("o")} AS e, ${r.sqlSinInicioFisico("o")} AS sif,
                                   ${r.condicionTieneContrato("o")} AS tc, ${r.condicionTieneSupervision("o")} AS ts,
                                   ${r.sqlSeguimientoActivo("o")} AS seg) est
       WHERE o.fecha_baja IS NULL`);
    if (!sicops.length) throw new Error("SICOPS no devolvió obras");
    const obras = {};
    const conteo = {};
    for (const x of sicops) {
      obras[x.id] = [x.e, x.sif === true, x.sac === true, x.seg === true, x.estatus == null ? null : String(x.estatus).trim()];
      conteo[x.e] = (conteo[x.e] || 0) + 1;
    }
    const soloSig = await consultar("reportes_ps", "SELECT trim(clave_unica) AS clave, estatus FROM obras WHERE fecha_baja IS NULL AND sicops_id IS NULL AND clave_unica IS NOT NULL");
    const sig = {};
    let sinClasificar = 0;
    for (const x of soloSig) {
      const e = r.clasificarEstatusObra({ estatus: x.estatus }).estatus;
      if (CIERRES.has(e)) sig[x.clave] = e; else sinClasificar++;
    }
    const nuevo = { generado: ahora(), regla: { archivo, sha256 }, obras, sig, conteo: { sicops: conteo, soloSig: Object.keys(sig).length, soloSigSinClasificar: sinClasificar } };
    let antes = null;
    try { antes = JSON.parse(fs.readFileSync(ARCHIVO, "utf8")); } catch { /* primera vez */ }
    const igual = antes && JSON.stringify([antes.regla, antes.obras, antes.sig]) === JSON.stringify([nuevo.regla, nuevo.obras, nuevo.sig]);
    if (igual && Date.now() - Date.parse(antes.generado) < 3600e3) return;
    fs.writeFileSync(`${ARCHIVO}.tmp`, JSON.stringify(nuevo), { mode: 0o600 });
    fs.renameSync(`${ARCHIVO}.tmp`, ARCHIVO);
    if (!igual) console.log(`${ahora()} estatus: ${sicops.length} obras de SICOPS ${JSON.stringify(conteo)}, ${Object.keys(sig).length} solo SIG (${sinClasificar} sin clasificar); regla ${archivo} ${sha256.slice(0, 12)}`);
  } catch (e) {
    console.error(`${ahora()} estatus de SICOPS no actualizado: ${e.message}`);
    process.exitCode = 1;
  }
})();
