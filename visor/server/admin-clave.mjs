// Guarda (o cambia) una cuenta de administrador del visor en el .env que está junto a este archivo.
//
//   node admin-clave.mjs SIPRO_ADMIN
//   node admin-clave.mjs MIGUEL_ROSAS --nombre "Mtro. Miguel Rosas"     (otra cuenta, 26 nov 2026)
//   node admin-clave.mjs --lista                                         (usuarios y nombres; sin huellas)
//
// Pide la contraseña dos veces SIN mostrarla y escribe en .env (con respaldo .env.bak-<fecha> antes) solo la huella
// scrypt, nunca la contraseña. Si el usuario ya existe, cambia su contraseña (y su nombre si se da) y renueva
// ADMIN_SECRETO (se cierran las sesiones abiertas). Si es nuevo, va en el primer lugar libre (ADMIN_USUARIO, luego
// ADMIN_USUARIO_2 … _9) y las demás cuentas y sesiones no cambian.
// No imprime la contraseña ni la huella. Después: pm2 restart obras-api
// Opcional: --archivo <ruta/.env> para escribir en otro .env (p. ej. el de la Mac para probar en local).

import { randomBytes, scryptSync } from 'node:crypto';
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PARAMETROS_SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export function huellaClave(clave) {
  const sal = randomBytes(16);
  const h = scryptSync(clave.normalize('NFC'), sal, 32, PARAMETROS_SCRYPT);
  return `scrypt:${sal.toString('base64url')}:${h.toString('base64url')}`;
}

const COMENTARIO = '# Acceso de administrador del visor (admin-clave.mjs)';

/** Reemplaza (o agrega) las variables ADMIN_* en el texto de un .env, sin tocar lo demás. */
export function conAdmin(texto, valores) {
  const fuera = new Set(Object.keys(valores));
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== COMENTARIO && !fuera.has((/^\s*([A-Z0-9_]+)\s*=/.exec(l) ?? [])[1]));
  while (lineas.length && lineas[lineas.length - 1].trim() === '') lineas.pop();
  return [...lineas, ...(lineas.length ? [''] : []), COMENTARIO, ...Object.entries(valores).map(([k, v]) => `${k}=${/\s/.test(v) ? `"${v}"` : v}`), ''].join('\n');
}

// Sin terminal (se le pasa por tubería): se guarda lo que llega y se entrega una línea por pregunta.
let pendiente = '';
let terminado = false;
function lineaSinTerminal() {
  const entrada = process.stdin;
  return new Promise((resolver, fallar) => {
    function limpiar() { entrada.off('data', alDato); entrada.off('end', alFin); entrada.pause(); }
    function intentar() {
      const k = pendiente.indexOf('\n');
      if (k >= 0) { const l = pendiente.slice(0, k).replace(/\r$/, ''); pendiente = pendiente.slice(k + 1); limpiar(); resolver(l); return true; }
      if (terminado) { limpiar(); const l = pendiente; pendiente = ''; if (l) resolver(l); else fallar(new Error('No llegó la respuesta.')); return true; }
      return false;
    }
    function alDato(c) { pendiente += c; intentar(); }
    function alFin() { terminado = true; intentar(); }
    if (intentar()) return;
    entrada.setEncoding('utf8');
    entrada.on('data', alDato);
    entrada.on('end', alFin);
    entrada.resume();
  });
}

function preguntar(texto, oculta) {
  const entrada = process.stdin;
  process.stdout.write(texto);
  if (!entrada.isTTY) return lineaSinTerminal().finally(() => process.stdout.write('\n'));
  return new Promise((resolver, fallar) => {
    let dato = '';
    entrada.setRawMode(!!oculta);
    entrada.setEncoding('utf8');
    const alTecla = (c) => {
      for (const ch of c) {
        if (ch === '\u0003') { entrada.off('data', alTecla); entrada.setRawMode(false); entrada.pause(); process.stdout.write('\n'); fallar(new Error('Cancelado')); return; }
        if (ch === '\r' || ch === '\n') {
          entrada.off('data', alTecla); entrada.setRawMode(false); entrada.pause();
          if (oculta) process.stdout.write('\n');
          resolver(dato);
          return;
        }
        if (ch === '\u007f' || ch === '\b') { dato = dato.slice(0, -1); continue; }
        dato += ch;
      }
    };
    entrada.on('data', alTecla);
    entrada.resume();
  });
}

export const SUFIJOS = ['', '_2', '_3', '_4', '_5', '_6', '_7', '_8', '_9'];
/** Variables del .env (texto) como objeto. */
export function leerEnv(texto) {
  const v = {};
  for (const l of texto.split(/\r?\n/)) { const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l); if (m) v[m[1]] = m[2].replace(/^["']|["']$/g, ''); }
  return v;
}
/** Lugar de la cuenta: el suyo si ya existe; si no, el primero libre. null si ya no hay lugar. */
export function lugarCuenta(env, usuario) {
  const propio = SUFIJOS.find((s) => (env[`ADMIN_USUARIO${s}`] ?? '').trim().toUpperCase() === usuario.toUpperCase());
  if (propio !== undefined) return { sufijo: propio, nueva: false };
  const libre = SUFIJOS.find((s) => !(env[`ADMIN_USUARIO${s}`] ?? '').trim());
  return libre === undefined ? null : { sufijo: libre, nueva: true };
}

async function principal() {
  const args = process.argv.slice(2);
  const opcion = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] ?? '' : null; };
  const k = args.indexOf('--archivo');
  const archivo = k >= 0 ? path.resolve(args[k + 1] ?? '') : path.join(path.dirname(fileURLToPath(import.meta.url)), '.env');
  const nombre = (opcion('--nombre') ?? '').trim();
  if (args.includes('--lista')) {
    const env = existsSync(archivo) ? leerEnv(readFileSync(archivo, 'utf8')) : {};
    const filas = SUFIJOS.filter((s) => env[`ADMIN_USUARIO${s}`]).map((s) => `  ADMIN_USUARIO${s}: ${env[`ADMIN_USUARIO${s}`]}${env[`ADMIN_NOMBRE${s}`] ? ` (${env[`ADMIN_NOMBRE${s}`]})` : ''}${(env[`ADMIN_CLAVE${s}`] ?? '').startsWith('scrypt:') ? '' : ' · SIN CONTRASEÑA'}`);
    console.log(filas.length ? `Cuentas de administrador:\n${filas.join('\n')}` : 'No hay cuentas de administrador.');
    return;
  }
  const saltar = new Set();
  for (const n of ['--archivo', '--nombre']) { const i = args.indexOf(n); if (i >= 0) { saltar.add(i); saltar.add(i + 1); } }
  const libres = args.filter((_, i) => !saltar.has(i));
  if (nombre && !/^[\p{L}\p{N} .,'()-]{2,80}$/u.test(nombre)) throw new Error('El nombre solo puede llevar letras, números, espacios y . , \' ( ) - (2 a 80).');
  let usuario = (libres[0] ?? '').trim();
  if (!usuario) usuario = (await preguntar('Usuario: ', false)).trim();
  if (!/^[A-Za-z0-9_.-]{3,60}$/.test(usuario)) throw new Error('El usuario solo puede llevar letras, números, punto, guion y guion bajo (3 a 60).');

  const clave = await preguntar('Contraseña (no se ve al escribir): ', true);
  if (clave.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres.');
  const otra = await preguntar('Repite la contraseña: ', true);
  if (otra !== clave) throw new Error('Las dos contraseñas no coinciden. No se cambió nada.');

  let antes = '';
  let respaldo = null;
  if (existsSync(archivo)) {
    antes = readFileSync(archivo, 'utf8');
    const f = new Date(), d = (n) => String(n).padStart(2, '0');
    respaldo = `${archivo}.bak-${f.getFullYear()}${d(f.getMonth() + 1)}${d(f.getDate())}-${d(f.getHours())}${d(f.getMinutes())}${d(f.getSeconds())}`;
    copyFileSync(archivo, respaldo);
    chmodSync(respaldo, 0o600);
  }
  const env = leerEnv(antes);
  const lugar = lugarCuenta(env, usuario);
  if (!lugar) throw new Error('Ya hay 9 cuentas de administrador; no se agregó.');
  const s = lugar.sufijo;
  const valores = { [`ADMIN_USUARIO${s}`]: usuario, [`ADMIN_CLAVE${s}`]: huellaClave(clave) };
  if (nombre) valores[`ADMIN_NOMBRE${s}`] = nombre;
  // Cuenta nueva: se conserva la llave de sesión (las demás siguen dentro). Cambio de contraseña: llave nueva.
  valores.ADMIN_SECRETO = lugar.nueva && env.ADMIN_SECRETO ? env.ADMIN_SECRETO : randomBytes(32).toString('base64url');
  writeFileSync(archivo, conAdmin(antes, valores), { mode: 0o600 });
  chmodSync(archivo, 0o600);
  console.log(`Listo: ${lugar.nueva ? 'cuenta nueva' : 'contraseña cambiada'} de ${usuario}${nombre ? ` (${nombre})` : ''} en ADMIN_USUARIO${s} de ${archivo}.`);
  if (respaldo) console.log(`Copia del .env anterior: ${respaldo}`);
  console.log('Falta reiniciar la API para que lo tome (en el VPS: pm2 restart obras-api).');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  principal().catch((e) => { console.error(`No se guardó: ${e.message}`); process.exit(1); });
}
