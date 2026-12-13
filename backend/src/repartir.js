// Modo automático: asigna los pedidos en espera a quienes lo encendieron, están disponibles y no llevan ninguno.
// El repartidor tiene MINUTOS_CONFIRMAR para decir que va. Si no, el pedido regresa a la lista, se apaga su modo y los plazos
// del cliente siguen corriendo como si nadie lo hubiera tomado. Nunca se le da uno que ya soltó o dejó pasar.

const { avisarCuenta: avisarCuentaReal } = require("./avisos/avisarCuenta");
const { DISPONIBLES, pedidoRepartidor } = require("./avisos/destinos");
const { avisarPedidoNuevo } = require("./avisos/pedidoNuevo");
const { ESTADOS_ACTIVOS } = require("./limites");
const { MENSAJES_APAGADOS } = require("./mensajes/configuracion");
const { POR_TOMAR, tomarPedido } = require("./tomarPedido");

const MINUTOS_CONFIRMAR = 3;

/** @param pedido con el que se compara lo que soltó cada quien. @returns ids, primero quien lleva más tiempo sin recibir uno */
async function buscarEnAutomatico(prisma, pedidoId, ahora) {
  const candidatos = await prisma.repartidor.findMany({
    where: {
      estado: "ACTIVO", aceptaAutomatico: true, perfilPendiente: false, disponibleHasta: { gt: ahora },
      pedidos: { none: { estado: { in: ESTADOS_ACTIVOS } } },
      cambios: { none: { pedidoId, estadoNuevo: "PENDIENTE", resultado: "APLICADO" } },
    },
    select: { id: true },
    orderBy: [{ ultimaAsignacionEn: { sort: "asc", nulls: "first" } }, { id: "asc" }],
  });
  return candidatos.map((r) => r.id);
}

function crearReparto(prisma, { tiempoReal = null, enviarAviso = null, avisarCuenta = avisarCuentaReal, registrarError = console.error } = {}) {
  const registrar = (accion, error) => registrarError(`${accion}: ${error.name}${error.code ? ` ${error.code}` : ""}`);

  /** Nunca lanza: quien la llama ya respondió. Los prioritarios van primero; entre iguales, el más antiguo. */
  async function asignar(ahora) {
    try {
      if ((await prisma.repartidor.count({ where: { aceptaAutomatico: true, disponibleHasta: { gt: ahora } } })) === 0) return;
      const pedidos = await prisma.pedido.findMany({ where: POR_TOMAR, select: { id: true, cargoPrioridad: true }, orderBy: { id: "asc" } });
      const enOrden = [...pedidos.filter((p) => p.cargoPrioridad > 0), ...pedidos.filter((p) => !(p.cargoPrioridad > 0))];
      const confirmarAntesDe = new Date(ahora.getTime() + MINUTOS_CONFIRMAR * 60_000);
      for (const { id: pedidoId } of enOrden) {
        for (const repartidorId of await buscarEnAutomatico(prisma, pedidoId, ahora)) {
          const { pedido } = await prisma.$transaction((tx) => tomarPedido(tx, { pedidoId, repartidorId, ahora, mensajes: MENSAJES_APAGADOS, confirmarAntesDe }));
          if (!pedido) continue; // no le alcanza el capital, llegó a su límite de deuda, o alguien lo tomó a la vez
          tiempoReal?.avisarPedido(pedido, { disponibles: true });
          avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: `Te asignamos el pedido ${pedidoId}`, texto: `Ábrelo y toca "Voy por él" antes de ${MINUTOS_CONFIRMAR} minutos`, ...pedidoRepartidor(pedidoId) }, { ahora });
          break;
        }
      }
    } catch (error) {
      registrar("Asignar en automático", error);
    }
  }

  return {
    asignar,

    /** Un pedido entró a la lista: primero el automático y, si nadie quedó con él, se avisa a los demás. Tampoco lanza. @param datos como avisarPedidoNuevo */
    async ofrecer(datos) {
      await asignar(datos.ahora);
      if (!enviarAviso) return;
      try {
        if (await prisma.pedido.findFirst({ where: { id: datos.pedido.id, estado: "PENDIENTE" }, select: { id: true } })) await avisarPedidoNuevo(prisma, enviarAviso, datos);
      } catch (error) {
        registrar("Avisar a los repartidores", error);
      }
    },

    /** Regresa a la lista los que nadie confirmó a tiempo. No mueve soltadoEn: los plazos del cliente no empiezan otra vez. @returns los pedidos */
    async soltarSinConfirmar(ahora) {
      const vencidos = await prisma.pedido.findMany({ where: { estado: "ASIGNADO", confirmarAntesDe: { lte: ahora } }, select: { id: true, repartidorId: true }, orderBy: { id: "asc" } });
      const soltados = [];
      for (const { id, repartidorId } of vencidos) {
        const pedido = await prisma.$transaction(async (tx) => {
          const { count } = await tx.pedido.updateMany({
            where: { id, repartidorId, estado: "ASIGNADO", confirmarAntesDe: { lte: ahora } },
            data: { estado: "PENDIENTE", repartidorId: null, confirmarAntesDe: null, codigoRecogida: null },
          });
          if (count === 0) return null; // confirmó o se canceló mientras tanto
          await tx.repartidor.update({ where: { id: repartidorId }, data: { aceptaAutomatico: false } });
          // Como si lo hubiera soltado: no se le vuelve a asignar este pedido.
          await tx.cambioSincronizado.create({
            data: { idCambio: `sin-confirmar-${id}-${repartidorId}-${ahora.getTime()}`, pedidoId: id, repartidorId, estadoAnterior: "ASIGNADO", estadoNuevo: "PENDIENTE", resultado: "APLICADO", creadoEnCliente: ahora },
          });
          await tx.auditoria.create({ data: { entidad: "Pedido", entidadId: String(id), accion: "SIN CONFIRMAR", valorNuevo: { repartidorId, automaticoApagado: true }, usuario: "sistema" } });
          return tx.pedido.findUnique({ where: { id }, include: { restaurante: { select: { id: true, nombre: true } } } });
        });
        if (!pedido) continue;
        soltados.push(pedido);
        tiempoReal?.avisarPedido({ ...pedido, repartidorId }, { disponibles: true }); // a él se le quita de su lista
        avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: "Apagamos tu modo automático", texto: `No confirmaste el pedido ${id} a tiempo. Enciéndelo otra vez cuando puedas`, ...DISPONIBLES }, { ahora });
      }
      return soltados;
    },
  };
}

module.exports = { crearReparto, MINUTOS_CONFIRMAR };
