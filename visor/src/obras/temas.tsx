import React from 'react';
import type { Capa } from './capas';

// Temas de análisis territorial: la entrada principal del visor a las capas de
// capas.json (cada capa declara su `grupo`). Un tema está disponible si al menos
// una de sus capas lo está; si no, se muestra como «Próximamente» y no se activa.

export const PALETA = {
  morado: '#843090',
  moradoHondo: '#4d1f5e',
  rosa: '#f4a9b6',
  magenta: '#d81878',
  rojo: '#e40054',
  amarillo: '#fccc00',
  naranja: '#f07818',
  verde: '#006c30',
  lima: '#9cc018',
  turquesa: '#007878',
  celeste: '#60c0e4',
  cafe: '#a86c0c'
};

export interface Tema {
  id: string;
  nombre: string;
  /** Rótulo secundario, siempre visible (p. ej. la sigla IDS). */
  sigla?: string;
  /** Fuente de sus datos, debajo del nombre. */
  fuente?: string;
  /** Grupo de capas.json que reúne sus capas. */
  grupo: string;
  color: string;
  tinta: string;
  Pictograma: React.FC;
}


// Medallones oficiales («Cuatro medallones para el análisis territorial.png»),
// extraídos uno por tema sin redibujar. El nombre del tema va como texto HTML.
const medallon = (src: string): React.FC => () => <img src={src} alt="" width={320} height={320} draggable={false} />;
const Politica = medallon(new URL('../assets/utopias/temas/politica.webp', import.meta.url).href);
const Seguridad = medallon(new URL('../assets/utopias/temas/seguridad.webp', import.meta.url).href);
const Movilidad = medallon(new URL('../assets/utopias/temas/movilidad.webp', import.meta.url).href);
const DesarrolloSocial = medallon(new URL('../assets/utopias/temas/social.webp', import.meta.url).href);

// Riesgos no tiene medallón oficial todavía: pictograma provisional en el mismo
// lenguaje (ilustración plana sobre círculo claro). Sustituir cuando llegue.
const Riesgos: React.FC = () => (
  <svg viewBox="0 0 320 320" aria-hidden="true">
    <circle cx="160" cy="160" r="156" fill="#f6f3f7" />
    <path d="M58 236c22-14 40-14 62 0s40 14 62 0 40-14 62 0 30-10 18-4" fill="none" stroke="#60c0e4" strokeWidth="16" strokeLinecap="round" />
    <path d="M160 58 252 214H68Z" fill="#fccc00" stroke="#4d1f5e" strokeWidth="14" strokeLinejoin="round" />
    <path d="M160 108v52" stroke="#4d1f5e" strokeWidth="18" strokeLinecap="round" />
    <circle cx="160" cy="188" r="11" fill="#4d1f5e" />
    <path d="M86 262l26-16 18 12 24-18" fill="none" stroke="#a86c0c" strokeWidth="10" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const TEMAS: Tema[] = [
  { id: 'politica', nombre: 'Política', fuente: 'Cómputo 2024', grupo: 'Política', color: PALETA.naranja, tinta: '#8f3f05', Pictograma: Politica },
  { id: 'seguridad', nombre: 'Seguridad', fuente: 'Carpetas FGJ 2014-2025', grupo: 'Seguridad', color: PALETA.turquesa, tinta: '#005454', Pictograma: Seguridad },
  { id: 'movilidad', nombre: 'Movilidad', fuente: 'SEMOVI', grupo: 'Movilidad', color: PALETA.magenta, tinta: '#9b0f55', Pictograma: Movilidad },
  { id: 'social', nombre: 'Desarrollo social', sigla: 'IDS', fuente: 'Evalúa CDMX 2020', grupo: 'Índice de Desarrollo Social', color: PALETA.verde, tinta: '#00521f', Pictograma: DesarrolloSocial },
  { id: 'riesgos', nombre: 'Riesgos', grupo: 'Riesgos', color: PALETA.cafe, tinta: '#6b4306', Pictograma: Riesgos }
];

/** Subcapas encendidas: lo que eligió la persona o, si no tocó nada, las predeterminadas (capas.json). */
export const capaEncendida = (c: Capa, elegidas: Record<string, boolean>) => elegidas[c.id] ?? c.predeterminada !== false;

export const capasDelTema = (tema: Tema, capas: Capa[]) => capas.filter((c) => c.grupo === tema.grupo);
export const temaDisponible = (tema: Tema, capas: Capa[]) => capasDelTema(tema, capas).some((c) => c.estado === 'disponible');
