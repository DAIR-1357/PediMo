// Piezas compartidas por las rutas del administrador y el menú del negocio.

const { bloquearRecurso } = require("../../bloqueos");
const { ErrorEntrada, leerTexto } = require("../../entrada");
const { porcentajeABasePuntos, aPesos } = require("../../calculos/dinero");

const USUARIO = "administrador"; // hay un solo administrador
const ESTADOS_ALTA = ["ACTIVO", "SUSPENDIDO", "BAJA"];
const MONTO_MAXIMO_CENTAVOS = 9_999_999_999; // Decimal(10,2)
const MAX_TOPE_CENTAVOS = 1_000_000; // $10,000. Límites de deuda y de efectivo

function leerCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor <= 0 || valor > MONTO_MAXIMO_CENTAVOS) {
    throw new ErrorEntrada(`${nombre} debe ser un entero de centavos mayor que 0`);
  }
  return valor;
}

/** Devuelve el porcentaje como texto para un campo Decimal(5,2). */
function leerPorcentaje(valor, nombre) {
  let puntosBase;
  try {
    puntosBase = porcentajeABasePuntos(valor);
  } catch {
    throw new ErrorEntrada(`${nombre} debe ser un número con máximo 2 decimales`);
  }
  if (puntosBase < 0 || puntosBase > 10000) throw new ErrorEntrada(`${nombre} debe estar entre 0 y 100`);
  return aPesos(puntosBase); // mismo formato con 2 decimales
}

/** Aplica cada lector solo a los campos presentes en el cuerpo. */
function leerCambios(cuerpo, lectores) {
  const presentes = Object.keys(lectores).filter((campo) => cuerpo?.[campo] !== undefined);
  if (presentes.length === 0) throw new ErrorEntrada("No hay datos que cambiar");
  return Object.assign({}, ...presentes.map((campo) => lectores[campo](cuerpo[campo])));
}

function leerCambioEstado(cuerpo) {
  const estado = cuerpo?.estado;
  if (!ESTADOS_ALTA.includes(estado)) throw new ErrorEntrada(`estado debe ser ${ESTADOS_ALTA.join(", ")}`);
  const motivo = estado === "ACTIVO" && cuerpo.motivo === undefined ? null : leerTexto(cuerpo.motivo, "el motivo", 300);
  return { estado, motivo };
}

/** Quien llama pasa valores ya presentados: sin claveEntrega ni INE. */
function auditar(tx, { entidad, entidadId, accion, valorAnterior, valorNuevo, usuario = USUARIO }) {
  return tx.auditoria.create({
    data: { entidad, entidadId: String(entidadId), accion, valorAnterior, valorNuevo, usuario },
  });
}

/** Para consultar junto con el dueño su teléfono verificado, con qué entra y si tiene un enlace sin usar, y nada más de su credencial. */
const INCLUIR_ACCESO = { credencial: { select: { telefonoAcceso: true, correo: true, googleSub: true, activacionVence: true } } };
const leerAcceso = ({ credencial }) => ({
  telefonoAcceso: credencial?.telefonoAcceso ?? null,
  correoAcceso: credencial?.correo ?? null,
  conGoogle: Boolean(credencial?.googleSub),
  enlaceVence: credencial?.activacionVence?.toISOString() ?? null, // null: no hay enlace pendiente
});

/** Lanza 409 si se eliminó a petición de su dueño (src/cierreCuentas.js): no se reactiva, edita ni se le da acceso. */
function exigirNoEliminada({ eliminadaEn }) {
  if (eliminadaEn) throw new ErrorEntrada("Esta cuenta se eliminó a petición de su dueño y no se puede recuperar", 409);
}

/** Bloquea la fila y la devuelve. Lanza 404 si no existe. */
async function bloquearRestaurante(tx, id) {
  await tx.$queryRaw`SELECT id FROM restaurantes WHERE id = ${id} FOR UPDATE`;
  const restaurante = await tx.restaurante.findUnique({ where: { id } });
  if (!restaurante) throw new ErrorEntrada("Negocio no encontrado", 404);
  return restaurante;
}

async function bloquearRepartidor(tx, id) {
  // Misma fila que bloquea "tomar pedido".
  await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${id} FOR UPDATE`;
  const repartidor = await tx.repartidor.findUnique({ where: { id } });
  if (!repartidor) throw new ErrorEntrada("Repartidor no encontrado", 404);
  return repartidor;
}

module.exports = {
  MAX_TOPE_CENTAVOS,
  leerCentavos,
  leerPorcentaje,
  leerCambios,
  leerCambioEstado,
  auditar,
  INCLUIR_ACCESO,
  leerAcceso,
  exigirNoEliminada,
  bloquearRecurso,
  bloquearRestaurante,
  bloquearRepartidor,
};
