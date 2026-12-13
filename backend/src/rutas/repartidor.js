// Rutas de la pantalla del repartidor: /api/repartidor/...

const express = require("express");
const { ESTADOS_ACTIVOS, MAX_PEDIDOS_ACTIVOS } = require("../limites");
const { registrarAvisos } = require("./avisosRepartidor");
const { exigirApp } = require("../middleware/exigirApp");
const { identificarRepartidor } = require("../middleware/identificarRepartidor");
const { aplicarCambio, CAUSA_IMPAGO, ErrorCambioInvalido, ErrorPedidoNoEncontrado, RAZON_CLAVE_INCORRECTA } = require("../sincronizacion");
const { calcularCierreDia } = require("../calculos/cierre");
const { validarPunto } = require("../calculos/distancia");
const { estadoLlegada } = require("../calculos/llegada");
const { avisarCliente } = require("../avisos/avisarCliente");
const { pedidoNegocio } = require("../avisos/destinos");
const { avisarPedidoNuevo } = require("../avisos/pedidoNuevo");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { montosPedido } = require("../calculos/montosPedido");
const { contarSinLeer } = require("../chat");
const { sinSecretos } = require("../claveEntrega");
const { capitalRequerido, leerCapital } = require("../capitalRepartidor");
const { leerCuenta } = require("../cuentaRepartidor");
const { ErrorEntrada } = require("../entrada");
const { YA_OFRECIDO } = require("../programados");
const { encolarMensaje } = require("../mensajes/cola");
const { ERROR_NO_DISPONIBLE, estaDisponible, exigirDisponible, registrarDisponibilidad } = require("./disponibilidadRepartidor");
const { exigirPerfil, registrarPerfil } = require("./perfilRepartidor");
const { registrarChat } = require("./chat");
const { registrarSoporte } = require("./soporte");

// Regla de negocio: máximo 2 pedidos simultáneos por repartidor.
// PENDIENTE: suelta el pedido antes de recogerlo.
const ESTADOS_SINCRONIZABLES = ["RECOGIDO", "ENTREGADO", "CANCELADO", "PENDIENTE"];
const MAX_CAMBIOS_POR_LOTE = 100;

const INCLUIR_RESTAURANTE = { restaurante: { select: { id: true, nombre: true, direccion: true, contacto: true } } };


function fechaISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

/**
 * Pedido asignado, para el repartidor dueño. Lista blanca de campos:
 * nunca incluye claveEntrega, tokenCliente, intentosClave ni la comisión del restaurante.
 */
/** De los pedidos de la app: cómo pagó, notas, el punto exacto de entrega y quién lo recibe si no es quien lo pidió. */
function datosApp(p) {
  return {
    origen: p.origen,
    metodoPago: p.metodoPago,
    notas: p.notas ?? null,
    receptor: p.receptorNombre == null ? null : { nombre: p.receptorNombre, telefono: p.receptorTelefono },
    programadoPara: p.programadoPara?.toISOString() ?? null,
    destino: p.destinoLatitud == null ? null : { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) },
  };
}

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
    ...datosApp(p),
    ...montosPedido(p),
  };
}

/** Pedido disponible: sin datos personales del cliente hasta que se toma. alcanzaCapital: puede pagar los productos. */
function presentarDisponible(p, capitalCentavos) {
  return {
    id: p.id,
    estado: p.estado,
    dia: fechaISO(p.dia),
    restaurante: p.restaurante,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    pagadoAnticipado: p.pagadoAnticipado,
    metodoPago: p.metodoPago,
    programadoPara: p.programadoPara?.toISOString() ?? null,
    alcanzaCapital: capitalRequerido(p) <= capitalCentavos,
    ...montosPedido(p),
  };
}

/** Cómo quedó el pedido después de un cambio. Si no es de este repartidor, solo id y estado. */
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
  if (c.causa !== undefined && c.causa !== null && c.causa !== CAUSA_IMPAGO) return `Causa no permitida: ${c.causa}`;
  if (c.claveEntrega !== undefined && c.claveEntrega !== null && typeof c.claveEntrega !== "string") return "claveEntrega debe ser texto";
  if (typeof c.horaTelefono !== "string" || Number.isNaN(new Date(c.horaTelefono).getTime())) return "horaTelefono debe ser una fecha ISO";
  return null;
}

/** { latitud, longitud, precision? } del teléfono. precision en metros, opcional. */
function leerUbicacion(cuerpo) {
  const { latitud, longitud, precision } = cuerpo ?? {};
  try {
    validarPunto({ latitud, longitud }, "La ubicación");
  } catch {
    throw new ErrorEntrada("La ubicación debe tener latitud y longitud válidas");
  }
  if (precision !== undefined && precision !== null && (!Number.isFinite(precision) || precision < 0)) {
    throw new ErrorEntrada("La precisión debe ser un número de metros");
  }
  const redondear = (g) => Math.round(g * 1e6) / 1e6;
  return { latitud: redondear(latitud), longitud: redondear(longitud), precision: precision == null ? null : Math.round(precision) };
}

function crearRutasRepartidor(prisma, { ahora, mensajes, soloApp, tiempoReal, ubicaciones, enviarAviso = null, avisarCuenta, pagos = null }) {
  const router = express.Router();
  /** Push al cliente de la app. Después de responder: nunca detiene la ruta. */
  const avisar = (pedido, momento) => avisarCliente(prisma, enviarAviso, pedido, momento, { ahora: ahora(), avisarCuenta });
  /** Un repartidor lo soltó: se ofrece a los demás, y el negocio y el cliente saben que se busca otro. */
  async function avisarSoltado(pedido, repartidorId) {
    avisar(pedido, "SOLTADO");
    if (!enviarAviso) return;
    const { nombre } = await prisma.restaurante.findUnique({ where: { id: pedido.restauranteId }, select: { nombre: true } });
    avisarPedidoNuevo(prisma, enviarAviso, { pedido, negocio: nombre, ahora: ahora(), titulo: "Pedido sin repartidor", excepto: repartidorId });
    avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restauranteId }, { titulo: `El pedido ${pedido.id} busca otro repartidor`, texto: "El que lo tomó no pudo ir. Ya les avisamos a los demás", ...pedidoNegocio(pedido.id) }, { ahora: ahora() });
  }
  router.use(identificarRepartidor(prisma, { ahora }));
  registrarPerfil(router, prisma);
  registrarAvisos(router, prisma);
  registrarDisponibilidad(router, prisma, { ahora, soloApp });
  registrarSoporte(router, prisma, { ahora, leerDueno: (req) => ({ repartidorId: req.repartidor.id }) });
  registrarChat(router, prisma, { ahora, tiempoReal, enviarAviso, avisarCuenta, autor: "REPARTIDOR", leerDueno: (req) => ({ repartidorId: req.repartidor.id }) });

  router.get("/eventos", (req, res) => tiempoReal.conectar(res, [`repartidor:${req.repartidor.id}`, "disponibles"]));

  // Ubicación del teléfono mientras lleva un pedido. Solo con RECOGIDO: antes y después no se comparte.
  router.post("/ubicacion", async (req, res, next) => {
    try {
      const punto = leerUbicacion(req.body);
      const repartidorId = req.repartidor.id;
      const llevando = await prisma.pedido.findMany({
        where: { repartidorId, estado: "RECOGIDO" },
        select: { id: true, clienteId: true, restauranteId: true, destinoLatitud: true, destinoLongitud: true },
      });
      if (llevando.length === 0) {
        ubicaciones.borrar(repartidorId);
        return res.status(409).json({ ok: false, compartir: false, error: "No llevas ningún pedido" });
      }
      const guardada = ubicaciones.guardar(repartidorId, punto);
      if (guardada) tiempoReal.avisarUbicacion(llevando.map((p) => p.id));
      res.json({ ok: true, compartir: true });
      if (!guardada) return;
      for (const p of llevando) {
        if (!p.clienteId || p.destinoLatitud === null) continue;
        const { porLlegar } = estadoLlegada(punto, { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) });
        if (porLlegar && ubicaciones.marcarPorLlegar(repartidorId, p.id)) avisar(p, "POR_LLEGAR");
      }
    } catch (error) {
      next(error);
    }
  });

  // Pedidos asignados y activos del repartidor.
  router.get("/pedidos", async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: { repartidorId: req.repartidor.id, estado: { in: ESTADOS_ACTIVOS } },
        include: { ...INCLUIR_RESTAURANTE, ...contarSinLeer(req.repartidor.id) },
        orderBy: { id: "asc" },
      });
      res.json({ ok: true, pedidos: pedidos.map((p) => ({ ...presentarPedido(p), mensajesSinLeer: p._count.chat })), sincronizadoEn: new Date().toISOString() });
    } catch (error) {
      next(error);
    }
  });

  // Pedidos que nadie ha tomado. Los prioritarios van primero; entre iguales, el más antiguo.
  router.get("/pedidos/disponibles", exigirApp(soloApp), exigirPerfil, exigirDisponible(ahora), async (req, res, next) => {
    try {
      const pedidos = await prisma.pedido.findMany({
        where: { estado: "PENDIENTE", repartidorId: null, tipoEntrega: "ENVIO", ...YA_OFRECIDO },
        include: INCLUIR_RESTAURANTE,
        orderBy: { id: "asc" },
      });
      const { capitalCentavos } = await leerCapital(prisma, req.repartidor.id);
      const lista = pedidos.map((p) => presentarDisponible(p, capitalCentavos));
      const esPrioritario = (p) => p.cargoPrioridadCentavos > 0;
      res.json({ ok: true, pedidos: [...lista.filter(esPrioritario), ...lista.filter((p) => !esPrioritario(p))] });
    } catch (error) {
      next(error);
    }
  });

  // Tomar un pedido. Bloquea la fila del repartidor para que el límite de 2 no se rebase con tomas simultáneas
  // y para leer su disponibilidad y su capital al momento.
  router.post("/pedidos/:id/tomar", exigirApp(soloApp), exigirPerfil, async (req, res, next) => {
    try {
      const pedidoId = leerIdPedido(req.params.id);
      const repartidorId = req.repartidor.id;

      const respuesta = await prisma.$transaction(async (tx) => {
        const [repartidor] = await tx.$queryRaw`SELECT "disponibleHasta" FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;
        if (!estaDisponible(repartidor, ahora())) return { status: 403, cuerpo: { ok: false, error: ERROR_NO_DISPONIBLE } };

        const { activos, capitalCentavos } = await leerCapital(tx, repartidorId);
        if (activos >= MAX_PEDIDOS_ACTIVOS) {
          return { status: 409, cuerpo: { ok: false, error: `Ya tienes ${MAX_PEDIDOS_ACTIVOS} pedidos activos` } };
        }

        const anterior = await tx.pedido.findUnique({ where: { id: pedidoId } });
        if (!anterior) return { status: 404, cuerpo: { ok: false, error: "Pedido no encontrado" } };

        if (anterior.estado === "PENDIENTE" && capitalRequerido(anterior) > capitalCentavos) {
          return { status: 409, cuerpo: { ok: false, error: `No te alcanza tu capital: te quedan $${aPesos(capitalCentavos)} y los productos cuestan $${aPesos(capitalRequerido(anterior))}` } };
        }

        const { count } = await tx.pedido.updateMany({
          where: { id: pedidoId, estado: "PENDIENTE", repartidorId: null, tipoEntrega: "ENVIO", ...YA_OFRECIDO },
          data: { estado: "ASIGNADO", repartidorId },
        });
        if (count === 0) return { status: 409, cuerpo: { ok: false, error: "El pedido ya no está disponible" } };

        const pedido = await tx.pedido.findUnique({ where: { id: pedidoId }, include: INCLUIR_RESTAURANTE });
        await tx.auditoria.create({
          data: {
            entidad: "Pedido",
            entidadId: String(pedidoId),
            accion: "CAMBIO_ESTADO PENDIENTE → ASIGNADO",
            valorAnterior: sinSecretos(anterior),
            valorNuevo: sinSecretos({ ...pedido, restaurante: undefined }),
            usuario: `repartidor:${repartidorId}`,
          },
        });
        if (mensajes.modo !== "apagado" && pedido.tokenCliente !== null) await encolarMensaje(tx, pedidoId, "REPARTIDOR", ahora());
        return { status: 200, cuerpo: { ok: true, pedido: presentarPedido(pedido) }, tomado: pedido };
      });

      res.status(respuesta.status).json(respuesta.cuerpo);
      if (respuesta.tomado) {
        tiempoReal.avisarPedido(respuesta.tomado, { disponibles: true });
        avisar(respuesta.tomado, "ASIGNADO");
      }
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
      const soltados = [];
      const porReembolsar = new Set(); // Pagados con tarjeta que se cancelaron en este lote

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
              causa: c.causa,
              claveEntrega: c.claveEntrega, // se compara en el servidor; nunca se devuelve
              creadoEnCliente: c.horaTelefono,
            }, ahora())
          );
          const soltado = !r.repetido && r.resultado === "APLICADO" && c.a === "PENDIENTE";
          if (soltado) soltados.push(r.pedido);
          // Una clave incorrecta se rechaza, pero cambia los intentos del pedido.
          if (!r.repetido && (r.resultado === "APLICADO" || r.razon === RAZON_CLAVE_INCORRECTA)) tiempoReal.avisarPedido(r.pedido, { disponibles: soltado });
          if (r.resultado === "APLICADO" && r.pedido.estado === "CANCELADO" && r.pedido.metodoPago === "TARJETA") porReembolsar.add(r.pedido.id);
          if (!r.repetido && r.resultado === "APLICADO") avisar(r.pedido, r.pedido.estado);
          resultados.push({
            idCambio,
            resultado: r.resultado,
            repetido: r.repetido,
            ...(r.razon ? { razon: r.razon } : {}),
            pedido: versionServidor(r.pedido, repartidorId), // si lo soltó, ya no ve los datos del cliente
          });
        } catch (e) {
          if (e instanceof ErrorCambioInvalido) resultados.push({ idCambio, resultado: "ERROR", error: e.message });
          else if (e instanceof ErrorPedidoNoEncontrado) resultados.push({ idCambio, resultado: "ERROR", error: "Pedido no encontrado" });
          else throw e;
        }
      }

      // Al entregar o cancelar el último pedido que llevaba, deja de verse en el mapa en ese momento.
      if (resultados.some((r) => r.resultado === "APLICADO" && r.pedido.estado !== "RECOGIDO")) {
        const llevando = await prisma.pedido.count({ where: { repartidorId, estado: "RECOGIDO" } });
        if (llevando === 0) ubicaciones.borrar(repartidorId);
      }
      res.json({ ok: true, resultados });
      for (const p of soltados) avisarSoltado(p, repartidorId).catch((e) => console.error(`Aviso del pedido ${p.id}: ${e.name}`));
      // Los que ya había recogido esperan a que el administrador los resuelva: reembolsarPedido() no los toca.
      // Después de responder, para no detener la cola del teléfono. Si falla, lo repite reintentarReembolsos().
      if (pagos) for (const id of porReembolsar) await pagos.reembolsarPedido(id);
    } catch (error) {
      next(error);
    }
  });

  // Lo que Pedimo le debe o le falta entregar, sus pagos y los pedidos con tarjeta que no se entregaron.
  router.get("/cuenta", async (req, res) => {
    const { cuenta, pagos: pagosRecibidos, cancelaciones, corte } = await leerCuenta(prisma, req.repartidor.id, ahora());
    const { pendienteCentavos, porPagarCentavos } = cuenta;
    res.json({ ok: true, pendienteCentavos, porPagarCentavos, corte, pagos: pagosRecibidos, cancelaciones });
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
            cuotaServicioCentavos: m.cuotaServicioCentavos,
            propinaCentavos: m.propinaCentavos,
            cargoPrioridadCentavos: m.cargoPrioridadCentavos,
            descuentoCuponCentavos: m.descuentoCuponCentavos,
            totalCobradoCentavos: m.totalCobrarCentavos,
            pagadoConTarjeta: p.metodoPago === "TARJETA",
          };
        })
      );
      res.json({
        ok: true,
        dia: fechaISO(dia),
        pedidosEntregados: pedidos.length,
        efectivoAEntregar: formatoMonto(cierre.efectivoAEntregarCentavos),
        ganancias: formatoMonto(cierre.gananciasCentavos),
        propinas: formatoMonto(pedidos.reduce((total, p) => total + aCentavos(p.propina), 0)), // ya incluidas en ganancias
        prioridad: formatoMonto(pedidos.reduce((total, p) => total + aCentavos(p.cargoPrioridad), 0)), // también
        // Lo que cobró de menos y Pedimo le abona: ya está restado de efectivoAEntregar.
        cupones: formatoMonto(pedidos.reduce((total, p) => total + (p.metodoPago === "EFECTIVO" ? aCentavos(p.descuentoCupon) : 0), 0)),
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
