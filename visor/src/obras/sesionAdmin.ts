// Vista de administrador (/OBRAS/admin/, 11 nov 2026): el creador de reportes se abre solo con sesión.
// El usuario y la contraseña los revisa la API (server/admin.mts); aquí no hay ninguna contraseña.
// La sesión (una firma que da la API, 8 h) se guarda en esta pestaña y se vuelve a validar al recargar.

import { OBRAS_API } from './cargar';

export interface SesionAdmin { token: string; usuario: string; vence: number; /** Nombre que se ve (26 nov 2026). */ nombre?: string }
export interface UsuarioAdmin { usuario: string; nombre: string }

const CLAVE = 'obras-admin:sesion';
const API_ADMIN = `${OBRAS_API.replace(/\/obras\/?$/, '')}/admin`;

/** true en /OBRAS/admin/ (y /OBRAS/admin). */
export const esVistaAdmin = () => /\/admin\/?$/.test(location.pathname);

/** Dirección del visor público (la misma carpeta, sin /admin/). */
export const urlPublica = () => location.pathname.replace(/admin\/?$/, '');

export class ErrorAcceso extends Error {
  constructor(public tipo: 'no_coincide' | 'muchos_intentos' | 'sin_configurar' | 'sin_conexion', public espera = 0) {
    super(tipo);
  }
}

export function mensajeAcceso(e: unknown): string {
  if (!(e instanceof ErrorAcceso)) return 'No se pudo iniciar sesión. Intenta de nuevo.';
  if (e.tipo === 'no_coincide') return 'Usuario o contraseña incorrectos.';
  if (e.tipo === 'muchos_intentos') {
    const min = Math.max(1, Math.ceil(e.espera / 60));
    return `Demasiados intentos. Espera ${min} ${min === 1 ? 'minuto' : 'minutos'} y vuelve a intentar.`;
  }
  if (e.tipo === 'sin_configurar') return 'El acceso de administrador todavía no está activado en el servidor.';
  return 'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.';
}

export async function entrar(usuario: string, clave: string): Promise<SesionAdmin> {
  let res: Response;
  try {
    res = await fetch(`${API_ADMIN}/entrar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usuario, clave }), cache: 'no-store' });
  } catch {
    throw new ErrorAcceso('sin_conexion');
  }
  if (res.status === 401) throw new ErrorAcceso('no_coincide');
  if (res.status === 429) {
    const d = await res.json().catch(() => ({}));
    throw new ErrorAcceso('muchos_intentos', Number(d.espera ?? res.headers.get('Retry-After') ?? 900));
  }
  if (res.status === 503) throw new ErrorAcceso('sin_configurar');
  if (!res.ok) throw new ErrorAcceso('sin_conexion');
  const s = (await res.json()) as SesionAdmin;
  guardar(s);
  return s;
}

/** Usuarios para elegir en la pantalla de entrada (26 nov 2026). Vacío si la API no la da (versión anterior o sin red):
 *  entonces se escribe el usuario a mano, como antes. */
export async function usuariosAdmin(): Promise<UsuarioAdmin[]> {
  try {
    const res = await fetch(`${API_ADMIN}/usuarios`, { cache: 'no-store' });
    if (!res.ok) return [];
    const l = await res.json();
    return Array.isArray(l) ? l.filter((x) => x && typeof x.usuario === 'string').map((x) => ({ usuario: x.usuario, nombre: typeof x.nombre === 'string' && x.nombre ? x.nombre : x.usuario })) : [];
  } catch {
    return [];
  }
}

/** La sesión guardada en esta pestaña, si la API todavía la reconoce. */
export async function sesionVigente(): Promise<SesionAdmin | null> {
  const s = leer();
  if (!s || s.vence <= Date.now()) { salir(); return null; }
  try {
    const res = await fetch(`${API_ADMIN}/sesion`, { headers: { Authorization: `Bearer ${s.token}` }, cache: 'no-store' });
    if (res.ok) return s;
    if (res.status === 401) salir();
    return null;
  } catch {
    return null;
  }
}

export function salir() {
  try { sessionStorage.removeItem(CLAVE); } catch { /* sin almacenamiento */ }
}

function guardar(s: SesionAdmin) {
  try { sessionStorage.setItem(CLAVE, JSON.stringify(s)); } catch { /* sin almacenamiento: dura lo que la página */ }
}

function leer(): SesionAdmin | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(CLAVE) ?? 'null');
    return s && typeof s.token === 'string' && typeof s.usuario === 'string' && typeof s.vence === 'number' ? s : null;
  } catch {
    return null;
  }
}

/** Comentarios capturados en SICOPS (1 dic 2026). null = no se pudieron leer (sin sesión o API anterior). */
export interface ComentarioSicops { id: string; programaId: number; programa: string | null; semana: string | null; dg: string | null; texto: string; clave: string | null }
export interface ComentariosBase { programas: ComentarioSicops[]; obras: { clave: string; texto: string }[]; claves: Record<string, string[]> }
export async function comentariosDeBase(): Promise<ComentariosBase | null> {
  const s = leer();
  if (!s) return null;
  try {
    const res = await fetch(`${API_ADMIN}/comentarios`, { headers: { Authorization: `Bearer ${s.token}` }, cache: 'no-store' });
    if (!res.ok) return null;
    const l = await res.json();
    return l && Array.isArray(l.programas) && Array.isArray(l.obras) ? { programas: l.programas, obras: l.obras, claves: l.claves ?? {} } : null;
  } catch {
    return null;
  }
}

/** Proyectos de SIPRO (7 dic 2026): avance calculado por SIPRO y parejas SIPRO–obra confirmadas en SICOPS.
 *  null = no se pudieron leer (sin sesión, API anterior o el servidor aún no tiene el archivo). */
export interface ProyectoSiproVivo { id: number; proyecto: string | null; tipo: string | null; estatus: string | null; fase: string | null; avance: number | null; mostrado: string | null; ultima: string | null }
export interface SiproBase { corte: string | null; leidoSipro: string | null; proyectos: ProyectoSiproVivo[]; parejas: { id: number; clave: string }[] }
export async function siproDeBase(): Promise<SiproBase | null> {
  const s = leer();
  if (!s) return null;
  try {
    const res = await fetch(`${API_ADMIN}/sipro`, { headers: { Authorization: `Bearer ${s.token}` }, cache: 'no-store' });
    if (!res.ok) return null;
    const d = await res.json();
    return d && Array.isArray(d.proyectos) && Array.isArray(d.parejas) ? { corte: d.corte ?? null, leidoSipro: d.leidoSipro ?? null, proyectos: d.proyectos, parejas: d.parejas } : null;
  } catch {
    return null;
  }
}
