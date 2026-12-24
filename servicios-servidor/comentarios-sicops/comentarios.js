/**
 * Comentarios de SICOPS para el creador de reportes del visor (1 dic 2026).
 *
 * Programa independiente de sincronizar.js (no lo toca). Corre por cron cada 5 minutos, desde /opt/reportes-ps-sync
 * (usa su .env y su módulo pg). SOLO LECTURA de ps_sicops_final: programa_observacion_dg (comentarios por programa y
 * semana; a veces de una obra) y obras.observaciones. Escribe un archivo en el VPS, sin autores, que la API de obras
 * entrega únicamente con sesión de administrador. Si algo falla, se conserva el archivo anterior.
 */
require("dotenv").config();
const fs = require("fs");
const { Client } = require("pg");

const ARCHIVO = process.env.COMENTARIOS_JSON || "/opt/obras-api/comentarios_sicops.json";

(async () => {
  const c = new Client({
    host: process.env.DB_HOST, port: Number(process.env.DB_PORT || 5432),
    user: process.env.REPORTES_PS_SYNC_USER, password: process.env.REPORTES_PS_SYNC_PASSWORD,
    database: "ps_sicops_final", ssl: false,
    options: "-c default_transaction_read_only=on", connectionTimeoutMillis: 15000, statement_timeout: 30000,
  });
  try {
    await c.connect();
    const programas = await c.query(`
      SELECT p.id, p.programa_id, cp.nombre AS programa, p.semana::text AS semana, d.clave AS dg, trim(p.texto) AS texto, trim(o.clave_unica) AS clave
      FROM programa_observacion_dg p
      LEFT JOIN catalogo_programas cp ON cp.id = p.programa_id
      LEFT JOIN catalogo_dgs d ON d.id = p.dg_id
      LEFT JOIN obras o ON o.id = p.obra_id
      WHERE nullif(trim(p.texto), '') IS NOT NULL
      ORDER BY p.semana DESC, p.id`);
    const obras = await c.query(`
      SELECT trim(clave_unica) AS clave, trim(observaciones) AS texto
      FROM obras
      WHERE fecha_baja IS NULL AND nullif(trim(clave_unica), '') IS NOT NULL AND nullif(trim(observaciones), '') IS NOT NULL
      ORDER BY 1`);
    const json = JSON.stringify({ programas: programas.rows, obras: obras.rows });
    const antes = fs.existsSync(ARCHIVO) ? fs.readFileSync(ARCHIVO, "utf8") : null;
    if (json !== antes) {
      fs.writeFileSync(`${ARCHIVO}.tmp`, json, { mode: 0o600 });
      fs.renameSync(`${ARCHIVO}.tmp`, ARCHIVO);
      console.log(`${new Date().toISOString()} comentarios: ${programas.rows.length} de programa, ${obras.rows.length} de obra`);
    }
  } catch (err) {
    console.error(`${new Date().toISOString()} comentarios no actualizados: ${err.message}`);
    process.exitCode = 1;
  } finally {
    await c.end().catch(() => {});
  }
})();
