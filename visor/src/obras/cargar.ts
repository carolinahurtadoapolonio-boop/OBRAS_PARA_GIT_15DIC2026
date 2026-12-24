import { RUTA_DATOS, type Capa } from './capas';
import { leerObras, type Datos } from './modelo';

// Las obras se leen EN VIVO del API (server/), que consulta reportes_ps; las capas de
// Inteligencia territorial siguen siendo archivos estáticos (datos/capas.json).
// VITE_OBRAS_API (en .env.production) es la URL completa del API publicado; en desarrollo,
// Vite pasa /OBRAS/api/… al servidor local (npm run api, puerto 3051).
export const OBRAS_API: string = import.meta.env.VITE_OBRAS_API || `${import.meta.env.BASE_URL}api/obras`;

async function json(url: string) {
  // `no-cache`: el navegador pregunta siempre; si nada cambió, el API responde 304 (ETag).
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

/** Huella de las obras (sin la hora de sincronización): si no cambia, la recarga automática no toca nada. */
function huella(features: unknown): string {
  const t = JSON.stringify(features ?? []);
  let h = 0x811c9dc5;
  for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 0x01000193);
  return `${t.length}:${(h >>> 0).toString(36)}`;
}

export async function cargarDatos(): Promise<Datos> {
  const [fc, capas] = await Promise.all([json(OBRAS_API), json(`${RUTA_DATOS}capas.json`).catch(() => ({ capas: [] }))]);
  const { obras, geometrias, estatusSicops } = leerObras(fc);
  return { obras, geometrias, capas: (capas.capas ?? []) as Capa[], generado: fc.sincronizado ?? fc.generado ?? null, huella: huella(fc.features) + (estatusSicops ? '' : '|sin-estatus'), estatusSicops };
}

/** Recarga automática (18 nov 2026): el sincronizador rehace reportes_ps cada 3 min. */
export const RECARGA_MS = 3 * 60 * 1000;
