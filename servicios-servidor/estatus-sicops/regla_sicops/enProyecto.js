/**
 * utils/enProyecto.js (2026-11-13) — única definición de "esta obra sigue
 * en proyecto" (plan "Los 3 momentos de una obra", Fase 4). Definida por el
 * usuario el 13 nov 2026; no marca nada en la base, se calcula con datos
 * que ya se capturan:
 *
 *  - Utopías y Casas de las 3R's: etapa general de categoría 'proyecto'
 *    (`obra_etapa_general_actual`) Y estatus SIN INICIAR. Una Utopía que ya
 *    arrancó obra mientras su proyecto sigue (hoy: Puente de Piedra,
 *    Cherokees, Parque Jalalpa, Centro SCOP, El Triángulo, Parque Japón)
 *    cuenta como obra: su estatus ya no es SIN INICIAR.
 *  - Camina Libre, Camina Segura: caminos que solo son la meta y todavía no
 *    tienen lugar fijo = sin alcaldía y sin contrato (hoy: Camino 26 al 67).
 *
 * Una obra en proyecto SIGUE contando en el total; solo cambia de apartado
 * (deja de sumar en "sin iniciar" y suma en "proyecto").
 */
/** Utopías y Casas de las 3R's con etapa general de proyecto que no han iniciado obra. */
function condicionProyectoPorEtapa(alias) {
  const a = alias;
  return `(
      UPPER(BTRIM(COALESCE(${a}.estatus, ''))) = 'SIN INICIAR'
      AND EXISTS (SELECT 1 FROM catalogo_programas px WHERE px.id = ${a}.programa_id
                    AND (px.nombre ILIKE '%UTOPIA%' OR px.nombre ILIKE '%CASA DE LAS 3R%'))
      AND EXISTS (SELECT 1 FROM obra_etapa_general_actual ax
                    JOIN catalogo_etapa_general ex ON ex.id = ax.etapa_id
                   WHERE ax.obra_id = ${a}.id AND ex.categoria = 'proyecto')
    )`;
}
/** Caminos que solo son la meta: sin alcaldía y sin contrato. Con el modelo del 1-dic-2026 (utils/estatusObra.js)
 *  son «En planeación» y no cuentan en el total de obras. */
function condicionMetaSinDefinir(alias) {
  const a = alias;
  return `(
      NULLIF(BTRIM(COALESCE(${a}.alcaldia, '')), '') IS NULL
      AND ${a}.contrato_obra_id IS NULL
      AND EXISTS (SELECT 1 FROM catalogo_programas px WHERE px.id = ${a}.programa_id AND px.nombre ILIKE '%CAMINA LIBRE%')
    )`;
}
/** «No se le exige todavía a la dirección de obra»: en proyecto o meta sin definir. Misma regla de siempre. */
function condicionEnProyecto(alias) {
  return `(${condicionProyectoPorEtapa(alias)} OR ${condicionMetaSinDefinir(alias)})`;
}

/** (2026-11-24, pedido del usuario) Mientras la obra sigue en proyecto, las direcciones de obra no tienen qué
 *  reportar: sus actividades «no aplican todavía» (ni pendientes ni en el %) hasta que la obra se active. Se
 *  conservan sus asignaciones del Directorio y su acceso. Proyecto, Concursos y Contratos, Director General,
 *  Concertación, Comunicación y Geoestadística siguen igual. Incluye los trámites (estudio ambiental, impacto
 *  urbano, obras inducidas): «quitarlos por completo, hasta que se active». Roles del catálogo de requerimientos. */
const ROLES_DIRECCION_OBRA = new Set([
  "DIRECTOR_OBRA", "DIRECTOR_OBRAS_PUBLICAS", "DIRECTOR_OBRAS_INDUCIDAS", "SUBDIRECTOR_OBRA", "SUBDIRECTOR_OBRAS_PUBLICAS",
  "JEFE_UNIDAD_OBRA", "RESIDENTE_OBRA", "SUPERVISION_EXTERNA",
]);
/** La actividad es solo de la dirección de obra (todos sus responsables son puestos de obra). REQ-03 la comparten
 *  Proyecto y el Director de Obra: sigue aplicando, porque Proyecto sí la reporta durante el proyecto. */
// 2026-11-30: la entrega de proyecto (REQ-02) nunca se apaga en proyecto, aunque en una DG la lleve un puesto de obra (DGPEST).
const esActividadDeDireccionDeObra = (req) =>
  req?.id !== "REQ-02" && Array.isArray(req?.responsables) && req.responsables.length > 0 && req.responsables.every((r) => ROLES_DIRECCION_OBRA.has(r));
const MOTIVO_EN_PROYECTO = "Obra en proyecto: la dirección de obra reporta cuando la obra se active.";

module.exports = { condicionEnProyecto, condicionProyectoPorEtapa, condicionMetaSinDefinir, ROLES_DIRECCION_OBRA, esActividadDeDireccionDeObra, MOTIVO_EN_PROYECTO };
