// Servidor de pruebas de la app móvil del Visor de Obras (2 dic 2026). Solo para verla mientras se construye.
// Sirve esta carpeta y entrega /obras-api/obras desde el API publicado (solo lectura); si no responde, desde el API local (3051).
// Guarda la última respuesta buena en .copia_obras.json y la entrega al momento mientras pide una nueva (la app muestra
// la hora de sincronización real que trae el propio JSON, así que nunca presume datos viejos como «en vivo»).
// Uso: node servir.mjs   →  http://127.0.0.1:3060  (desde el celular en la misma red: http://<IP de la Mac>:3060)
import http from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PUERTO = 3060;
const COPIA = path.join(DIR, '.copia_obras.json');
const FUENTES = [['https://srv1574556.hstgr.cloud/obras-api/obras', 240_000], ['http://127.0.0.1:3051/api/obras', 150_000]];
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
let copia = null, copiaHora = 0, pidiendo = null;
try { copia = await readFile(COPIA); console.log(`[app] copia guardada (${Math.round(copia.length / 1024)} KB)`); } catch { /* sin copia */ }

async function pedir() {
  for (const [url, espera] of FUENTES) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(espera) });
      if (!r.ok) continue;
      const b = Buffer.from(await r.arrayBuffer());
      JSON.parse(b.toString('utf8'));
      copia = b; copiaHora = Date.now();
      await writeFile(COPIA, b).catch(() => {});
      console.log(`[app] obras nuevas desde ${new URL(url).host} (${Math.round(b.length / 1024)} KB)`);
      return;
    } catch { console.log(`[app] sin respuesta de ${new URL(url).host}`); }
  }
}
async function obras() {
  if (Date.now() - copiaHora > 50_000 && !pidiendo) pidiendo = pedir().finally(() => { pidiendo = null; });
  if (!copia && pidiendo) await pidiendo;
  return copia;
}

http.createServer(async (req, res) => {
  const ruta = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (ruta === '/obras-api/obras') {
    const b = await obras();
    if (!b) { res.writeHead(502); res.end('sin datos'); return; }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-cache' }); res.end(b); return;
  }
  const archivo = path.join(DIR, ruta === '/' ? 'index.html' : ruta);
  if (!archivo.startsWith(DIR) || archivo.endsWith('.mjs') || path.basename(archivo).startsWith('.')) { res.writeHead(404); res.end(); return; }
  try { const b = await readFile(archivo); res.writeHead(200, { 'Content-Type': TIPOS[path.extname(archivo)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(b); }
  catch { res.writeHead(404); res.end('no existe'); }
}).listen(PUERTO, '0.0.0.0', () => console.log(`[app] http://127.0.0.1:${PUERTO}`));
