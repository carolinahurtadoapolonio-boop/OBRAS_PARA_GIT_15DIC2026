// Acceso de administrador del visor /OBRAS/admin/ (11 nov 2026): abre el creador de reportes.
//
//   GET  {base}/admin/usuarios → [{ usuario, nombre }]   la lista para elegir en la pantalla de entrada (sin huellas)
//   POST {base}/admin/entrar   { usuario, clave } → { token, usuario, nombre, vence }   (401 si no coincide, 429 si hay muchos intentos)
//   GET  {base}/admin/sesion   Authorization: Bearer <token> → { usuario, nombre, vence } (401 si venció o no es válido)
//
// La contraseña NO está en la página ni en el código: en el .env del servidor va solo su huella (scrypt con sal),
// que escribe `node admin-clave.mjs <USUARIO>` pidiendo la contraseña sin mostrarla.
//   ADMIN_USUARIO   nombre de usuario (no distingue mayúsculas)
//   ADMIN_CLAVE     scrypt:<sal>:<huella>  (base64url)
//   ADMIN_NOMBRE    nombre que se ve en la lista (opcional; si falta, el usuario)
//   Más cuentas (26 nov 2026): ADMIN_USUARIO_2, ADMIN_CLAVE_2, ADMIN_NOMBRE_2 … hasta _9 (las escribe el mismo script).
//   ADMIN_SECRETO   llave para firmar la sesión (si falta, se inventa al arrancar y las sesiones se pierden al reiniciar)
//   ADMIN_HORAS     duración de la sesión (8)
// Nada de esto toca las bases: la API sigue en solo lectura.

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import express from 'express';

const MINUTOS_VENTANA = 15;
const FALLAS_POR_IP = 5;
const FALLAS_TOTALES = 30;

export const PARAMETROS_SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 } as const;

/** true si `clave` corresponde a la huella guardada («scrypt:<sal>:<huella>»). */
export function claveCorrecta(clave: string, guardada: string): boolean {
  const [tipo, sal, huella] = guardada.split(':');
  if (tipo !== 'scrypt' || !sal || !huella) return false;
  const esperada = Buffer.from(huella, 'base64url');
  if (esperada.length < 16) return false;
  const calculada = scryptSync(clave.normalize('NFC'), Buffer.from(sal, 'base64url'), esperada.length, PARAMETROS_SCRYPT);
  return timingSafeEqual(calculada, esperada);
}

function igualesSinTiempo(a: string, b: string) {
  const x = createHmac('sha256', 'cmp').update(a).digest(), y = createHmac('sha256', 'cmp').update(b).digest();
  return timingSafeEqual(x, y);
}

export interface Sesion { usuario: string; vence: number }

export function firmarSesion(s: Sesion, secreto: string): string {
  const cuerpo = Buffer.from(JSON.stringify({ u: s.usuario, v: s.vence })).toString('base64url');
  return `${cuerpo}.${createHmac('sha256', secreto).update(cuerpo).digest('base64url')}`;
}

export function leerSesion(token: string, secreto: string, ahora = Date.now()): Sesion | null {
  const [cuerpo, firma, sobra] = token.split('.');
  if (!cuerpo || !firma || sobra !== undefined) return null;
  const esperada = createHmac('sha256', secreto).update(cuerpo).digest();
  const dada = Buffer.from(firma, 'base64url');
  if (dada.length !== esperada.length || !timingSafeEqual(dada, esperada)) return null;
  try {
    const { u, v } = JSON.parse(Buffer.from(cuerpo, 'base64url').toString('utf8'));
    if (typeof u !== 'string' || typeof v !== 'number' || v <= ahora) return null;
    return { usuario: u, vence: v };
  } catch {
    return null;
  }
}

/** Intentos fallidos por IP y en total, en una ventana de 15 min (memoria del proceso). */
export class Intentos {
  private porIp = new Map<string, number[]>();
  private todas: number[] = [];
  constructor(private ventanaMs = MINUTOS_VENTANA * 60_000, private maxIp = FALLAS_POR_IP, private maxTotal = FALLAS_TOTALES) {}
  private limpiar(ahora: number) {
    const desde = ahora - this.ventanaMs;
    this.todas = this.todas.filter((t) => t > desde);
    for (const [ip, l] of this.porIp) {
      const r = l.filter((t) => t > desde);
      if (r.length) this.porIp.set(ip, r); else this.porIp.delete(ip);
    }
  }
  /** Segundos que faltan para poder intentar de nuevo (0 = puede). */
  espera(ip: string, ahora = Date.now()): number {
    this.limpiar(ahora);
    const l = this.porIp.get(ip) ?? [];
    const bloqueo = (lista: number[], max: number) => (lista.length >= max ? lista[lista.length - max] + this.ventanaMs - ahora : 0);
    return Math.ceil(Math.max(bloqueo(l, this.maxIp), bloqueo(this.todas, this.maxTotal), 0) / 1000);
  }
  falla(ip: string, ahora = Date.now()) {
    this.porIp.set(ip, [...(this.porIp.get(ip) ?? []), ahora]);
    this.todas.push(ahora);
  }
  acierto(ip: string) { this.porIp.delete(ip); }
}

export interface Cuenta { usuario: string; nombre: string; clave: string }
export const SUFIJOS_ADMIN = ['', '_2', '_3', '_4', '_5', '_6', '_7', '_8', '_9'];
/** Cuentas del .env: ADMIN_USUARIO / ADMIN_CLAVE / ADMIN_NOMBRE y las de _2 a _9 (sin repetir usuario). */
export function cuentasAdmin(E: NodeJS.ProcessEnv): Cuenta[] {
  const lista: Cuenta[] = [];
  for (const s of SUFIJOS_ADMIN) {
    const usuario = (E[`ADMIN_USUARIO${s}`] ?? '').trim();
    const clave = (E[`ADMIN_CLAVE${s}`] ?? '').trim();
    if (!usuario || !clave.startsWith('scrypt:') || lista.some((c) => c.usuario.toUpperCase() === usuario.toUpperCase())) continue;
    lista.push({ usuario, nombre: (E[`ADMIN_NOMBRE${s}`] ?? '').trim() || usuario, clave });
  }
  return lista;
}

export function rutasAdmin(app: express.Express, base: string, E: NodeJS.ProcessEnv, comentarios?: () => Promise<unknown>, sipro?: () => Promise<unknown>) {
  const cuentas = cuentasAdmin(E);
  const configurado = cuentas.length > 0;
  const cuentaDe = (u: string) => cuentas.find((c) => c.usuario.toUpperCase() === u.toUpperCase());
  const secreto = (E.ADMIN_SECRETO ?? '').trim() || randomBytes(32).toString('base64url');
  const horas = Math.min(24, Math.max(1, Number(E.ADMIN_HORAS ?? 8) || 8));
  const intentos = new Intentos();
  if (!configurado) console.log('[obras-api] acceso de administrador sin configurar (node admin-clave.mjs <USUARIO>)');

  const sinCache = (res: express.Response) => res.setHeader('Cache-Control', 'no-store');

  const vigente = (req: express.Request) => {
    const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization ?? ''));
    const sesion = m ? leerSesion(m[1], secreto) : null;
    const cuenta = sesion && configurado ? cuentaDe(sesion.usuario) : undefined;
    return sesion && cuenta ? { sesion, cuenta } : null;
  };

  // Lista para elegir el usuario en la pantalla de entrada (solo usuario y nombre; nunca las huellas).
  app.get(`${base}/admin/usuarios`, (_req, res) => {
    sinCache(res);
    res.json(cuentas.map((c) => ({ usuario: c.usuario, nombre: c.nombre })));
  });

  app.post(`${base}/admin/entrar`, express.json({ limit: '2kb' }), async (req, res) => {
    sinCache(res);
    if (!configurado) return res.status(503).json({ error: 'sin_configurar' });
    const ip = req.ip ?? 'desconocida';
    const espera = intentos.espera(ip);
    if (espera > 0) { res.setHeader('Retry-After', String(espera)); return res.status(429).json({ error: 'muchos_intentos', espera }); }
    const u = typeof req.body?.usuario === 'string' ? req.body.usuario.trim().slice(0, 100) : '';
    const c = typeof req.body?.clave === 'string' ? req.body.clave.slice(0, 200) : '';
    // Se calcula la huella siempre (aunque el usuario no exista) para no delatar cuál de los dos falló.
    const cuenta = cuentas.find((x) => igualesSinTiempo(u.toUpperCase(), x.usuario.toUpperCase()));
    const claveOk = claveCorrecta(c, (cuenta ?? cuentas[0]).clave);
    if (!cuenta || !claveOk) {
      intentos.falla(ip);
      console.log(`[obras-api] acceso admin rechazado desde ${ip}`);
      await new Promise((r) => setTimeout(r, 600));
      return res.status(401).json({ error: 'no_coincide' });
    }
    intentos.acierto(ip);
    const sesion = { usuario: cuenta.usuario, vence: Date.now() + horas * 3600_000 };
    console.log(`[obras-api] acceso admin de ${cuenta.usuario} desde ${ip}`);
    res.json({ token: firmarSesion(sesion, secreto), ...sesion, nombre: cuenta.nombre });
  });

  app.get(`${base}/admin/sesion`, (req, res) => {
    sinCache(res);
    const v = vigente(req);
    if (!v) return res.status(401).json({ error: 'sin_sesion' });
    res.json({ ...v.sesion, nombre: v.cuenta.nombre });
  });

  // Comentarios de obras para el creador de reportes (30 nov 2026): solo con sesión.
  app.get(`${base}/admin/comentarios`, async (req, res) => {
    sinCache(res);
    if (!vigente(req)) return res.status(401).json({ error: 'sin_sesion' });
    try {
      res.json(comentarios ? await comentarios() : {});
    } catch (e) {
      console.error('[obras-api] comentarios:', (e as Error).message);
      res.status(503).json({ error: 'sin_datos' });
    }
  });

  // Proyectos de SIPRO para el creador (7 dic 2026): avance que calcula SIPRO y parejas confirmadas en SICOPS. Los deja
  // sipro-avance/sipro_visor.js en un archivo del servidor; solo con sesión. Sin archivo: 503 y el creador usa su corte fijo.
  app.get(`${base}/admin/sipro`, async (req, res) => {
    sinCache(res);
    if (!vigente(req)) return res.status(401).json({ error: 'sin_sesion' });
    try {
      const d = sipro ? await sipro() : null;
      if (!d) return res.status(503).json({ error: 'sin_datos' });
      res.json(d);
    } catch (e) {
      console.error('[obras-api] sipro:', (e as Error).message);
      res.status(503).json({ error: 'sin_datos' });
    }
  });
}
