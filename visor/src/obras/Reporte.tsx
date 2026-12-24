import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import logoGobierno from '../assets/logo-gobierno-cdmx.png';
import { CDMX_GEOJSON_BOUNDARY } from '../data/geo/cdmx_alcaldias';
import {
  ETAPAS_REPORTE, ETAPAS_SI_HAY, ETAPA, ORDEN_ESTATUS, SIN_CLASIFICAR, textoCapturado, etiquetaCapturado, OTRAS, PROGRAMA, alcaldiaOficial, dgDe, esOtraAccion, formatoEntero, lugarDe, porDefinir, porDg, porDgCon, porEje, porPrograma, textoAvance,
  type Etapa, type Obra, textoZona, type ColoniaFiltro } from './modelo';
import { parteEnAlcaldia } from './tramos';
import { iconoDe, usePin } from './iconos';
import { ALCALDIA_POR_NOMBRE } from './Mapa';
import './reporte.css';

// Ficha territorial ejecutiva (8 nov 2026). Dos modos, con la organización de los reportes de ejemplo
// (ARCHIVOS DE TRABAJO /Ejemplo de organizacion de informacion) y la identidad del visor:
//   · alcaldía: las obras de una alcaldía (con los filtros del visor);
//   · programa: las obras de los programas elegidos en toda la Ciudad.
// Orden ejecutivo (pedido del 8 nov): 1) resumen y listado de obras; 2) mapa; 3) anexo con la
// información general y los alcances. Sin colonias por ahora (dato en revisión).
// Se guarda como PDF con «Imprimir». Lo que falta en las bases se dice, no se rellena.

/** Anexo de información general y alcances: omitido por ahora (pedido del 8 nov 2026); true para mostrarlo. */
const MOSTRAR_ANEXO = false;

/** `zona`: UT (o colonia) elegida en la alcaldía (9 dic 2026): la ficha lleva solo sus obras y el mapa se acerca a ella. */
export type AlcanceReporte = { tipo: 'alcaldia'; alcaldia: string; zona?: ColoniaFiltro } | { tipo: 'programa'; programas: string[] };

export { ORDEN_ESTATUS };
/** Estatus ejecutivo de SICOPS (7 dic 2026). «En proyecto» y «En planeación» solo salen si hay obras así. */
const ORDEN_FICHA = ORDEN_ESTATUS;
export const ESTATUS = new Map(ETAPAS_REPORTE.map((e) => [e.id, e]));
export const nombreEstatus = (e: Etapa) => ETAPA.get(e)!.singular;
/** Texto oscuro para el amarillo de «En obra» (en blanco no se lee). */
export const colorTexto = (e: Etapa) => (e === 'obra' ? '#b7791f' : ETAPA.get(e)!.color);
/** Estatus de la obra en el listado: el ejecutivo; sin estatus, «Sin clasificar». 9 dic 2026: «sin inicio físico» ya no se muestra (pedido del usuario). */
/** Con `capturado`, debajo va el estatus capturado en SICOPS. 8 dic 2026: las áreas no lo quieren en los listados; apagado de inicio. */
export const EstatusObra: React.FC<{ o: Obra; capturado?: boolean }> = ({ o, capturado = false }) => (
  <>
    {o.etapa
      ? <span className="rp-estatus" style={{ '--e': ETAPA.get(o.etapa)!.color } as React.CSSProperties}>{nombreEstatus(o.etapa)}</span>
      : <span className="rp-estatus" style={{ '--e': SIN_CLASIFICAR.color } as React.CSSProperties}>{SIN_CLASIFICAR.nombre}</span>}
    {capturado && <small className="rp-capturado" title={etiquetaCapturado(o)}>{o.estatusCapturado?.en === 'SIG SOBSE' ? 'SIG' : 'SICOPS'}: {textoCapturado(o).toLowerCase()}</small>}
  </>
);
/** Casilla gris con las obras sin estatus de SICOPS (no se esconden ni se reparten). */
export const KpiSinClasificar: React.FC<{ n: number; total: number }> = ({ n, total }) => (
  <div className="rp-kpi" style={{ '--e': SIN_CLASIFICAR.color } as React.CSSProperties}>
    <span>{SIN_CLASIFICAR.nombre}</span><b>{formatoEntero(n)}</b><small>{total ? Math.round((n / total) * 100) : 0}% · sin estatus de SICOPS</small>
  </div>
);
const fechaLarga = () => new Date().toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });
export const oracion = (t: string) => { const x = t.trim().toLowerCase(); return x.charAt(0).toUpperCase() + x.slice(1); };
export const cifra = (n: number) => n.toLocaleString('es-MX', { maximumFractionDigits: 2 });
const porNombre = (x: Obra, y: Obra) => x.titulo.localeCompare(y.titulo, 'es');
const alcaldiasDe = (lista: Obra[]) => [...new Set(lista.map((o) => o.alcaldias[0]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));

/**
 * Dato complementario de una obra en el listado, según su programa (solo lo que está en las bases):
 *  · Escuelas: nivel educativo registrado en SICOPS (columna tipo, desde 2026-11-09); si no lo trae, por la clave de centro de trabajo dentro de clave_unica (09DPR primaria,
 *    09DES/DST/DTV secundaria, 09DDI educación inicial (CAI), 09DJN preescolar, 09DML CAM, 09FLB apoyo); si no la trae, por el nombre.
 *  · Camina libre, camina segura: luminarias instaladas (suma de alcances de INSTALACIÓN en unidades de luminaria)
 *    y longitud del camino (información general LONGITUD, km).
 *  · Comunidad segura: luminarias instaladas (misma regla).
 *  · Repavimentación: longitud registrada (SIG SOBSE «long (km)»).
 */
const NIVEL_SICOPS: Record<string, string> = {
  CAI: 'Educación inicial (CAI)', 'EDUCACION INICIAL': 'Educación inicial (CAI)', PREESCOLAR: 'Preescolar', PRIMARIA: 'Primaria',
  SECUNDARIA: 'Secundaria', CAM: 'Educación especial (CAM)'
};
export function nivelEscolar(o: Obra): string | null {
  if (o.nivelEscolar) {
    const t = o.nivelEscolar.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
    if (NIVEL_SICOPS[t]) return NIVEL_SICOPS[t];
  }
  const cct = (o.clave ?? '').match(/09[A-Z]([A-Z]{2})\d{4}[A-Z]/)?.[1] ?? '';
  if (/^(DI|IN)$/.test(cct)) return 'Educación inicial (CAI)';
  if (/^(JN|CC)$/.test(cct)) return 'Preescolar';
  if (/^(PR|IX)$/.test(cct)) return 'Primaria';
  if (/^(ES|ST|TV|SN)$/.test(cct)) return 'Secundaria';
  if (/^(ML|DD|BA)$/.test(cct)) return 'Educación especial (CAM)';
  if (/^(LB|LT)$/.test(cct)) return 'Apoyo educativo';
  const n = o.nombre.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/SECUNDARIA/.test(n)) return 'Secundaria';
  if (/\bCAI\b|CENDI|EDUCACION INICIAL/.test(n)) return 'Educación inicial (CAI)';
  if (/JARDIN DE NINOS|PREESCOLAR/.test(n)) return 'Preescolar';
  if (/PRIMARIA/.test(n)) return 'Primaria';
  if (/ATENCION MULTIPLE|\bCAM\b/.test(n)) return 'Educación especial (CAM)';
  return null;
}
export const luminariasInstaladas = (o: Obra) =>
  o.alcances.filter((a) => /INSTALACI/i.test(a.accion ?? '') && /LUMINARIA/i.test(a.unidad ?? '')).reduce((t, a) => t + (a.cantidad ?? 0), 0);
export const longitudInfoKm = (o: Obra) => {
  const x = o.info.filter((i) => /LONGITUD/i.test(i.indicador) && /KILOMETRO/i.test(i.unidad ?? '') && i.valor != null);
  return x.length ? x.reduce((t, i) => t + (i.valor ?? 0), 0) : null;
};
const km = (v: number) => `${v.toLocaleString('es-MX', { maximumFractionDigits: 2 })} km`;
const kmSolo = (v: number) => v.toLocaleString('es-MX', { maximumFractionDigits: 2 });
/** Parte de cada obra que se cuenta (1 = toda). En la ficha de alcaldía, las líneas que cruzan a otras alcaldías
 *  cuentan solo su tramo dentro (tramos.ts). Por debajo de 0.5 % o por encima de 99.5 % se toma como 0 o 1. */
export type Parte = (o: Obra) => number;
const redondea = (f: number) => (f >= 0.995 ? 1 : f <= 0.005 ? 0 : f);
/** Programas cuyas cifras pueden recortarse por alcaldía. El asterisco va SOLO en las cifras que de verdad se recortaron
 *  (obras que cruzan a otra alcaldía; pedido del 9 nov 2026): las que van completas no lo llevan. */
export const PROGRAMAS_APROXIMADOS = new Set(['camina', 'comunidad', 'repavimentacion']);
export const NOTA_APROXIMADO = '* Dato proporcional de acuerdo a la longitud total de la obra en la alcaldía.';
/** Parte del MONTO que se cuenta en la ficha de alcaldía (19 nov 2026): en Camina libre, Comunidad segura y Repavimentación,
 *  la del tramo dentro (igual que los km y las luminarias); en los demás programas, el monto completo. */
export const parteMonto = (parte?: Parte) => (parte ? (o: Obra) => (PROGRAMAS_APROXIMADOS.has(o.programa) ? redondea(parte(o)) : 1) : undefined);
/** Dato bajo el nombre. Con `parte` < 1 dice cuánto cae en la alcaldía y cuánto es en total.
 *  Con `ast`, la cifra recortada (luminarias o km por el tramo dentro) lleva «*» (se explica al final del listado). */
export function complemento(o: Obra, parte = 1, ast = false): string | null {
  const f = redondea(parte);
  const a = ast ? '*' : '';
  // Programa de origen (30 nov 2026): los caminos que la tabla puso en el eje 5 llevan sus luminarias y km como los del eje 4.
  switch (o.origen ?? o.programa) {
    // Escuelas: nivel y, a un lado, la CCT de SICOPS (columna identificador) con el prefijo «CCT_» (pedido del 9 nov 2026).
    case 'escuela': return [nivelEscolar(o) ?? 'Nivel no registrado', o.identificador ? `CCT_${o.identificador}` : null].filter(Boolean).join(' · ');
    case 'camina': {
      const l = luminariasInstaladas(o), k = longitudInfoKm(o);
      // Camina libre que cruza a otra alcaldía: luminarias y km por el tramo dentro, «X de Y» (pedido del 9 nov 2026;
      // antes los km iban completos). Sin «≈»: el asterisco y la nota del final dicen que es proporcional.
      if (f < 1 && (l || k)) {
        return [l ? `${formatoEntero(Math.round(l * f))} de ${formatoEntero(l)} luminarias${a}` : null, k ? `${kmSolo(k * f)} de ${km(k)}${a}` : null].filter(Boolean).join(' · ');
      }
      return [l ? `${formatoEntero(l)} luminarias` : null, k ? km(k) : null].filter(Boolean).join(' · ') || null;
    }
    case 'comunidad': { const l = luminariasInstaladas(o); return l ? `${formatoEntero(Math.round(l * f))}${f < 1 ? ` de ${formatoEntero(l)}` : ''} luminarias${f < 1 ? a : ''}` : null; }
    case 'repavimentacion':
      if (!o.longitudKm) return null;
      return f < 1 ? `${kmSolo(o.longitudKm * f)} de ${km(o.longitudKm)}${a}` : `${km(o.longitudKm)} pavimentados`;
    default: return null;
  }
}

/** Totales del programa para el encabezado del listado (suma de lo registrado; se dice cuántas obras no lo traen). */
const NIVELES: [string, string, string][] = [
  ['Educación inicial (CAI)', 'CAI', 'CAI'], ['Preescolar', 'preescolar', 'preescolares'], ['Primaria', 'primaria', 'primarias'],
  ['Secundaria', 'secundaria', 'secundarias'], ['Educación especial (CAM)', 'CAM', 'CAM'], ['Apoyo educativo', 'de apoyo educativo', 'de apoyo educativo']
];
export function totalesPrograma(programa: string, obras: Obra[], parte?: Parte, ast = false, rotuloDentro = ' dentro de la alcaldía'): { partes: string[]; nota: string | null } | null {
  const lista = unaPorObra(obras);
  // Si todas las obras del grupo vienen del mismo programa de origen, sus totales son los de ese programa.
  const origenes = new Set(lista.map((o) => o.origen ?? o.programa));
  if (origenes.size === 1) [programa] = origenes;
  const a = ast ? '*' : '';
  const faltan = (n: number, que: string) => (n ? `${formatoEntero(n)} ${n === 1 ? 'obra' : 'obras'} sin ${que} registrado` : null);
  const f = (o: Obra) => (parte ? redondea(parte(o)) : 1);
  // En la ficha de alcaldía los km totales se rotulan «dentro de la alcaldía» (pedido del 9 nov 2026).
  const dentro = parte ? rotuloDentro : '';
  // Obras que cruzan a otras alcaldías: se cuenta solo su tramo dentro (el dato de cada obra lo dice bajo su nombre).
  const cruzan = (conDato: (o: Obra) => boolean) => lista.filter((o) => conDato(o) && f(o) < 1).length;
  switch (programa) {
    case 'escuela': {
      const niveles = lista.map(nivelEscolar);
      const partes = NIVELES.map(([nivel, uno, varios]) => { const n = niveles.filter((x) => x === nivel).length; return n ? `${formatoEntero(n)} ${n === 1 ? uno : varios}` : null; }).filter((x): x is string => !!x);
      const sin = niveles.filter((x) => !x).length;
      return { partes, nota: sin ? `${formatoEntero(sin)} sin nivel registrado` : null };
    }
    case 'camina': case 'comunidad': {
      const conLum = lista.filter((o) => luminariasInstaladas(o) > 0);
      const lumPartidas = cruzan((o) => luminariasInstaladas(o) > 0);
      const sumaLum = Math.round(conLum.reduce((t, o) => t + luminariasInstaladas(o) * f(o), 0));
      const partes = [conLum.length ? `${formatoEntero(sumaLum)} luminarias${lumPartidas ? a : ''}` : null];
      const notas = [faltan(lista.length - conLum.length, 'luminarias')];
      if (programa === 'camina') {
        const conKm = lista.filter((o) => (longitudInfoKm(o) ?? 0) > 0);
        // Suma de los km de cada camino: completos los que caen en la alcaldía y, los que cruzan, solo su tramo dentro.
        partes.push(conKm.length ? `${km(conKm.reduce((t, o) => t + longitudInfoKm(o)! * f(o), 0))}${dentro}${conKm.some((o) => f(o) < 1) ? a : ''}` : null);
        notas.push(faltan(lista.length - conKm.length, 'longitud'));
      }
      const p = partes.filter((x): x is string => !!x), n = notas.filter(Boolean);
      return p.length || n.length ? { partes: p, nota: n.length ? n.join(' · ') : null } : null;
    }
    case 'repavimentacion': {
      const conKm = lista.filter((o) => (o.longitudKm ?? 0) > 0);
      return { partes: conKm.length ? [`${km(conKm.reduce((t, o) => t + o.longitudKm! * f(o), 0))}${dentro || ' pavimentados'}${conKm.some((o) => f(o) < 1) ? a : ''}`] : [], nota: faltan(lista.length - conKm.length, 'longitud') };
    }
    default: return null;
  }
}

export function conteo(obras: Obra[]) {
  const c: Record<Etapa, number> = { planeacion: 0, proyecto: 0, obra: 0, terminada: 0, inaugurada: 0 };
  for (const o of obras) if (o.etapa) c[o.etapa]++;
  return c;
}
/** Una vez por obra (las UT de Yólotl repiten el polígono completo). */
export function unaPorObra(obras: Obra[]) {
  const vistos = new Set<string>();
  return obras.filter((o) => { const k = o.pueblo ? `pueblo:${o.pueblo.clave}` : o.id; if (vistos.has(k)) return false; vistos.add(k); return true; });
}
/** Alcances sumados, agrupados por acción → concepto · unidad. */
export function alcancesPorAccion(obras: Obra[]) {
  const suma = new Map<string, { accion: string; concepto: string; unidad: string; total: number }>();
  for (const o of unaPorObra(obras)) for (const a of o.alcances) {
    if (a.cantidad == null || !a.concepto) continue;
    const k = `${a.accion ?? ''}|${a.concepto}|${a.unidad ?? ''}`.toUpperCase();
    const x = suma.get(k) ?? { accion: oracion(a.accion || 'Sin acción'), concepto: a.concepto, unidad: a.unidad ?? '', total: 0 };
    x.total += a.cantidad; suma.set(k, x);
  }
  const grupos = new Map<string, { concepto: string; unidad: string; total: number }[]>();
  for (const x of [...suma.values()].sort((a, b) => a.concepto.localeCompare(b.concepto, 'es'))) grupos.set(x.accion, [...(grupos.get(x.accion) ?? []), x]);
  return [...grupos].sort((a, b) => a[0].localeCompare(b[0], 'es'));
}
/** Información general sumada por indicador y unidad (sin población por radio: se traslapa entre obras). */
export function infoSumada(obras: Obra[]) {
  const suma = new Map<string, { indicador: string; unidad: string; total: number; obras: number }>();
  for (const o of unaPorObra(obras)) for (const i of o.info) {
    if (i.valor == null || /POBLACI/i.test(i.indicador)) continue;
    const k = `${i.indicador}|${i.unidad ?? ''}`.toUpperCase();
    const x = suma.get(k) ?? { indicador: oracion(i.indicador), unidad: i.unidad ?? '', total: 0, obras: 0 };
    x.total += i.valor; x.obras++; suma.set(k, x);
  }
  return [...suma.values()].sort((a, b) => b.obras - a.obras || a.indicador.localeCompare(b.indicador, 'es'));
}
export const formatoInfo = (total: number, unidad: string) => (/PESOS/i.test(unidad) ? `$${(total / 1e6).toLocaleString('es-MX', { maximumFractionDigits: 1 })} millones` : `${cifra(total)} ${unidad.toLowerCase()}`);

/** Ubicación en la Ciudad (SVG de los 16 límites); resalta las alcaldías indicadas. */
export const Ubicacion: React.FC<{ resaltar: Set<string> }> = ({ resaltar }) => {
  const feats = CDMX_GEOJSON_BOUNDARY.features;
  const pts = feats.flatMap((f) => (f.geometry.coordinates.flat() as number[][]));
  const [x0, x1] = [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))];
  const [y0, y1] = [Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[1]))];
  const k = Math.cos((((y0 + y1) / 2) * Math.PI) / 180);
  const W = 200, H = (W * (y1 - y0)) / ((x1 - x0) * k);
  const xy = (p: number[]) => `${(((p[0] - x0) * k) / ((x1 - x0) * k)) * W},${((y1 - p[1]) / (y1 - y0)) * H}`;
  return (
    <svg className="rp-ubicacion" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ubicación en la Ciudad de México">
      {feats.map((f) => {
        const nombre = alcaldiaOficial(f.properties.name) ?? f.properties.name;
        return <path key={f.properties.id} d={(f.geometry.coordinates as number[][][]).map((r) => `M${r.map(xy).join('L')}Z`).join('')} data-esta={resaltar.has(nombre) || undefined} />;
      })}
    </svg>
  );
};

export const Swatch: React.FC<{ programa: string }> = ({ programa }) => {
  const p = PROGRAMA.get(programa);
  // Los programas con icono (iconos.ts) llevan su pin del color del eje, igual que en el mapa; los demás, su color.
  const pin = usePin(programa);
  if (iconoDe(programa)) return pin ? <img className="rp-swatch-icono" src={pin} alt="" aria-hidden="true" /> : <i className="rp-swatch-icono" aria-hidden="true" />;
  return <i className="rp-swatch" data-forma={p?.forma} style={{ '--c': p?.color ?? '#6f6478' } as React.CSSProperties} aria-hidden="true" />;
};
/** Gris de las metas «por definir» (sin estatus): el mismo de «Otras acciones». */
export const COLOR_POR_DEFINIR = OTRAS.color;
/** Casilla «Por definir» junto a las de estatus (13 nov 2026): así las casillas suman el total de la ficha. */
export const KpiPorDefinir: React.FC<{ n: number; total: number }> = ({ n, total }) => (
  <div className="rp-kpi rp-kpi-pordefinir" style={{ '--e': COLOR_POR_DEFINIR } as React.CSSProperties}>
    <span>Por definir</span>
    <b>{formatoEntero(n)}</b>
    <small>{total ? Math.round((n / total) * 100) : 0}% · meta sin referencia geográfica</small>
  </div>
);
/**
 * «N obras sin frente definido», como en el visor (13 nov 2026): las obras que se cuentan pero no tienen ubicación
 * para verse en el mapa, por programa, y las metas «por definir» (Parques Alegría, Puentes peatonales).
 */
export const BloqueSinFrente: React.FC<{ obras: Obra[]; faltan: { programa: string; faltan: number; meta?: number }[] }> = ({ obras, faltan }) => {
  const sin = obras.filter((o) => !o.coordenadas);
  const total = sin.length + faltan.reduce((t, x) => t + x.faltan, 0);
  if (!total) return null;
  const grupos = porPrograma(sin).sort((a, b) => b.obras.length - a.obras.length);
  return (
    <div className="rp-sinfrente">
      <p className="rp-sinfrente-cab"><b>{formatoEntero(total)}</b> {total === 1 ? 'obra sin frente definido' : 'obras sin frente definido'} <small>Se cuentan, pero aún no tienen ubicación para verse en el mapa.</small></p>
      <ul>
        {grupos.map(({ programa, obras: lista }) => (
          <li key={programa.id}><Swatch programa={programa.id} /><span>{programa.nombre}</span><b>{formatoEntero(lista.length)}</b><small>sin frente definido</small></li>
        ))}
        {faltan.map((x) => (
          <li key={`meta-${x.programa}`}><Swatch programa={x.programa} /><span>{PROGRAMA.get(x.programa)?.nombre ?? x.programa}{x.meta != null && <i> · meta {formatoEntero(x.meta)}</i>}</span><b>{formatoEntero(x.faltan)}</b><small>por definir</small></li>
        ))}
      </ul>
    </div>
  );
};
export const ChipsDg: React.FC<{ obras: Obra[]; faltan?: { faltan: number; dg?: string | null }[] }> = ({ obras, faltan = [] }) => {
  const dgs = porDgCon(obras, faltan);
  return <p className="rp-dgs">{dgs.map(({ dg, n }) => <em key={dg?.clave ?? '—'} style={{ '--c': dg?.color ?? '#9a8fa3' } as React.CSSProperties} title={dg?.nombre}>{dg?.corto ?? 'Sin dirección'}{dgs.length > 1 && <b> {formatoEntero(n)}</b>}</em>)}</p>;
};

export const Reporte: React.FC<{
  alcance: AlcanceReporte; obras: Obra[]; mapa: string | null; colorPor: 'programa' | 'estatus';
  etapasFiltro: Etapa[]; aniosFiltro?: number[]; programasFiltro?: string[]; filtros?: string | null; onCerrar: () => void;
  /** Direcciones Generales elegidas en el visor (16 nov 2026): se dicen en el contexto; las metas por definir no tienen DG. */
  dgsFiltro?: string[];
  /** Trazos de las obras: en la ficha de alcaldía, las líneas que cruzan a otra cuentan solo su tramo dentro. */
  geometrias?: Map<string, GeoJSON.Geometry>;
  /** Todas las obras (sin filtros): las metas «por definir» se calculan contra todo lo registrado del programa. */
  todas?: Obra[];
}> = ({ alcance, obras, mapa, colorPor, etapasFiltro, aniosFiltro = [], programasFiltro = [], dgsFiltro = [], onCerrar, geometrias, todas }) => {
  const esAlcaldia = alcance.tipo === 'alcaldia';
  const parte: Parte | undefined = alcance.tipo === 'alcaldia' && geometrias ? (o) => parteEnAlcaldia(o, alcance.alcaldia, ALCALDIA_POR_NOMBRE.get(alcance.alcaldia)?.anillos, geometrias) : undefined;
  const universo = alcance.tipo === 'alcaldia' ? obras.filter((o) => o.alcaldias.includes(alcance.alcaldia)) : obras.filter((o) => alcance.programas.includes(o.programa));
  // 26 nov 2026: las «Otras obras» nunca se cuentan (tampoco en la ficha de programa); salen aparte.
  const contadas = universo.filter((o) => !esOtraAccion(o));
  const otras = universo.filter(esOtraAccion);
  const grupos = porPrograma(contadas);
  const nombrados = grupos.length ? grupos : porPrograma(otras);
  const titulo = alcance.tipo === 'alcaldia' ? alcance.alcaldia : nombrados.length === 1 ? nombrados[0].programa.nombre : `${nombrados.length} programas`;

  useEffect(() => {
    const t = document.title;
    document.title = `Ficha territorial · ${titulo}`;
    document.documentElement.classList.add('rp-imprimiendo');
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onCerrar();
    window.addEventListener('keydown', esc);
    return () => { document.title = t; document.documentElement.classList.remove('rp-imprimiendo'); window.removeEventListener('keydown', esc); };
  }, [titulo, onCerrar]);

  const c = conteo(contadas);
  // Metas «por definir» (13 nov 2026): en la ficha de programa se suman al total, igual que en el visor
  // (Parques Alegría 52, Puentes peatonales 130). Sin ubicación, no aplican a la ficha de alcaldía.
  const faltan = alcance.tipo === 'programa' && alcance.programas.length
    ? porDefinir(todas ?? obras, { etapas: etapasFiltro, anios: aniosFiltro, dgs: dgsFiltro, programas: alcance.programas, otras: true })
    : [];
  const nFaltan = faltan.reduce((t, x) => t + x.faltan, 0);
  const faltanDe = (id: string) => faltan.find((x) => x.programa === id)?.faltan ?? 0;
  const total = contadas.length + nFaltan;
  // Las metas por definir son «En planeación» (7 dic 2026), como en SICOPS.
  c.planeacion += nFaltan;
  // Estatus: los elegidos en el filtro (o los cuatro). Con uno solo no se desglosa: el total ya es de ese estatus.
  const mostrados = etapasFiltro.length ? ORDEN_FICHA.filter((e) => etapasFiltro.includes(e)) : ORDEN_FICHA.filter((e) => !ETAPAS_SI_HAY.includes(e) || c[e] > 0);
  const nSinClasificar = etapasFiltro.length ? 0 : contadas.filter((o) => !o.etapa).length;
  const unico = mostrados.length === 1 ? mostrados[0] : null;
  const conObras = mostrados.filter((e) => c[e] > 0);
  const alcaldias = alcaldiasDe(contadas);
  const ejes = [...new Set(grupos.map((g) => lugarDe(g.programa.id).eje).filter((e) => !!e))];
  // Contexto de lo que muestra la ficha, redactado a partir de los filtros del visor.
  const lista = (xs: string[], y = 'y') => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} ${y} ${xs[xs.length - 1]}` : xs[0] ?? '');
  const contexto = (() => {
    const anios = [...aniosFiltro].sort();
    const presentes = [...new Set(contadas.map((o) => o.anio).filter((a): a is number => a != null))].sort();
    const ejercicios = anios.length === 1 ? `del ejercicio ${anios[0]}` : anios.length ? `de los ejercicios ${lista(anios.map(String))}`
      : presentes.length > 1 ? `de todos los ejercicios (${presentes[0]} a ${presentes[presentes.length - 1]})` : presentes.length ? `del ejercicio ${presentes[0]}` : '';
    const programas = esAlcaldia && programasFiltro.length ? ` de ${programasFiltro.length === 1 ? 'el programa' : 'los programas'} ${lista(programasFiltro.map((id) => `«${PROGRAMA.get(id)?.nombre ?? id}»`))}` : '';
    const nombres = (es: Etapa[]) => es.map((e) => nombreEstatus(e).toLowerCase());
    const estatus = etapasFiltro.length ? ` con estatus de ${lista(nombres(mostrados))}` : '';
    const direcciones = dgsFiltro.length ? ` a cargo de ${lista([...dgsFiltro].sort().map((d) => dgDe(d)!.corto))}` : '';
    const fuera = ORDEN_FICHA.filter((e) => !mostrados.includes(e));
    const enZona = alcance.tipo === 'alcaldia' && alcance.zona ? ` de la ${textoZona(alcance.zona)}` : '';
    return `La ficha muestra obras${enZona}${programas} ${ejercicios}${direcciones}${estatus}.${etapasFiltro.length && fuera.length ? ` No se consideran obras ${lista(nombres(fuera), 'ni')}.` : ''}`.replace(/\s+/g, ' ').replace(' .', '.');
  })();


  /** Tabla de obras (sin colonia por ahora); en modo programa, agrupada por alcaldía. */
  const tablaObras = (lista: Obra[], porAlcaldia: boolean) => {
    const bloques = porAlcaldia
      ? alcaldiasDe(lista).map((a) => ({ a: a as string | null, obras: lista.filter((o) => o.alcaldias[0] === a).sort(porNombre) }))
      : [{ a: null as string | null, obras: [...lista].sort(porNombre) }];
    const cols = unico ? 6 : 7;
    let n = 0;
    return (
      <table className="rp-tabla rp-tabla-obras">
        <thead><tr><th>#</th><th>Obra / sitio</th><th>Colonia (UT)</th><th>DG</th><th>Año</th>{!unico && <th>Estatus</th>}<th>Avance</th></tr></thead>
        {bloques.map(({ a, obras: del }) => (
          <tbody key={a ?? 'todas'}>
            {a && <tr className="rp-grupo"><td colSpan={cols}>{a}</td></tr>}
            {del.map((o) => {
              const e = o.etapa ? ESTATUS.get(o.etapa) : null;
              n++;
              return (
                <tr key={o.id}>
                  <td className="rp-n">{n}</td>
                  <td><b>{o.titulo}</b>{complemento(o, parte?.(o), true) && <small className="rp-complemento">{complemento(o, parte?.(o), true)}</small>}{!o.coordenadas && <small className="rp-sin-frente">sin frente definido</small>}</td>
                  <td className="rp-colonia">{o.colonia ?? '—'}</td>
                  <td>{o.dg ? <em className="rp-dg" style={{ '--c': dgDe(o.dg)!.color } as React.CSSProperties}>{dgDe(o.dg)!.corto}</em> : '—'}</td>
                  <td className="rp-num">{o.anio ?? '—'}</td>
                  {!unico && <td><EstatusObra o={o} /></td>}
                  <td className="rp-avance">
                    {o.avance != null ? <><span className="rp-barra-av"><span style={{ width: `${Math.min(100, Math.max(0, o.avance))}%`, background: e?.color ?? '#672c7b' }} /></span><b>{textoAvance(o.avance)}</b></> : <small>Sin dato</small>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
    );
  };

  /** «8 terminadas», «1 inaugurada» o «7 terminadas y 2 inauguradas» (solo estatus con obras). */
  const textoEstatus = (lista: Obra[]) => {
    const k = conteo(lista);
    const partes = mostrados.filter((e) => k[e] > 0).map((e) => `${formatoEntero(k[e])} ${(k[e] === 1 ? nombreEstatus(e) : ESTATUS.get(e)!.nombre).toLowerCase()}`);
    return partes.length > 1 ? `${partes.slice(0, -1).join(', ')} y ${partes[partes.length - 1]}` : partes[0] ?? '';
  };
  /** Cifra del resumen: el total grande y, debajo, su estatus en texto (con un solo estatus, solo la palabra). */
  const cifraResumen = (lista: Obra[]) => {
    const k = conteo(lista);
    const con = mostrados.filter((e) => k[e] > 0);
    const palabra = (e: Etapa, n: number) => (n === 1 ? nombreEstatus(e) : ESTATUS.get(e)!.nombre).toLowerCase();
    // Cada estatus en su color (azul inaugurada, verde terminada…), sin puntos.
    const partes = unico
      ? [{ e: unico, texto: palabra(unico, lista.length) }]
      : con.length === 1
        ? [{ e: con[0], texto: palabra(con[0], lista.length) }]
        : con.map((e) => ({ e, texto: `${formatoEntero(k[e])} ${palabra(e, k[e])}` }));
    return (
      <span className="rp-cifra">
        <b>{formatoEntero(lista.length)}</b>
        <small>{partes.map((x, i) => <React.Fragment key={x.e}>{i > 0 && <span className="rp-cifra-sep"> · </span>}<em style={{ color: colorTexto(x.e) }}>{x.texto}</em></React.Fragment>)}</small>
      </span>
    );
  };

  /** Reparto por Dirección General de las obras de un programa: es una partición del mismo total
   *  (cada obra tiene una sola DG), así que no suma obras; solo aparece si participan dos o más. */
  const repartoDg = (lista: Obra[]) => {
    const dgs = porDg(lista);
    if (dgs.length < 2) return null;
    return <small className="rp-reparto-dg">{dgs.map(({ dg, n }) => <em key={dg?.clave ?? '—'} style={{ '--c': dg?.color ?? '#9a8fa3' } as React.CSSProperties} title={dg?.nombre}>{dg?.corto ?? 'Sin dirección'} <b>{formatoEntero(n)}</b></em>)}</small>;
  };

  /** Línea de totales del programa (luminarias, km, escuelas por nivel). */
  const totales = (programa: string, lista: Obra[]) => {
    const t = totalesPrograma(programa, lista, parte, true);
    // Solo las cifras: las notas de «N obras sin … registrado» no salen en la ficha (pedido del 9 nov 2026).
    if (!t || !t.partes.length) return null;
    return (
      <p className="rp-prog-totales">
        {t.partes.map((x, i) => <React.Fragment key={x}>{i > 0 && <span className="rp-cifra-sep"> · </span>}<b>{x}</b></React.Fragment>)}
      </p>
    );
  };

  const anexos = grupos.map(({ programa, obras: lista }) => ({ programa, info: infoSumada(lista), alcances: alcancesPorAccion(lista) })).filter((x) => x.info.length || x.alcances.length);

  return createPortal(
    <div className="rp" role="dialog" aria-modal="true" aria-label={`Ficha territorial: ${titulo}`}>
      <style>{`@page { @bottom-left { content: "Ficha territorial · ${titulo.replace(/["\\]/g, '')}"; } }`}</style>
      <div className="rp-barra">
        <p><b>Ficha territorial · {titulo}</b><span>Se guarda como PDF desde «Imprimir» (elige «Guardar como PDF»).</span></p>
        <button type="button" className="ut-btn ut-btn-solido" onClick={() => window.print()}><Printer size={17} aria-hidden="true" /> Imprimir o guardar PDF</button>
        <button type="button" className="ut-cerrar" onClick={onCerrar} aria-label="Cerrar el reporte"><X size={20} /></button>
      </div>

      {/* 1 · Resumen ejecutivo y listado de obras */}
      <section className="rp-hoja rp-hoja-flujo">
        <header className="rp-cab">
          <img src={logoGobierno} alt="Gobierno de la Ciudad de México" />
          <div className="rp-cab-txt">
            <p className="rp-ante">Secretaría de Obras y Servicios</p>
            <p className="rp-cab-tit">Ficha territorial</p>
          </div>
          <div className="rp-cab-fecha">
            <span className="rp-etiqueta">{esAlcaldia ? 'Alcaldía' : 'Programa'}</span>
            <small>Generado el {fechaLarga()}</small>
          </div>
        </header>

        {/* Qué se analiza: lo primero que se lee */}
        <div className="rp-ident">
          <div className="rp-ident-nombre">
            <p className="rp-ident-nivel">Nivel de análisis · <b>{esAlcaldia ? 'Alcaldía' : 'Programa'}</b>{alcance.tipo === 'alcaldia' && alcance.zona && <> · {textoZona(alcance.zona)}</>}{!esAlcaldia && ejes.length === 1 && <> · Eje {ejes[0]!.n}: {ejes[0]!.corto}</>}</p>
            <h1 data-largo={titulo.length > 30 || undefined}>{titulo}</h1>
          </div>
          <div className="rp-ident-cifras">
            <div><b>{formatoEntero(total)}</b><span>{total === 1 ? 'obra' : 'obras'}</span></div>
            {esAlcaldia
              ? <div><b>{formatoEntero(grupos.length)}</b><span>{grupos.length === 1 ? 'programa' : 'programas'}</span></div>
              : <div><b>{formatoEntero(alcaldias.length)}</b><span>{alcaldias.length === 1 ? 'alcaldía' : 'alcaldías'}</span></div>}
          </div>
        </div>
        <p className="rp-contexto">{contexto}</p>

        <div className="rp-bloque">
          <h2 className="rp-h2">Resumen</h2>
          <div className={`rp-estatus-kpis${unico ? ' rp-estatus-uno' : ''}`} style={{ gridTemplateColumns: unico ? undefined : `repeat(${mostrados.length + (nSinClasificar ? 1 : 0)}, 1fr)` }}>
            {mostrados.map((e) => (
              <div key={e} className="rp-kpi" data-cero={!c[e] || undefined} style={{ '--e': ESTATUS.get(e)!.color } as React.CSSProperties}>
                <span>{ESTATUS.get(e)!.nombre}</span>
                <b>{formatoEntero(c[e])}</b>
                <small>{unico ? 'Solo obras con este estatus (filtro del visor)' : `${total ? Math.round((c[e] / total) * 100) : 0}% de las obras`}{e === 'planeacion' && nFaltan > 0 && ` · sin frente definido`}</small>
              </div>
            ))}
            {nSinClasificar > 0 && <KpiSinClasificar n={nSinClasificar} total={total} />}
          </div>
          <div className="rp-totales">
            <div className="rp-totales-dg"><span>Por Dirección General</span><ChipsDg obras={contadas} faltan={faltan} /></div>
          </div>
          <BloqueSinFrente obras={contadas} faltan={faltan} />
        </div>

        {esAlcaldia && grupos.length > 1 && (
          <div className="rp-bloque">
            <h2 className="rp-h2">Obras por eje y programa</h2>
            <div className="rp-ejes">
              {porEje(grupos).map(({ eje, grupos: delEje }) => (
                <section key={eje?.n ?? 0} className="rp-eje-tarjeta" style={{ '--c': eje?.color ?? OTRAS.color } as React.CSSProperties}>
                  <header><i>{eje ? eje.n : '+'}</i><span>{eje ? eje.nombre : OTRAS.nombre}</span></header>
                  {delEje.map(({ programa, obras: lista }) => (
                    <div key={programa.id} className="rp-prog-fila"><span>{programa.nombre}{repartoDg(lista)}</span>{cifraResumen(lista)}</div>
                  ))}
                </section>
              ))}
              {otras.length > 0 && (
                <section className="rp-eje-tarjeta rp-eje-otras" style={{ '--c': OTRAS.color } as React.CSSProperties}>
                  <header><i>+</i><span>{OTRAS.nombre}</span></header>
                  {porPrograma(otras).map(({ programa, obras: lista }) => (
                    <div key={programa.id} className="rp-prog-fila"><span>{programa.nombre}{repartoDg(lista)}</span>{cifraResumen(lista)}</div>
                  ))}
                </section>
              )}
            </div>
          </div>
        )}
        {!esAlcaldia && alcaldias.length > 1 && (
          <div className="rp-bloque">
            <h2 className="rp-h2">Resumen por alcaldía</h2>
            <div className="rp-alc-mosaicos">
              {alcaldias.map((a) => <div key={a} className="rp-alc-mosaico"><span>{a}</span>{cifraResumen(contadas.filter((o) => o.alcaldias[0] === a))}</div>)}
            </div>
          </div>
        )}

      </section>

      {/* 2 · Listado de obras (desde la hoja 2) */}
      <section className="rp-hoja rp-hoja-flujo rp-hoja-listado">
        <div className="rp-bloque rp-bloque-primero">
          <h2 className="rp-h2">Listado de obras</h2>
          {porEje(grupos).flatMap(({ eje, grupos: delEje }) => delEje.map(({ programa, obras: lista }, i) => (
            <div key={programa.id} className="rp-listado">
              {i === 0 && (esAlcaldia ? grupos.length > 1 : ejes.length > 1) && <p className="rp-ante rp-anexo-eje">{eje ? `Eje ${eje.n} · ${eje.nombre}` : OTRAS.nombre}</p>}
              {grupos.length > 1 && (
                <div className="rp-programa-cab">
                  <Swatch programa={programa.id} />
                  <div><p className="rp-ante">Programa</p><h3>{programa.nombre}</h3>{totales(programa.id, lista)}</div>
                </div>
              )}
              {grupos.length === 1 && esAlcaldia && (
                <><p className="rp-programa-linea"><Swatch programa={programa.id} /><span>{eje ? `Eje ${eje.n} · ` : ''}<b>{programa.nombre}</b></span></p>{totales(programa.id, lista)}</>
              )}
              {!esAlcaldia && grupos.length === 1 && totales(programa.id, lista)}
              {tablaObras(lista, !esAlcaldia)}
            </div>
          )))}
          {/* Significado del asterisco: solo si alguna cifra se recortó por alcaldía. */}
          {grupos.some(({ programa, obras: lista }) => !!totalesPrograma(programa.id, lista, parte, true)?.partes.some((x) => x.includes('*')))
            && <p className="rp-nota-asterisco">{NOTA_APROXIMADO}</p>}
        </div>
      </section>

      {/* 3 · Mapa */}
      <section className="rp-hoja rp-hoja-h">
        <div className="rp-mapa">
          {mapa ? <img src={mapa} alt={`Mapa de las obras: ${titulo}`} /> : <p className="rp-sin-mapa">No fue posible capturar el mapa en este navegador.</p>}
        </div>
        <aside className="rp-leyenda">
          <img src={logoGobierno} alt="Gobierno de la Ciudad de México" className="rp-leyenda-logo" />
          <p className="rp-ante">{esAlcaldia ? 'Alcaldía' : 'Programa'}</p>
          <h2 data-largo={titulo.length > 26 || undefined}>{titulo}</h2>
          {colorPor === 'estatus' ? (
            <><h3>Estatus</h3><ul>{conObras.map((e) => <li key={e}><i className="rp-punto" style={{ background: ESTATUS.get(e)!.color }} />{nombreEstatus(e)}</li>)}</ul></>
          ) : (
            porEje(grupos).map(({ eje, grupos: delEje }) => (
              <React.Fragment key={eje?.n ?? 0}>
                <h3 className="rp-leyenda-eje" style={{ '--c': eje?.color ?? OTRAS.color } as React.CSSProperties}>{eje ? `Eje ${eje.n} · ${eje.corto}` : OTRAS.nombre}</h3>
                <ul>{delEje.map((g) => <li key={g.programa.id}><Swatch programa={g.programa.id} /><span>{g.programa.nombre} <b>({formatoEntero(g.obras.length + faltanDe(g.programa.id))})</b></span></li>)}</ul>
              </React.Fragment>
            ))
          )}
          <h3>Ubicación en la Ciudad</h3>
          <Ubicacion resaltar={new Set(alcance.tipo === 'alcaldia' ? [alcance.alcaldia] : alcaldias)} />
        </aside>
      </section>

      {/* 4 · Anexo: información general y alcances */}
      {MOSTRAR_ANEXO && anexos.length > 0 && (
        <section className="rp-hoja rp-hoja-flujo rp-anexo">
          <p className="rp-ante">Anexo</p>
          <h2 className="rp-h2 rp-anexo-tit">Información general y alcances</h2>
          {anexos.map(({ programa, info, alcances }) => (
            <div key={programa.id} className="rp-anexo-prog">
              <div className="rp-programa-cab rp-programa-cab-min"><Swatch programa={programa.id} /><div><p className="rp-ante">Programa</p><h3>{programa.nombre}</h3></div></div>
              {info.length > 0 && (
                <div className="rp-info">
                  <h4>Información general</h4>
                  <table className="rp-tabla"><tbody>{info.map((x) => <tr key={x.indicador + x.unidad}><td>{x.indicador}</td><td className="rp-num"><b>{formatoInfo(x.total, x.unidad)}</b></td></tr>)}</tbody></table>
                </div>
              )}
              {alcances.length > 0 && (
                <div className="rp-alcances">
                  <h4>Alcances</h4>
                  {alcances.map(([accion, lista]) => (
                    <div key={accion} className="rp-accion">
                      <p className="rp-accion-tit">{accion}</p>
                      <ul>{lista.map((a) => <li key={a.concepto + a.unidad}>{oracion(a.concepto)} · <b>{cifra(a.total)}</b> {a.unidad.toLowerCase()}</li>)}</ul>
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </section>
      )}
    </div>,
    document.body
  );
};
