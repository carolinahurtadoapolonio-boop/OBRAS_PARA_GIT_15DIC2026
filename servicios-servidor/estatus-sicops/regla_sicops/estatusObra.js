/**
 * utils/estatusObra.js (2026-12-01) — única definición del ESTATUS de una obra con el modelo acordado en la
 * reunión técnica del 1-dic-2026:
 *
 *   En planeación · En proyecto · En obra · Terminada · Inaugurada / Entregada
 *
 * `obras.estatus` NO cambia: sigue siendo el estado físico que mantiene el disparador de avance
 * (SIN INICIAR / EN PROCESO / TERMINADA) más los cierres que captura el área (INAUGURADA, ENTREGADO, CANCELADA).
 * El estatus nuevo se CALCULA con lo que ya se captura; «sin iniciar» deja de ser estatus y pasa a ser una
 * característica de la obra (`sinInicioFisico`).
 *
 * Reglas (decisiones del usuario del 1-dic-2026):
 *  - Inaugurada / Entregada y Terminada: lo que diga `obras.estatus`.
 *  - En planeación: metas que todavía no son una obra definida (Camina Libre sin alcaldía ni contrato) y la
 *    modalidad de seguimiento PLANEACION. NO cuentan en el total de obras.
 *  - En proyecto: Utopías y Casas de las 3R's con etapa general de proyecto que no han iniciado obra.
 *  - En obra: todo lo demás, aunque esté en 0 % o no tenga contrato cargado («todo lo definido es obra»:
 *    escuelas de ILIFE, mercados, escuelas de DGPEST…).
 *  - Proyecto y obra pueden ir a la vez: la obra se cuenta una vez, en «En obra».
 *  - Con contrato de obra y de supervisión, y en 0 % o sin reporte de avance: es foco rojo (`sinAvanceConContrato`).
 *  - «Instruida por el Secretario» no se modela por ahora.
 */
const { condicionProyectoPorEtapa, condicionMetaSinDefinir } = require("./enProyecto");

const ESTATUS_OBRA = { PLANEACION: "planeacion", PROYECTO: "proyecto", OBRA: "obra", TERMINADA: "terminada", INAUGURADA: "inaugurada", CANCELADA: "cancelada" };
const ETIQUETA_ESTATUS_OBRA = {
  planeacion: "En planeación", proyecto: "En proyecto", obra: "En obra", terminada: "Terminada", inaugurada: "Inaugurada / Entregada", cancelada: "Cancelada",
};
/** Los que forman el total de obras (planeación y canceladas quedan fuera). */
const CUENTAN_EN_EL_TOTAL = new Set(["proyecto", "obra", "terminada", "inaugurada"]);

/** La obra tiene contrato de obra: el principal, uno adicional o el de alguno de sus frentes activos. */
const condicionTieneContrato = (a) => `(
  ${a}.contrato_obra_id IS NOT NULL
  OR EXISTS (SELECT 1 FROM obra_contrato_obra xco WHERE xco.obra_id = ${a}.id)
  OR EXISTS (SELECT 1 FROM obra_unidad xu WHERE xu.obra_id = ${a}.id AND xu.activo AND xu.contrato_obra_id IS NOT NULL)
)`;
/** La obra tiene contrato de supervisión externa: ligado a la obra o a alguno de sus frentes activos. */
const condicionTieneSupervision = (a) => `(
  EXISTS (SELECT 1 FROM obra_contrato_supervision xcs WHERE xcs.obra_id = ${a}.id)
  OR EXISTS (SELECT 1 FROM obra_unidad xu WHERE xu.obra_id = ${a}.id AND xu.activo AND xu.contrato_supervision_id IS NOT NULL)
)`;
const EST = (a) => `UPPER(BTRIM(COALESCE(${a}.estatus, '')))`;

/** Expresión SQL del estatus nuevo de la obra `alias` (texto: una de las claves de ESTATUS_OBRA). */
function sqlEstatusObra(alias) {
  const a = alias;
  return `(CASE
    WHEN ${EST(a)} LIKE 'CANCELAD%' THEN 'cancelada'
    WHEN ${EST(a)} LIKE 'INAUGURAD%' OR ${EST(a)} LIKE 'ENTREGAD%' THEN 'inaugurada'
    WHEN ${EST(a)} LIKE 'TERMINAD%' THEN 'terminada'
    WHEN COALESCE(${a}.modalidad_seguimiento, 'OPERATIVO') = 'PLANEACION' OR ${condicionMetaSinDefinir(a)} THEN 'planeacion'
    WHEN ${condicionProyectoPorEtapa(a)} THEN 'proyecto'
    ELSE 'obra'
  END)`;
}

/** La obra todavía no tiene avance físico: 0 % o ningún reporte (a nivel obra o de sus frentes). */
const sqlSinInicioFisico = (a) => `(${EST(a)} = 'SIN INICIAR' OR NOT EXISTS (
  SELECT 1 FROM avance_semanal_real xa
   WHERE xa.pct_avance > 0 AND (xa.obra_id = ${a}.id OR xa.unidad_id IN (SELECT xu.id FROM obra_unidad xu WHERE xu.obra_id = ${a}.id AND xu.activo))
))`;

/**
 * Seguimiento activo aunque el estatus físico diga otra cosa (decisiones del 1-dic-2026):
 *  - SIN INICIAR con contrato de obra y de supervisión: ya está en obra, sí se le piden sus actividades.
 *  - INAUGURADA / ENTREGADA con avance físico capturado menor a 100 %: la inauguración es un evento, el
 *    seguimiento sigue hasta la terminación física.
 * Quien decide si se exige (utils/obraSinExigencia.js, semáforo de Seguimiento) lee la columna `seguimiento_activo`.
 */
const sqlSeguimientoActivo = (a) => `(
  (${EST(a)} = 'SIN INICIAR' AND ${condicionTieneContrato(a)} AND ${condicionTieneSupervision(a)})
  OR ((${EST(a)} LIKE 'INAUGURAD%' OR ${EST(a)} LIKE 'ENTREGAD%')
      AND (SELECT xa.pct_avance FROM avance_semanal_real xa WHERE xa.obra_id = ${a}.id AND xa.unidad_id IS NULL ORDER BY xa.numero_semana DESC LIMIT 1) < 100)
)`;
/** Estatus con el que se decide si se exige: una obra con seguimiento activo se trata como EN PROCESO. */
const estatusParaExigir = (obra) => (obra && obra.seguimiento_activo === true ? "EN PROCESO" : obra ? obra.estatus : null);

/**
 * La misma regla en JS, para quien ya tiene los datos. `d`:
 *   estatus (crudo), modalidad, metaSinDefinir, proyectoPorEtapa, tieneContrato, tieneSupervision, sinInicioFisico.
 * Devuelve { estatus, etiqueta, cuentaEnTotal, sinInicioFisico, sinAvanceConContrato }.
 */
function clasificarEstatusObra(d) {
  const e = String(d.estatus || "").toUpperCase().trim();
  let estatus;
  if (/^CANCELAD/.test(e)) estatus = "cancelada";
  else if (/^INAUGURAD|^ENTREGAD/.test(e)) estatus = "inaugurada";
  else if (/^TERMINAD/.test(e)) estatus = "terminada";
  else if (d.modalidad === "PLANEACION" || d.metaSinDefinir) estatus = "planeacion";
  else if (d.proyectoPorEtapa) estatus = "proyecto";
  else estatus = "obra";
  const sinInicioFisico = estatus === "obra" && (d.sinInicioFisico ?? e === "SIN INICIAR");
  return {
    estatus, etiqueta: ETIQUETA_ESTATUS_OBRA[estatus], cuentaEnTotal: CUENTAN_EN_EL_TOTAL.has(estatus),
    sinInicioFisico,
    // Decisión 3 del 1-dic-2026: con contrato y supervisión, en 0 % o sin reporte = ya está en obra y es foco rojo.
    sinAvanceConContrato: sinInicioFisico && !!d.tieneContrato && !!d.tieneSupervision,
  };
}

module.exports = {
  ESTATUS_OBRA, ETIQUETA_ESTATUS_OBRA, CUENTAN_EN_EL_TOTAL,
  condicionTieneContrato, condicionTieneSupervision, sqlEstatusObra, sqlSinInicioFisico, sqlSeguimientoActivo, estatusParaExigir, clasificarEstatusObra,
};
