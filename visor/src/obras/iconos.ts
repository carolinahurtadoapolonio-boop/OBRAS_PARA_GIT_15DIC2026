// Iconos (pines) de los programas, del índice del informe (10 nov 2026). Originales del usuario en
// ~/Downloads/PNG_transparentes (512 × 576); en public/iconos/programas van reducidos a 96 × 108 (se dibujan a la mitad,
// pixelRatio 2). El nombre del archivo lleva el apartado del índice (4-5 = 4.5 «1, 2, 3 por mi escuela»).
// Solo la asignación directa (programa del apartado). Pendientes de confirmar con el usuario: Mantenimiento a UTOPÍAS (1.1),
// Planta de tratamiento en albergue canino (1.3), Grecas de postes (5.1), Balizamiento (7.3), Banquetas (7.4) y el 6.3
// (Hospital de policías o Instalaciones de la SSC). Los programas sin icono siguen con su punto de color (en el mapa y en los reportes).

import { useEffect, useState } from 'react';
import type * as maplibregl from 'maplibre-gl';
import { lugarDe } from './modelo';

const BASE = import.meta.env?.BASE_URL ?? '/';
export const RUTA_ICONOS = `${BASE}iconos/programas/`;

export const ICONO_PROGRAMA: Record<string, string> = {
  utopias: '1-1_utopias',
  cuidados: '1-2_casa_3r_cuidado',
  'inmueble-cuidados-para-bienestar-animal': '1-3_convivencia_animal',
  'centro-animal': '1-3_convivencia_animal',
  cablebus: '2-1_cablebus',
  'trolebus-ruta-14': '2-2_trolebus',
  'modernizacion-tren-ligero': '2-3_tren_ligero_ajolote',
  peatonales: '2-4_puentes_peatonales',
  vehiculares: '2-5_puentes_vehiculares',
  mercados: '3-1_mercados_publicos',
  'mercados-publicos': '3-1_mercados_publicos',
  'mercados-publicos-captacion-agua-lluvia-mercados': '3-1_mercados_publicos',
  camina: '4-1_camina_libre_camina_segura',
  comunidad: '4-2_comunidad_segura',
  yolotl: '4-3_yolotl_anahuac',
  parques: '4-4_parques_alegria',
  escuela: '4-5_por_mi_escuela',
  modulos: '4-6_modulos_vigilancia',
  'centro-resguardo-temporal': '4-7_centro_resguardo',
  'iluminacion-calles-centro-historico': '5-1_iluminacion_calles_centro_historico',
  'iluminacion-artistica-edificios-centro-historico': '5-2_iluminacion_artistica_edificios',
  'balon-vuelve-al-barrio': '5-3_canchas_futbol',
  cetram: '5-4_centros_transferencia_modal',
  'ciclovia-gran-tenochtitlan': '5-5_infraestructura_ciclista',
  biciestacionamientos: '5-5_infraestructura_ciclista',
  'jardin-flotante-tlallipan': '6-1_jardin_flotante_tlalilpan',
  'universidad-artes': '6-2_universidad_artes',
  repavimentacion: '7-6_mantenimiento_carpeta_asfaltica',
  'base-carpeta-carril-confinado-metrobus': '7-6_mantenimiento_carpeta_asfaltica',
  // Programas fuera de los apartados del índice (~/Downloads/02_Programas_adicionales_15, 10 nov 2026): el usuario mandó
  // solo el pictograma blanco (512 × 512); se puso sobre la silueta del pin de los demás (512 × 576) y se redujo igual.
  'pasos-desnivel': '37_pasos_a_desnivel',
  albergues: '38_albergues_camhu',
  'clinicas-condesa': '39_clinicas_condesa',
  metrobus: '40_metrobus',
  'agencia-empleo': '41_agencia_del_empleo',
  'aldea-juvenil': '42_aldea_juvenil',
  'central-abastos-demolicion': '43_central_de_abastos',
  'skate-park': '44_skate_park',
  adicionales: '45_obras_adicionales',
  transformadores: '46_transformadores',
  'aire-acondicionado': '47_aire_acondicionado',
  'bovedas-tlatelolco': '48_bovedas_de_tlatelolco',
  dro: '49_dro',
  'muro-perimetral': '50_muro_perimetral',
  'reja-perimetral-calzada-tlalpan': '51_reja_perimetral_calzada_tlalpan'
};

/** Nombre del icono del programa (también es el id de la imagen en el mapa), o null. */
export const iconoDe = (programa: string): string | null => ICONO_PROGRAMA[programa] ?? null;
/** Ruta del PNG del icono del programa, o null. */
export const urlIcono = (programa: string): string | null => {
  const i = iconoDe(programa);
  return i ? `${RUTA_ICONOS}${i}.png` : null;
};

/* ── Pines teñidos (pedido del 10 nov 2026) ──
 * Como en el informe: el pin de afuera va del color del eje (Cuidado, Movilidad, Mundial, Grandes obras…) y el pictograma
 * de adentro se queda en blanco. Con «Color: Estatus», el pin toma el color del estatus.
 * El PNG original se tiñe en el navegador: lo blanco (y sus bordes suavizados) se conserva; todo lo demás toma el color. */

/** Color del pin de un programa: el de su eje del informe. «Otras acciones» va en un gris más oscuro que el suyo
 *  (#9ca3af) para que el pictograma blanco se lea. */
export const PIN_OTRAS = '#6b7280';
export const colorPin = (programa: string): string => lugarDe(programa).eje?.color ?? PIN_OTRAS;
/** Id de la imagen en el mapa: «icono|#color». */
export const idPin = (icono: string, color: string) => `${icono}|${color}`;
const NOMBRES = new Set(Object.values(ICONO_PROGRAMA));

const rgb = (hex: string): [number, number, number] => {
  const h = hex.replace('#', '');
  const x = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(x.slice(0, 2), 16), parseInt(x.slice(2, 4), 16), parseInt(x.slice(4, 6), 16)];
};

const originales = new Map<string, Promise<HTMLImageElement>>();
function original(icono: string): Promise<HTMLImageElement> {
  let p = originales.get(icono);
  if (!p) {
    p = new Promise((ok, mal) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error(icono)); i.src = `${RUTA_ICONOS}${icono}.png`; });
    p.catch(() => originales.delete(icono));
    originales.set(icono, p);
  }
  return p;
}

/** Pin teñido: el contorno del color pedido y lo blanco intacto. */
async function lienzoPin(icono: string, color: string): Promise<HTMLCanvasElement> {
  const img = await original(icono);
  const c = document.createElement('canvas');
  c.width = img.naturalWidth; c.height = img.naturalHeight;
  const g = c.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(img, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height);
  const [r, v, a] = rgb(color);
  const px = d.data;
  for (let k = 0; k < px.length; k += 4) {
    if (!px[k + 3]) continue;
    // Blancura: 0 en el color del pin, 1 en el blanco del pictograma (los grises del borde quedan en medio).
    const w = Math.min(1, Math.max(0, (Math.min(px[k], px[k + 1], px[k + 2]) - 170) / 75));
    px[k] = r + (255 - r) * w; px[k + 1] = v + (255 - v) * w; px[k + 2] = a + (255 - a) * w;
  }
  g.putImageData(d, 0, 0);
  return c;
}

/** Número de obra para el mapa del reporte («num|12»): círculo oscuro con borde blanco y la cifra en blanco. */
function lienzoNumero(n: string): HTMLCanvasElement {
  const px = 2, alto = 15 * px, ancho = Math.max(alto, (7 + n.length * 6.2) * px);
  const c = document.createElement('canvas');
  c.width = Math.ceil(ancho + 2 * px); c.height = alto + 2 * px;
  const g = c.getContext('2d')!;
  const r = c.height / 2 - px * 0.6;
  g.beginPath();
  g.roundRect(px * 0.6, px * 0.6, c.width - px * 1.2, c.height - px * 1.2, r);
  g.fillStyle = '#2b2230'; g.fill();
  g.lineWidth = 1.4 * px; g.strokeStyle = '#ffffff'; g.stroke();
  g.fillStyle = '#ffffff'; g.font = `800 ${9.5 * px}px Roboto, Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(n, c.width / 2, c.height / 2 + px * 0.5);
  return c;
}

/** Hace que el mapa pinte los pines «icono|#color» (y los números «num|12») al pedirlos
 *  (MapLibre 6: setMissingStyleImageResolver). */
export function instalarPines(m: maplibregl.Map) {
  m.setMissingStyleImageResolver(async (id: string) => {
    if (id.startsWith('num|')) {
      if (m.hasImage(id)) return;
      const c = lienzoNumero(id.slice(4));
      const datos = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      m.addImage(id, { width: c.width, height: c.height, data: new Uint8Array(datos.data.buffer) }, { pixelRatio: 2 });
      return;
    }
    const [icono, color] = id.split('|');
    if (!color || !NOMBRES.has(icono) || m.hasImage(id)) return;
    try {
      const c = await lienzoPin(icono, color);
      const datos = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
      if (!m.hasImage(id)) m.addImage(id, { width: c.width, height: c.height, data: new Uint8Array(datos.data.buffer) }, { pixelRatio: 2 });
    } catch { /* sin icono: no se dibuja ese pin */ }
  });
}

const urls = new Map<string, Promise<string>>();
/** Pin teñido como imagen (data URL) para el panel y los reportes. */
export function urlPin(icono: string, color: string): Promise<string> {
  const k = idPin(icono, color);
  let p = urls.get(k);
  if (!p) {
    p = lienzoPin(icono, color).then((c) => c.toDataURL('image/png'));
    p.catch(() => urls.delete(k));
    urls.set(k, p);
  }
  return p;
}

/** Pin teñido del programa (color de su eje, o el que se pida); null mientras se prepara o si no tiene icono. */
export function usePin(programa: string, color?: string): string | null {
  const icono = iconoDe(programa);
  const tono = color ?? colorPin(programa);
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    if (icono) urlPin(icono, tono).then((u) => vivo && setUrl(u), () => {});
    return () => { vivo = false; };
  }, [icono, tono]);
  return url;
}
