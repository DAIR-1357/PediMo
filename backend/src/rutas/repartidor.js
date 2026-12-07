// Rutas de la pantalla del repartidor: /api/repartidor/...

const express = require("express");
const { identificarRepartidor } = require("../middleware/identificarRepartidor");
const { aplicarCambio, ErrorCambioInvalido, ErrorPedidoNoEncontrado } = require("../sincronizacion");
const { calcularCierreDia } = require("../calculos/cierre");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { ErrorEntrada } = require("../entrada");
const { exigirPerfil, registrarPerfil } = require("./perfilRepartidor");

// Regla de negocio: máximo 2 pedidos simultáneos por repartidor.
const MAX_PEDIDOS_ACTIVOS = 2;
const ESTADOS_ACTIVOS = ["ASIGNADO", "RECOGIDO"];
const ESTADOS_SINCRONIZABLES = ["RECOGIDO", "ENTREGADO", "CANCELADO"];
const MAX_CAMBIOS_POR_LOTE = 100;

const INCLUIR_RESTAURANTE = { restaurante: { select: { id: true, nombre: true, direccion: true, contacto: true } } };


function fechaISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

/** Montos del pedido en centavos. Usa los montos guardados al registrar el pedido (foto del momento). */
function montosPedido(p) {
  const montoComidaCentavos = aCentavos(p.montoComida);
  const tarifaClienteCentavos = aCentavos(p.tarifaCliente);
  return {
    montoComidaCentavos,
    tarifaClienteCentavos,
    pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
    comisionEnvioCentavos: aCentavos(p.comisionEnvio),
    // Lo que el repartidor cobra al cliente: comida + tarifa del envío.
    // Con pago anticipado el restaurante ya cobró la comida: solo se cobra la tarifa.
    totalCobrarCentavos: (p.pagadoAnticipado ? 0 : montoComidaCentavos) + tarifaClienteCentavos,
  };
}

/**
 * Pedido asignado, para el repartidor dueño. Lista blanca de campos:
 * nunca incluye claveEntrega, intentosClave ni la comisión del restaurante.
 */
function presentarPedido(p) {
  return {
    id: p.id,
    estado: p.estado,
    dia: fechaISO(p.dia),
    repartidorId: p.repartidorId,
    restaurante: p.restaurante || undefined,
    clienteNombre: p.clienteNombre,
    clienteTelefono: p.clienteTelefono,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    motivoCancelacion: p.motivoCancelacion,
    claveBloqueada: p.claveBloqueada,
    pagadoAnticipado: p.pagadoAnticipado,
    actualizadoEn: p.actualizadoEn.toISOString(),
    ...montosPedido(p),
  };
}

/** Pedido disponible: sin datos personales del cliente hasta que se toma. */
function presentarDisponible(p) {
  return {
    id: p.id,
    estado: p.estado,
    dia: fechaISO(p.dia),
    restaurante: p.restaurante,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    pagadoAnticipado: p.pagadoAnticipado,
    ...montosPedido(p),
  };
}

/** Versión del servidor para un cambio rechazado. Si el pedido no es de este repartidor, solo id y estado. */
function versionServidor(pedido, repartidorId) {
  return pedido.repartidorId === repartidorId ? presentarPedido(pedido) : { id: pedido.id, estado: pedido.estado };
}

function formatoMonto(centavos) {
  return { centavos, pesos: centavos < 0 ? `-$${aPesos(-centavos)}` : `$${aPesos(centavos)}` };
}

function leerIdPedido(texto) {
  if (!/^[1-9]\d{0,9}$/.test(texto)) throw new ErrorEntrada("El id del pedido debe ser un entero positivo");
  return Number(texto);
}

function leerDia(texto) {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErrorEntrada("El parámetro dia debe tener formato AAAA-MM-DD");
  }
  const fecha = new Date(`${texto}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime()) || fechaISO(fecha) !== texto) throw new ErrorEntrada(`Fecha inválida: ${texto}`);
  return fecha;
}

function leerLote(cuerpo) {
  const cambios = cuerpo && cuerpo.cambios;
  if (!Array.isArray(cambios) || cambios.length === 0) throw new ErrorEntrada("Se espera { cambios: [...] } con al menos un cambio");
  if (cambios.length > MAX_CAMBIOS_POR_LOTE) throw new ErrorEntrada(`Máximo ${MAX_CAMBIOS_POR_LOTE} cambios por lote`);
  return cambios;
}

/** Valida un cambio del lote. Devuelve el mensaje de error o null. */
function errorDeCambio(c) {
  if (c === null || typeof c !== "object") return "Cambio inválido";
  if (typeof c.idCambio !== "string" || c.idCambio.trim() === "") return "Falta idCambio";
  if (!Number.isSafeInteger(c.pedidoId) || c.pedidoId <= 0) return "pedidoId debe ser un entero positivo";
  if (c.a === "ASIGNADO") return "Para tomar un pedido usa POST /api/repartidor/pedidos/:id/tomar";
  if (!ESTADOS_SINCRONIZABLES.includes(c.a)) return `Estado no permitido: ${c.a}`;
  if (c.motivo !== undefined && c.motivo !== null && typeof c.motivo !== "string") return "motivo debe ser texto";
  if (c.claveEntrega !== undefined && c.claveEntrega !== null && typeof c.claveEntrega !== "string") return "claveEntrega debe ser texto";
  if (typeof c.horaTelefono !== "string" || Number.isNaN(new Date(c.horaTelefono).getTime())) return "horaTelefono debe ser una fecha ISO";
  return null;
}

function crearRutasRepartidor(prisma, { ahora }) {
  const router = express.Router();
  router.use(identificarRepartidor(prisma, { ahora }));
  registrarPerfil(router, prisma);

  // Pedidos asignados y activos del repartidor.
  router.get("/pedidos", async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: { repartidorId: req.repartidor.id, estado: { in: ESTADOS_ACTIVOS } },
        include: INCLUIR_RESTAURANTE,
        orderBy: { id: "asc" },
      });
      res.json({ ok: true, pedidos: pedidos.map(presentarPedido), sincronizadoEn: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  // Pedidos que nadie ha tomado.
  router.get("/pedidos/disponibles", exigirPerfil, async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: { estado: "PENDIENTE", repartidorId: null },
        include: INCLUIR_RESTAURANTE,
        orderBy: { id: "asc" },
      });
      res.json({ ok: true, pedidos: pedidos.map(presentarDisponible) });
    } catch (error) {
      next(error);
    }
  });

  // Tomar un pedido. Bloquea la fila del repartidor para que el límite de 2 no se rebase con tomas simultáneas.
  router.post("/pedidos/:id/tomar", exigirPerfil, async (req, res, next) => {
    try {
      const pedidoId = leerIdPedido(req.params.id);
      const repartidorId = req.repartidor.id;

      const respuesta = await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;

        const activos = await tx.pedido.count({ where: { repartidorId, estado: { in: ESTADOS_ACTIVOS } } });
        if (activos >= MAX_PEDIDOS_ACTIVOS) {
          return { status: 409, cuerpo: { ok: false, error: `Ya tienes ${MAX_PEDIDOS_ACTIVOS} pedidos activos` } };
        }

        const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
        if (!anterior) return { status: 404, cuerpo: { ok: false, error: "Pedido no encontrado" } };

        const { count } = await tx.pedido.updateMany({
          where: { id: pedidoId, estado: "PENDIENTE", repartidorId: null },
          data: { estado: "ASIGNADO", repartidorId },
        });
        if (count === 0) return { status: 409, cuerpo: { ok: false, error: "El pedido ya no está disponible" } };

        const pedido = await tx.pedido.findUnique({ where: { id: pedidoId }, include: INCLUIR_RESTAURANTE });
        await tx.auditoria.create({
          data: {
            entidad: "Pedido",
            entidadId: String(pedidoId),
            accion: "CAMBIO_ESTADO PENDIENTE → ASIGNADO",
            valorAnterior: JSON.parse(JSON.stringify({ ...anterior, claveEntrega: undefined })),
            valorNuevo: JSON.parse(JSON.stringify({ ...pedido, restaurante: undefined, claveEntrega: undefined })),
            usuario: `repartidor:${repartidorId}`,
          },
        });
        return { status: 200, cuerpo: { ok: true, pedido: presentarPedido(pedido) } };
      });

      res.status(respuesta.status).json(respuesta.cuerpo);
    } catch (error) {
      next(error);
    }
  });

  // Lote de cambios de la cola sin conexión. Se aplican en orden, cada uno en su propia transacción.
  // Si falla la base a la mitad, responde 500: el cliente reenvía el lote completo (idCambio lo hace seguro).
  router.post("/sincronizar", async (req, res, next) => {
    try {
      const cambios = leerLote(req.body);
      const repartidorId = req.repartidor.id;
      const resultados = [];

      for (const c of cambios) {
        const idCambio = c && typeof c.idCambio === "string" ? c.idCambio : null;
        const error = errorDeCambio(c);
        if (error) {
          resultados.push({ idCambio, resultado: "ERROR", error });
          continue;
        }
        try {
          const r = await prisma.$transaction((tx) =>
            aplicarCambio(tx, {
              idCambio: c.idCambio,
              pedidoId: c.pedidoId,
              repartidorId,
              estadoNuevo: c.a,
              motivoCancelacion: c.motivo,
              claveEntrega: c.claveEntrega, // se compara en el servidor; nunca se devuelve
              creadoEnCliente: c.horaTelefono,
            })
          );
          resultados.push({
            idCambio,
            resultado: r.resultado,
            repetido: r.repetido,
            ...(r.razon ? { razon: r.razon } : {}),
            pedido: r.resultado === "APLICADO" ? presentarPedido(r.pedido) : versionServidor(r.pedido, repartidorId),
          });
        } catch (e) {
          if (e instanceof ErrorCambioInvalido) resultados.push({ idCambio, resultado: "ERROR", error: e.message });
          else if (e instanceof ErrorPedidoNoEncontrado) resultados.push({ idCambio, resultado: "ERROR", error: "Pedido no encontrado" });
          else throw e;
        }
      }

      res.json({ ok: true, resultados });
    } catch (error) {
      next(error);
    }
  });

  // Cierre del día: solo pedidos ENTREGADOS del repartidor en ese día.
  router.get("/cierre", async (req, res, next) => {
    try {
      const dia = leerDia(req.query.dia);
      const pedidos = await prisma.pedido.findMany({
        where: { repartidorId: req.repartidor.id, estado: "ENTREGADO", dia },
        orderBy: { id: "asc" },
      });
      const cierre = calcularCierreDia(
        pedidos.map((p) => {
          const m = montosPedido(p);
          return {
            id: p.id,
            tarifaClienteCentavos: m.tarifaClienteCentavos,
            comisionEnvioCentavos: m.comisionEnvioCentavos,
            pagoRepartidorCentavos: m.pagoRepartidorCentavos,
            totalCobradoCentavos: m.totalCobrarCentavos,
          };
        })
      );
      res.json({
        ok: true,
        dia: fechaISO(dia),
        pedidosEntregados: pedidos.length,
        efectivoAEntregar: formatoMonto(cierre.efectivoAEntregarCentavos),
        ganancias: formatoMonto(cierre.gananciasCentavos),
        totalCobrado: formatoMonto(cierre.totalCobradoCentavos),
      });
    } catch (error) {
      next(error);
    }
  });

  // Errores de entrada: 400/404 con mensaje en español. El resto lo maneja la app (500 sin detalles).
  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasRepartidor, MAX_PEDIDOS_ACTIVOS };
