// Eje y programa de cada obra según la tabla del área (26 nov 2026): server/eje_programas.csv
// (copia de EJE_PROGRAMAS_CORRECCION.csv; manual «MANUAL DE LECTURA DE TABLA DE EJES Y PROGRAMAS.pdf»).
//
// Columnas: EJE CORRECTO, PROGRAMA CORRECTO, PROGRAMA SIG, CONDICION ESPECIFICA SIG, PROGRAMA SICOPS,
// PROGRAMA SICOPS_REPETIDO, PROGRAMA SICOPS_REPETIDO_OTHER.
//   · Obra con programa de SIG: primero la fila con su programa y su nombre en CONDICION ESPECIFICA SIG; si no, la fila
//     de su programa sin condición.
//   · Si no (o sin programa de SIG): la fila cuyo PROGRAMA SICOPS (o repetidos) es el nombre del programa de SICOPS.
//   · Sin fila: fuera de los ejes («Otras acciones», no cuenta).
// La tabla manda: ya no se usa clave_eje de las bases. Las bases no se tocan (solo lectura).
//
// Ajustes acordados con el usuario (26 nov 2026), aplicados al leer la tabla:
//   1. SICOPS renombró el programa 17 a «CONSTRUCCION DE 100 UTOPIAS»: es la fila de UTOPIAS.
//   2. «REHABILITACION DE BASE Y/O CARPETA DEL CARRIL CONFINADO DEL METROBUS» venía en una fila del eje 2 y en otra del
//      eje 7: va al eje 7 (la fila que se llama igual).
//   3. Las dos filas de Iluminación del Centro Histórico venían cruzadas: cada programa conserva su nombre. Además el
//      programa de SIG «ILUMINACION DE CALLES DEL CENTRO HISTORICO» es el de calles.
//   4. «HOSPITAL DE POLICIAS (DEMOLICIONES Y REHUBICACION DE OFICINAS)» en la base se llama «HOSPITAL DE POLICIAS
//      (REUBICACION DE OFICINAS)» (obra en SIG y programa 34 de SICOPS).
//   5. Una condición también reconoce el nombre de la obra con un paréntesis al final: «PUEBLO DE SANTA URSULA» =
//      «PUEBLO DE SANTA URSULA (LAS FLORES)».
//   6. «MODULOS DE VIGILANCIA» se separa en dos programas del eje 4 por programa_id de SICOPS (observación del área,
//      26 nov 2026): «Mantenimiento a módulos de policías» = 96 y 27; «Construcción de estaciones de policías» = 56.
//      El programa_id manda sobre el programa de SIG.
//   7. Programas que el usuario indicó con su eje aunque no vengan en la tabla (26 nov 2026): Albergues de SICOPS
//      (programa 99 «ALBERGUES») al eje 1 con los de SIG; «Casas de gobierno» (programa 100) al eje 4; «Agencia del
//      Empleo» (obra de SIG «OBRAS ADICIONALES» con el programa 34 de SICOPS, por su nombre) al eje 3.
//   8. «COORDINACION TERRITORIAL SAN JUAN IXTAYOPAN» (solo en SICOPS, programa 101 «OBRAS ADICIONALES»): programa
//      «Rehabilitación de Coordinación Territorial San Juan Ixtayopan», eje 4 (observación del área, 27 nov 2026).
//   9. Programa 102 de SICOPS («REHUBICACION PILARES»): «Reubicación de PILARES», eje 4 (observación del área, 30 nov 2026).
//   10. «Levantamiento y Monitoreo Topográfico — Puentes Atirantados (…)» (DGOT): fuera de los ejes, en «Otras obras»
//      (pedido del usuario, 1 dic 2026).
//   11. «ALDEA JUVENIL» y «CENTRAL DE ABASTOS (DEMOLICION)» salen de «Obras adicionales» del eje 3: cada una es su propio
//      programa, «Aldea Juvenil» y «Demoliciones Central de Abastos», en el mismo eje (pedido del usuario, 1 dic 2026).

export const normTabla = (s: string) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

export interface Regla { fila: number; eje: number; ejeNombre: string; programa: string; sig: string[]; cond: string[]; sic: string[]; /** programa_id de SICOPS que van a esta fila sí o sí. */ sicIds?: number[]; /** Id fijo del programa en el visor (conserva su icono y su lugar en el eje). */ id?: string }

function leerCsv(t: string): string[][] {
  const filas: string[][] = [];
  let f: string[] = [], c = '', q = false;
  t = t.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) { if (ch === '"') { if (t[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { f.push(c); c = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && t[i + 1] === '\n') i++; f.push(c); filas.push(f); f = []; c = ''; }
    else c += ch;
  }
  if (c || f.length) { f.push(c); filas.push(f); }
  return filas.filter((r) => r.some((x) => x.trim()));
}

export function leerTabla(texto: string): Regla[] {
  const [, ...filas] = leerCsv(texto);
  const reglas: Regla[] = filas.map((r, i) => ({
    fila: i + 2, eje: parseInt(r[0], 10), ejeNombre: (r[0] ?? '').trim(), programa: (r[1] ?? '').trim(),
    sig: [normTabla(r[2] ?? '')].filter(Boolean), cond: [normTabla(r[3] ?? '')].filter(Boolean),
    sic: [r[4], r[5], r[6]].map((x) => normTabla(x ?? '')).filter(Boolean)
  })).filter((r) => r.eje >= 1 && r.programa);
  // 1. UTOPÍAS
  for (const r of reglas) if (r.sic.includes('CONSTRUCCION DE UTOPIAS')) r.sic.push('CONSTRUCCION DE 100 UTOPIAS');
  // 2. Carril confinado del Metrobús: solo en el eje 7.
  const carril = normTabla('REHABILITACION DE BASE Y/O CARPETA DEL CARRIL CONFINADO DEL METROBUS');
  if (reglas.some((r) => r.eje === 7 && r.sic.includes(carril))) for (const r of reglas) if (r.eje !== 7) r.sic = r.sic.filter((s) => s !== carril);
  // 3. Iluminación del Centro Histórico: el nombre sigue a su programa.
  const edificios = reglas.find((r) => r.sig.includes(normTabla('ILUMINACION ARTISTICA DE EDIFICIOS DEL CENTRO HISTORICO')));
  const calles = reglas.find((r) => r.sig.includes(normTabla('ILUMINACION ARTISTICA DE LAS CALLES DEL CENTRO HISTORICO')));
  if (edificios && calles && /CALLES/.test(normTabla(edificios.programa)) && /EDIFICIOS/.test(normTabla(calles.programa))) {
    [edificios.programa, calles.programa] = [calles.programa, edificios.programa];
  }
  if (calles) calles.sig.push(normTabla('ILUMINACION DE CALLES DEL CENTRO HISTORICO'));
  // 4. Hospital de policías.
  const hospital = reglas.find((r) => r.cond.some((c) => c.startsWith('HOSPITAL DE POLICIAS')));
  // Solo por el nombre de la obra: el programa 34 de SICOPS también lo traen Agencia del Empleo y Taller Tatuado.
  if (hospital) hospital.cond.push(normTabla('HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)'));
  // 6. Módulos de vigilancia → Mantenimiento a módulos (96, 27) y Construcción de estaciones (56).
  const estaciones = normTabla('ESTACIONES DE POLICIAS');
  const modulos = reglas.find((r) => r.sic.includes(estaciones));
  if (modulos) {
    modulos.programa = 'MANTENIMIENTO A MODULOS DE POLICIAS';
    modulos.sic = modulos.sic.filter((x) => x !== estaciones);
    modulos.sicIds = [96, 27];
    reglas.push({ fila: modulos.fila, eje: modulos.eje, ejeNombre: modulos.ejeNombre, programa: 'CONSTRUCCION DE ESTACIONES DE POLICIAS', sig: [], cond: [], sic: [estaciones], sicIds: [56] });
  }
  // 7. Albergues, Casas de gobierno y Agencia del Empleo.
  const ejeNombre = (n: number) => reglas.find((r) => r.eje === n)?.ejeNombre ?? String(n);
  const albergues = reglas.find((r) => r.sig.includes(normTabla('REHABILITACION DE INFRAESTRUCTURA PUBLICA (ALBERGUES)')));
  if (albergues) albergues.sic.push(normTabla('ALBERGUES'));
  if (!reglas.some((r) => r.sic.includes(normTabla('CASAS DE GOBIERNO'))))
    reglas.push({ fila: 0, eje: 4, ejeNombre: ejeNombre(4), programa: 'CASAS DE GOBIERNO', sig: [], cond: [], sic: [normTabla('CASAS DE GOBIERNO')], sicIds: [100] });
  if (!reglas.some((r) => r.cond.includes(normTabla('AGENCIA DEL EMPLEO'))))
    reglas.push({ fila: 0, eje: 3, ejeNombre: ejeNombre(3), programa: 'AGENCIA DEL EMPLEO', sig: [normTabla('OBRAS ADICIONALES')], cond: [normTabla('AGENCIA DEL EMPLEO')], sic: [normTabla('HOSPITAL DE POLICIAS (REUBICACION DE OFICINAS)')] });
  // 8. Coordinación Territorial San Juan Ixtayopan → eje 4, por el nombre de la obra.
  if (!reglas.some((r) => r.cond.includes(normTabla('COORDINACION TERRITORIAL SAN JUAN IXTAYOPAN'))))
    reglas.push({ fila: 0, eje: 4, ejeNombre: ejeNombre(4), programa: 'REHABILITACION DE COORDINACION TERRITORIAL SAN JUAN IXTAYOPAN', sig: [normTabla('OBRAS ADICIONALES')], cond: [normTabla('COORDINACION TERRITORIAL SAN JUAN IXTAYOPAN')], sic: [normTabla('OBRAS ADICIONALES')] });
  // 9. Reubicación de PILARES (programa 102 de SICOPS) → eje 4.
  if (!reglas.some((r) => r.sicIds?.includes(102)))
    reglas.push({ fila: 0, eje: 4, ejeNombre: ejeNombre(4), programa: 'REUBICACION DE PILARES', sig: [], cond: [], sic: [normTabla('REHUBICACION PILARES')], sicIds: [102] });
  // 11. Aldea Juvenil y Central de Abastos (demolición): programa propio, en su eje.
  for (const [obra, programa, id] of [['ALDEA JUVENIL', 'ALDEA JUVENIL', 'aldea-juvenil'], ['CENTRAL DE ABASTOS (DEMOLICION)', 'DEMOLICIONES CENTRAL DE ABASTOS', 'central-abastos-demolicion']]) {
    const r = reglas.find((x) => x.eje === 3 && x.cond.includes(normTabla(obra)));
    if (r) { r.programa = programa; r.id = id; }
  }
  return reglas;
}

/** ¿El nombre de la obra es el de la condición? Igual, o igual con un paréntesis al final («… (LAS FLORES)»). */
const esLaObra = (cond: string[], nombre: string) => {
  const n = normTabla(nombre), sinParentesis = normTabla(nombre.replace(/\s*\([^)]*\)\s*$/, ''));
  return cond.some((c) => c === n || c === sinParentesis);
};

/** Obras que van fuera de los ejes aunque su programa tenga fila (por nombre). */
const FUERA_DE_EJES = [normTabla('LEVANTAMIENTO Y MONITOREO TOPOGRAFICO PUENTES ATIRANTADOS')];
const fueraDeEjes = (nombre: string) => { const n = normTabla(nombre); return FUERA_DE_EJES.some((f) => n === f || n.startsWith(`${f} `)); };

/** La fila de la tabla que le toca a una obra, o null (fuera de los ejes). */
export function reglaDe(reglas: Regla[], o: { programaSig: string | null; programaSicops: string | null; programaSicopsId?: number | null; nombre: string }): Regla | null {
  if (fueraDeEjes(o.nombre)) return null;
  const sig = normTabla(o.programaSig ?? ''), sic = normTabla(o.programaSicops ?? '');
  if (o.programaSicopsId != null) { const r = reglas.find((x) => x.sicIds?.includes(Number(o.programaSicopsId))); if (r) return r; }
  if (sig) {
    const r = reglas.find((x) => x.sig.includes(sig) && x.cond.length && esLaObra(x.cond, o.nombre)) ?? reglas.find((x) => x.sig.includes(sig) && !x.cond.length);
    if (r) return r;
  }
  if (sic) {
    // Una fila con CONDICION ESPECIFICA solo aplica a la obra que nombra.
    return reglas.find((x) => x.sic.includes(sic) && x.cond.length && esLaObra(x.cond, o.nombre))
      ?? reglas.find((x) => x.sic.includes(sic) && !x.cond.length)
      ?? null;
  }
  return null;
}

// Nombre para mostrar: la tabla viene en mayúsculas y casi sin acentos.
const ACENTOS: Record<string, string> = {
  CONSTRUCCION: 'construcción', REHABILITACION: 'rehabilitación', MODERNIZACION: 'modernización', CAPTACION: 'captación',
  INTERVENCION: 'intervención', ILUMINACION: 'iluminación', ATENCION: 'atención', ESTACION: 'estación', ECONOMIA: 'economía',
  PUBLICOS: 'públicos', PUBLICO: 'público', MODULOS: 'módulos', POLICIAS: 'policías', ESTACIONES: 'estaciones', CLINICA: 'clínica', CLINICAS: 'clínicas', HISTORICO: 'histórico',
  ARTISTICA: 'artística', LINEA: 'línea', LINEAS: 'líneas', TROLEBUS: 'Trolebús', METROBUS: 'Metrobús', CABLEBUS: 'Cablebús',
  ALEGRIA: 'Alegría', URSULA: 'Úrsula', MEXICO: 'México', FUTBOL: 'fútbol', TRANSITO: 'tránsito', SEERVICIOS: 'servicios',
  ANAHUAC: 'Anáhuac', UTOPIAS: 'UTOPÍAS', CETRAM: 'CETRAM', '3RS': '3Rs', JARDIN: 'jardín', REPAVIMENTACION: 'repavimentación',
  HUIPULCOESTADIO: 'Huipulco-Estadio', COORDINACION: 'coordinación', REUBICACION: 'reubicación', PILARES: 'PILARES'
};
const PROPIOS = new Set(['CIUDAD', 'MEXICO', 'CENTRO', 'HISTORICO', 'URSULA', 'SANTA', 'SAN', 'LORENZO', 'HUIPULCO', 'ESTADIO', 'TLALLIPAN', 'YOLOTL', 'ANAHUAC', 'AJOLOTE', 'CONDESA', 'PARQUES', 'ALEGRIA', 'ARTES', 'UNIVERSIDAD', 'METROBUS', 'TROLEBUS', 'CABLEBUS', 'TREN', 'LIGERO', 'CASA', 'UTOPIAS', 'SKATE', 'PARK', 'COORDINACION', 'TERRITORIAL', 'JUAN', 'IXTAYOPAN', 'JUVENIL', 'CENTRAL', 'ABASTOS']);
export function nombreBonito(t: string): string {
  const palabras = t.trim().replace(/\s+/g, ' ').split(' ');
  const sal = palabras.map((p, i) => {
    const limpio = p.replace(/[^A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9]/g, '').toUpperCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
    const conAcento = ACENTOS[limpio];
    let w = conAcento?.includes('-') ? conAcento : conAcento ? p.replace(/[A-Za-zÁÉÍÓÚÑÜáéíóúñü0-9]+/, conAcento) : p.toLowerCase();
    if (PROPIOS.has(limpio) && !/[A-Z]{2}/.test(w)) w = w.replace(/^([^A-Za-zÁÉÍÓÚÑÜáéíóúñü]*)([a-záéíóúñü])/, (_, a, b) => a + b.toUpperCase());
    if (i === 0) w = w.replace(/^([^A-Za-zÁÉÍÓÚÑÜáéíóúñü]*)([a-záéíóúñü])/, (_, a, b) => a + b.toUpperCase());
    return w;
  });
  return sal.join(' ').replace(/(\d),(?=\d)/g, '$1, ');
}
