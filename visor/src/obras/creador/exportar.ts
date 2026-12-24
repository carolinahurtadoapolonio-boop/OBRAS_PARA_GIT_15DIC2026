// Datos del reporte en JSON y GeoJSON (7 dic 2026). Mismas obras, orden, número y correcciones que el PDF y el Excel,
// pero SOLO los datos que se eligieron en las opciones del reporte (paso 3 · Columnas; «Con montos» en el paso 1;
// comentarios marcados en el paso 4). Tabular: un renglón por obra, con los mismos campos en todas.
// Sin React: lo prueban las pruebas del creador.

import { PROGRAMA, SIN_CLASIFICAR, ETAPA, OTRAS, lugarDe, textoCapturado, type Obra } from '../modelo';
import {
  SIN_COLONIA, alcaldiaDeGrupo, claveUnica, coloniasDe, comentarioDe, conCaja, montosDelReporte, numerosEnGrupo, ordenListado, nivelesEfectivos, contexto,
  type FiltroReporte, type OpcionesReporte
} from './opciones';

export type ValorDato = string | number | null;
export interface DatosReporte {
  /** Nombres de los campos, en orden (los mismos en cada renglón). */
  campos: string[];
  filas: Record<string, ValorDato>[];
}

/**
 * Renglones del reporte con los campos elegidos. «Obra» va siempre. Los demás, según las columnas del listado:
 * aquí no se esconden por el agrupado (en un archivo de datos no hay títulos de grupo que los repitan).
 * Montos: solo con «Con montos» y la columna «Monto» prendida; con lo corregido a mano y, en la ficha de alcaldía, por tramo.
 */
export function datosReporte(obras: Obra[], f: FiltroReporte, o: OpcionesReporte, tramos?: { monto?: (x: Obra) => number }): DatosReporte {
  const c = o.listado.columnas;
  const ordenadas = ordenListado(obras, f, o);
  const conGrupo = c.numeroGrupo && nivelesEfectivos(o.listado, contexto(obras, f)).length > 0;
  const enGrupo = conGrupo ? numerosEnGrupo(obras, f, o) : {};
  const conProyecto = ordenadas.some((x) => x.sipro);
  const conMonto = o.conMontos && c.monto;
  const lector = montosDelReporte(obras, o.ediciones, tramos?.monto);
  const conComentarios = ordenadas.some((x) => comentarioDe(o, x.id));
  const ed = (x: Obra) => o.ediciones[x.id] ?? {};

  const campos: string[] = [
    ...(c.numero ? ['CONS'] : []), ...(conGrupo ? ['# en el grupo'] : []), 'Obra',
    ...(c.programa ? ['Eje', 'Programa'] : []), ...(c.calle ? ['Calle'] : []), ...(c.colonia ? ['Colonia'] : []), ...(c.alcaldia ? ['Alcaldía'] : []),
    ...(c.dg ? ['Dirección General'] : []), ...(c.anio ? ['Año'] : []),
    ...(conProyecto && c.fase ? ['Fase del proyecto'] : []), ...(conProyecto && c.avanceProyecto ? ['Avance del proyecto (%)'] : []),
    ...(c.estatus ? ['Estatus', 'Sin inicio físico', 'Estatus capturado en SICOPS'] : []),
    ...(c.avance ? ['Avance físico (%)'] : []),
    ...(conMonto ? [lector.hay ? 'Monto (con correcciones)' : 'Monto registrado'] : []),
    ...(c.clave ? ['Clave'] : []),
    ...(conComentarios ? ['Comentario'] : [])
  ];
  const montosVistos = new Set<string>();
  const filas = ordenadas.map((x, i) => {
    const e = ed(x);
    const colonias = x.pueblo && x.coloniaRegistrada ? [x.coloniaRegistrada] : coloniasDe(x).filter((k) => k.clave !== SIN_COLONIA).map((k) => k.nombre);
    // Las UT de Yólotl repiten el monto del pueblo completo: va solo en la primera, para que la suma no lo repita.
    const k = claveUnica(x), m = lector.de(x);
    const monto = m != null && !montosVistos.has(k) ? m : null;
    montosVistos.add(k);
    const fila: Record<string, ValorDato> = {
      ...(c.numero ? { CONS: i + 1 } : {}),
      ...(conGrupo ? { '# en el grupo': enGrupo[x.id] ?? null } : {}),
      Obra: e.nombre?.trim() || conCaja(x.titulo, x.nombre, o.caja),
      // 9 dic 2026: eje del programa (el mismo del panel, de la tabla de ejes del área), junto al programa.
      ...(c.programa ? { Eje: (() => { const e = lugarDe(x.programa).eje; return e ? `Eje ${e.n} · ${e.nombre}` : OTRAS.nombre; })() } : {}),
      ...(c.programa ? { Programa: PROGRAMA.get(x.programa)?.nombre ?? x.programa } : {}),
      ...(c.calle ? { Calle: x.ubicacion ?? null } : {}),
      ...(c.colonia ? { Colonia: e.colonia?.trim() || (colonias.length ? colonias.join(', ') : null) } : {}),
      ...(c.alcaldia ? { Alcaldía: e.alcaldia?.trim() || alcaldiaDeGrupo(x, f.alcaldias) || null } : {}),
      ...(c.dg ? { 'Dirección General': x.dg ?? null } : {}),
      ...(c.anio ? { Año: x.anio ?? null } : {}),
      ...(conProyecto && c.fase ? { 'Fase del proyecto': x.sipro?.fase || null } : {}),
      ...(conProyecto && c.avanceProyecto ? { 'Avance del proyecto (%)': x.sipro?.avance ?? null } : {}),
      ...(c.estatus ? {
        Estatus: x.etapa ? ETAPA.get(x.etapa)!.singular : SIN_CLASIFICAR.nombre,
        'Sin inicio físico': x.etapa === 'obra' ? (x.sinInicioFisico ? 'Sí' : 'No') : null,
        'Estatus capturado en SICOPS': textoCapturado(x) === 'Sin dato' ? null : `${textoCapturado(x)}${x.estatusCapturado?.en === 'SIG SOBSE' ? ' (SIG SOBSE)' : ''}`
      } : {}),
      ...(c.avance ? { 'Avance físico (%)': x.avance } : {}),
      ...(conMonto ? { [campos.find((n) => n.startsWith('Monto'))!]: monto } : {}),
      ...(c.clave ? { Clave: x.clave ?? null } : {}),
      ...(conComentarios ? { Comentario: comentarioDe(o, x.id) } : {})
    };
    return fila;
  });
  return { campos, filas };
}

/** Datos del reporte para el archivo .json: lo que describe el reporte y la tabla de obras. */
export function jsonReporte(d: DatosReporte, meta: { titulo: string; ficha: string; fecha: string; criterios: string }): string {
  return JSON.stringify({ reporte: { ...meta, obras: d.filas.length, campos: d.campos }, obras: d.filas }, null, 1);
}

/**
 * GeoJSON del reporte: una Feature por obra con su trazo (punto, línea o polígono, como en el mapa) y los mismos campos
 * en `properties`. Las obras sin ubicación van con `geometry: null` (válido en GeoJSON) para que no se pierdan.
 */
export function geojsonReporte(d: DatosReporte, ordenadas: Obra[], geometrias: Map<string, GeoJSON.Geometry>, meta: { titulo: string; ficha: string; fecha: string; criterios: string }): string {
  const features = d.filas.map((p, i) => {
    const x = ordenadas[i];
    const g = geometrias.get(x.id) ?? (x.coordenadas ? { type: 'Point', coordinates: x.coordenadas } as GeoJSON.Point : null);
    return { type: 'Feature' as const, geometry: g, properties: p };
  });
  return JSON.stringify({ type: 'FeatureCollection', name: meta.titulo, reporte: { ...meta, obras: features.length, sinUbicacion: features.filter((x) => !x.geometry).length, campos: d.campos }, features });
}
