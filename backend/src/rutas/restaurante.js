// Rutas de la pantalla del restaurante: /api/restaurante/...
// Toda consulta filtra por req.restaurante.id; el restaurante nunca se toma del cuerpo ni de la URL.

const express = require("express");
const { registrarMenu } = require("./menuRestaurante");
const { registrarEmpleados } = require("./empleadosRestaurante");
const { registrarInformes } = require("./informesRestaurante");
const { registrarFacturacion } = require("./facturacionRestaurante");
const { registrarSoporte } = require("./soporte");
const { registrarAvisos } = require("./avisosRepartidor");
const { registrarSolicitudEliminacion } = require("../cierreCuentas");
const { identificarRestaurante } = require("../middleware/identificarRestaurante");
const { ID_MAXIMO, ErrorEntrada, fechaISO, leerDia, leerId, leerTelefono, leerTexto, leerUuid } = require("../entrada");
const { cargarParametros } = require("../configuracion");
const { INCLUIR_FOTOS, abrirFoto } = require("../fotos");
const { presentarNegocio } = require("../perfiles");
const { registrarPromociones } = require("./promocionesRestaurante");
const { registrarTienda } = require("./tiendaRestaurante");
const { registrarPedidosApp } = require("./pedidosAppRestaurante");
const { registrarRecoger } = require("./recogerRestaurante");
const { generarClaveEntrega, generarTokenCliente, sinSecretos } = require("../claveEntrega");
const { encolarMensaje } = require("../mensajes/cola");
const { INCLUIR_MENSAJE, corregirTelefono, leerEstadoMensaje, reenviarMensaje } = require("../mensajes/reenvio");
const { cancelarPedido, ErrorEstadoPedido } = require("../estadosRestaurante");
const { CAMPOS_PEDIDO, paraResumen, consultarCorte } = require("../cortes");
const { esLunes, lunesDelDia, razonDiaRechazado, fechaLarga } = require("../semana");
const { calcularPedido } = require("../calculos/pedido");
const { estadoLlegada } = require("../calculos/llegada");
const { calcularMontoComida } = require("../calculos/montoComida");
const { descuentoDelPedido, preciosGuardados } = require("../promociones");
const { INCLUIR_ELEGIDAS, presentarElegidas } = require("../opciones");
const { montosPedido } = require("../calculos/montosPedido");
const { sinRepartidor } = require("../limites");
const { estaApartado } = require("../programados");
const { esRecoger, limiteRecoger } = require("../recoger");
const { desistio, montosCobrados } = require("../desistir");
const { negocioCobra } = require("../calculos/cancelacion");
const { resumirPedidos } = require("../calculos/corte");
const { ErrorFueraDeCobertura } = require("../calculos/tarifas");
const { aCentavos, aPesos, escalarEntero } = require("../calculos/dinero");

const MAX_PRODUCTOS = 50;
const MAX_CANTIDAD = 100;
const MONTO_MAXIMO_CENTAVOS = 9_999_999_999; // Decimal(10,2)

const AVISO_ANTICIPADO = "la transferencia debe devolverse fuera del sistema";

const INCLUIR_PRODUCTOS = {
  productos: { include: { producto: { select: { nombre: true } }, ...INCLUIR_ELEGIDAS }, orderBy: { id: "asc" } },
  repartidor: { select: { nombre: true } },
};

/** Máximo 2 decimales, igual que la columna: la tarifa cobrada corresponde a la distancia guardada. */
function leerDistancia(valor) {
  let centesimas;
  try {
    if (typeof valor !== "string" && typeof valor !== "number") throw new TypeError();
    centesimas = escalarEntero(valor, 2, "Distancia");
  } catch {
    throw new ErrorEntrada("distanciaKm debe ser un número con máximo 2 decimales");
  }
  if (centesimas <= 0) throw new ErrorEntrada("distanciaKm debe ser mayor que 0");
  return valor;
}

function leerProductos(lista) {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorEntrada("El pedido necesita al menos un producto");
  if (lista.length > MAX_PRODUCTOS) throw new ErrorEntrada(`Máximo ${MAX_PRODUCTOS} productos distintos por pedido`);
  const productos = lista.map((p) => {
    const { productoId, cantidad } = p ?? {};
    if (!Number.isInteger(productoId) || productoId <= 0 || productoId > ID_MAXIMO) {
      throw new ErrorEntrada("productoId debe ser un entero positivo");
    }
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_CANTIDAD) {
      throw new ErrorEntrada(`cantidad debe ser un entero de 1 a ${MAX_CANTIDAD}`);
    }
    return { productoId, cantidad };
  });
  if (new Set(productos.map((p) => p.productoId)).size !== productos.length) {
    throw new ErrorEntrada("Hay productos repetidos; usa cantidad");
  }
  return productos;
}

/** Devuelve los 10 dígitos: ahí llega el mensaje con el pedido. */
const leerTelefonoCliente = (valor) => leerTelefono(leerTexto(valor, "el teléfono del cliente", 30));

/** Valida el cuerpo del POST. Los precios y montos que mande el cliente se ignoran. */
function leerRegistro(cuerpo) {
  const c = cuerpo ?? {};
  if (c.pagadoAnticipado !== undefined && typeof c.pagadoAnticipado !== "boolean") {
    throw new ErrorEntrada("pagadoAnticipado debe ser verdadero o falso");
  }
  return {
    idRegistro: leerTexto(c.idRegistro, "idRegistro", 100),
    dia: leerDia(c.dia),
    distanciaKm: leerDistancia(c.distanciaKm),
    productos: leerProductos(c.productos),
    clienteNombre: leerTexto(c.clienteNombre, "el nombre del cliente", 100),
    clienteTelefono: leerTelefonoCliente(c.clienteTelefono),
    clienteDireccion: leerTexto(c.clienteDireccion, "la dirección del cliente", 300),
    pagadoAnticipado: c.pagadoAnticipado ?? false,
  };
}

/** Lista blanca de campos para el negocio. Nunca incluye claveEntrega ni tokenCliente. @param req quién lo pide: un empleado no ve la comisión */
function presentarPedido(p, { empleado }) {
  const montos = montosPedido(p);
  const cobrado = montosCobrados(p);
  return {
    id: p.id,
    idRegistro: p.idRegistro,
    estado: p.estado,
    dia: fechaISO(p.dia),
    clienteNombre: p.clienteNombre,
    clienteTelefono: p.clienteTelefono,
    clienteDireccion: p.clienteDireccion,
    distanciaKm: p.distanciaKm.toFixed(2),
    pagadoAnticipado: p.pagadoAnticipado,
    // Se pagó con tarjeta y se canceló ya recogido, o nadie pasó por él: Pedimo se lo paga igual.
    canceladoCobrado: p.estado !== "ENTREGADO" && negocioCobra(p),
    // Nadie pasó por él: EN_REVISION mientras Pedimo decide; FALLA_NEGOCIO si no lo cobra.
    revision: esRecoger(p) && p.porResolver ? "EN_REVISION" : p.causaCancelacion === "NEGOCIO" ? "FALLA_NEGOCIO" : null,
    cargoProductosCentavos: desistio(p) ? cobrado.montoComidaCentavos : null, // el cliente desistió: solo cobra esta parte
    motivoCancelacion: p.motivoCancelacion,
    // Pedidos de la app del cliente.
    origen: p.origen,
    metodoPago: p.metodoPago,
    notas: p.notas,
    listoEstimado: p.listoEstimado?.toISOString() ?? null,
    programadoPara: p.programadoPara?.toISOString() ?? null,
    apartado: estaApartado(p), // aceptado; se busca repartidor poco antes de su hora
    tipoEntrega: p.tipoEntrega,
    requiereEdad: p.requiereEdad, // lleva alcohol: se revisa una identificación al entregarlo
    quitarAgotados: p.quitarAgotados, // al aceptar puede quitar lo agotado; si no, debe rechazarlo
    quitados: p.quitados?.productos.map(({ nombre, cantidad, opciones }) => ({ nombre, cantidad, opciones })) ?? [],
    listoEn: p.listoEn?.toISOString() ?? null,
    noRecogidoDesde: limiteRecoger(p)?.toISOString() ?? null, // desde cuándo puede reportar que nadie pasó por él
    // Solo mientras va por él: para reconocerlo al entregarle los productos.
    repartidor: p.estado === "ASIGNADO" && p.repartidor ? { nombre: p.repartidor.nombre, codigo: p.codigoRecogida } : null,
    claveBloqueada: p.claveBloqueada,
    motivoRechazo: p.motivoRechazo,
    sinRepartidor: sinRepartidor(p),
    creadoEn: p.creadoEn.toISOString(),
    montoComidaCentavos: montos.montoComidaCentavos, // ya con descuento
    descuentoCentavos: descuentoDelPedido(p),
    tarifaClienteCentavos: montos.tarifaClienteCentavos,
    cuotaServicioCentavos: montos.cuotaServicioCentavos,
    propinaCentavos: montos.propinaCentavos,
    cargoPrioridadCentavos: montos.cargoPrioridadCentavos,
    descuentoCuponCentavos: montos.descuentoCuponCentavos,
    totalClienteCentavos: montos.totalClienteCentavos,
    compensacionCentavos: empleado ? null : aCentavos(p.compensacion), // nadie lo tomó: Pedimo se la abona en su corte
    comisionRestauranteCentavos: empleado ? null : cobrado.comisionCentavos,
    productos: p.productos.map((x) => ({
      id: x.id, // el renglón: con él se quita lo agotado
      productoId: x.productoId,
      nombre: x.producto.nombre,
      cantidad: x.cantidad,
      precioUnitarioCentavos: aCentavos(x.precioUnitario),
      precioListaCentavos: preciosGuardados(x).precioListaCentavos,
      notas: x.notas,
      opciones: presentarElegidas(x),
    })),
  };
}

/** Lanza 400 si el día es futuro y 409 si su semana ya no admite pedidos. */
async function validarDia(prisma, restauranteId, dia, ahora) {
  const lunes = lunesDelDia(dia);
  const corte = await prisma.corte.findUnique({
    where: { restauranteId_periodoInicio: { restauranteId, periodoInicio: lunes } },
    select: { id: true },
  });
  const razon = razonDiaRechazado({ dia, ahora, semanaConCorte: corte !== null });
  if (razon === "FUTURO") throw new ErrorEntrada("No se pueden registrar pedidos con fecha futura");
  if (razon === "SEMANA_CON_CORTE") {
    throw new ErrorEntrada(
      `La semana del ${fechaLarga(lunes)} ya tiene corte; no se pueden registrar pedidos ahí`,
      409,
      { semana: fechaISO(lunes) }
    );
  }
}

/** Calcula los montos con los precios del menú y la comisión pactada con el restaurante. */
async function cotizar(prisma, restaurante, registro) {
  const menu = await prisma.productoMenu.findMany({
    where: { id: { in: registro.productos.map((p) => p.productoId) }, restauranteId: restaurante.id, activo: true },
    select: { id: true, precio: true },
  });
  const precios = new Map(menu.map((p) => [p.id, p.precio]));
  const productos = registro.productos.map((p) => {
    const precioUnitario = precios.get(p.productoId);
    // Misma respuesta si no existe, está inactivo o es de otro restaurante.
    if (precioUnitario === undefined) throw new ErrorEntrada(`El producto ${p.productoId} no está en tu menú`, 404);
    return { ...p, precioUnitario };
  });

  const montoCentavos = calcularMontoComida(
    productos.map((p) => ({ precioCentavos: aCentavos(p.precioUnitario), cantidad: p.cantidad }))
  );
  if (montoCentavos > MONTO_MAXIMO_CENTAVOS) throw new ErrorEntrada("El monto de los productos es demasiado alto");

  const montos = calcularPedido({
    ...(await cargarParametros(prisma)),
    comisionRestaurantePorcentaje: restaurante.comisionPorcentaje,
    montoComida: aPesos(montoCentavos),
    distanciaKm: registro.distanciaKm,
  });
  return { productos, montos };
}

async function guardarPedido(prisma, restauranteId, registro, { productos, montos }, { conMensaje, ahora, usuario }) {
  return prisma.$transaction(async (tx) => {
    const pedido = await tx.pedido.create({
      data: {
        ...registro,
        restauranteId,
        claveEntrega: generarClaveEntrega(),
        tokenCliente: conMensaje ? generarTokenCliente() : null,
        montoComida: aPesos(montos.montoComida),
        tarifaCliente: aPesos(montos.tarifaCliente),
        pagoRepartidor: aPesos(montos.pagoRepartidor),
        comisionEnvio: aPesos(montos.comisionEnvio),
        comisionRestaurante: aPesos(montos.comisionRestaurante),
        productos: { create: productos },
      },
      include: INCLUIR_PRODUCTOS,
    });
    await tx.auditoria.create({
      data: {
        entidad: "Pedido",
        entidadId: String(pedido.id),
        accion: "REGISTRO",
        valorNuevo: sinSecretos(pedido),
        usuario,
      },
    });
    if (conMensaje) await encolarMensaje(tx, pedido.id, "REGISTRO", ahora);
    return pedido;
  });
}

function crearRutasRestaurante(prisma, { ahora, reparto, mensajes, enviarAviso, tiempoReal, ubicaciones, descargas, pagos = null, avisarCuenta = async () => {}, google = null }) {
  const router = express.Router();
  const mensajesActivos = mensajes.modo !== "apagado";
  router.use(identificarRestaurante(prisma, { ahora }));

  router.get("/eventos", (req, res) => tiempoReal.conectar(res, [`restaurante:${req.restaurante.id}`]));

  const buscarRegistro = (restauranteId, idRegistro) =>
    prisma.pedido.findFirst({ where: { idRegistro, restauranteId }, include: INCLUIR_PRODUCTOS });

  // Solo lectura: los datos del negocio los cambia el administrador.
  router.get("/perfil", async (req, res) => {
    const r = await prisma.restaurante.findUnique({ where: { id: req.restaurante.id }, include: INCLUIR_FOTOS });
    const { nombre, direccion, contacto } = r;
    const fotos = req.empleado ? [] : r.fotos.filter((f) => f.tipo === "NEGOCIO");
    res.json({ ok: true, perfil: { nombre, direccion, contacto, ...presentarNegocio(r), fotos, empleado: req.empleado && { nombre: req.empleado.nombre } } });
  });

  router.get("/perfil/fotos/:id", async (req, res) => {
    const { imagen } = await abrirFoto(prisma, { id: leerUuid(req.params.id), restauranteId: req.restaurante.id, tipo: "NEGOCIO" });
    res.json({ ok: true, imagen });
  });

  registrarEmpleados(router, prisma, { ahora });
  registrarInformes(router, prisma, { ahora, descargas, presentar: presentarPedido, incluir: INCLUIR_PRODUCTOS });
  registrarFacturacion(router, prisma, { ahora });
  registrarMenu(router, prisma, { ahora });
  registrarTienda(router, prisma, { ahora, conTarjeta: pagos !== null });
  registrarPromociones(router, prisma, { ahora });
  registrarPedidosApp(router, prisma, { ahora, reparto, tiempoReal, enviarAviso, pagos, avisarCuenta, presentar: presentarPedido, incluir: INCLUIR_PRODUCTOS });
  registrarRecoger(router, prisma, { ahora, tiempoReal, enviarAviso, avisarCuenta, presentar: presentarPedido, incluir: INCLUIR_PRODUCTOS });
  registrarAvisos(router, prisma);
  registrarSolicitudEliminacion(router, prisma, { ahora, google, recurso: "restaurantes", leerDuenoId: (req) => req.restaurante.id });
  registrarSoporte(router, prisma, { ahora, leerDueno: (req) => ({ restauranteId: req.restaurante.id }) });

  // Solo lo que se puede pedir, para registrar pedidos.
  router.get("/menu", async (req, res, next) => {
    try {
      const productos = await prisma.productoMenu.findMany({
        where: { restauranteId: req.restaurante.id, activo: true },
        orderBy: [{ nombre: "asc" }, { id: "asc" }],
      });
      res.json({
        ok: true,
        productos: productos.map((p) => ({ id: p.id, nombre: p.nombre, precioCentavos: aCentavos(p.precio) })),
      });
    } catch (error) {
      next(error);
    }
  });

  // Montos de un pedido sin guardarlo, para mostrarlos antes de confirmar. Mismo cálculo que el registro.
  router.post("/pedidos/cotizar", async (req, res, next) => {
    try {
      const dia = leerDia(req.body?.dia);
      const datos = { distanciaKm: leerDistancia(req.body?.distanciaKm), productos: leerProductos(req.body?.productos) };
      await validarDia(prisma, req.restaurante.id, dia, ahora());
      const { montos } = await cotizar(prisma, req.restaurante, datos);
      res.json({
        ok: true,
        montoComidaCentavos: montos.montoComida,
        tarifaClienteCentavos: montos.tarifaCliente,
        totalClienteCentavos: montos.totalCliente,
        comisionRestauranteCentavos: req.empleado ? null : montos.comisionRestaurante,
      });
    } catch (error) {
      next(error);
    }
  });

  // Registrar un pedido. Un idRegistro repetido devuelve el pedido guardado (200) sin crear otro (201).
  router.post("/pedidos", async (req, res, next) => {
    try {
      const registro = leerRegistro(req.body);
      const restauranteId = req.restaurante.id;
      const repetido = (pedido) => res.json({ ok: true, repetido: true, pedido: presentarPedido(pedido, req) });

      // Antes de validar el día y cotizar: un reintento debe responder igual aunque ya haya corte o cambie el menú.
      const previo = await buscarRegistro(restauranteId, registro.idRegistro);
      if (previo) return repetido(previo);

      await validarDia(prisma, restauranteId, registro.dia, ahora());
      const cotizacion = await cotizar(prisma, req.restaurante, registro);
      let pedido;
      try {
        pedido = await guardarPedido(prisma, restauranteId, registro, cotizacion, { conMensaje: mensajesActivos, ahora: ahora(), usuario: req.usuario });
      } catch (error) {
        if (error.code !== "P2002") throw error;
        // Otra petición con el mismo idRegistro ganó la carrera.
        const ganador = await buscarRegistro(restauranteId, registro.idRegistro);
        if (ganador) return repetido(ganador);
        throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
      }
      res.status(201).json({ ok: true, repetido: false, pedido: presentarPedido(pedido, req) });
      tiempoReal.avisarPedido(pedido, { disponibles: true });
      // Después de responder: el negocio no espera a Firebase.
      reparto.ofrecer({ pedido, negocio: req.restaurante.nombre, ahora: ahora() });
    } catch (error) {
      next(error);
    }
  });

  router.get("/pedidos", async (req, res, next) => {
    try {
      const dia = leerDia(req.query.dia);
      const pedidos = await prisma.pedido.findMany({
        where: { restauranteId: req.restaurante.id, dia },
        include: INCLUIR_PRODUCTOS,
        orderBy: { id: "asc" },
      });
      res.json({ ok: true, dia: fechaISO(dia), pedidos: pedidos.map((p) => presentarPedido(p, req)) });
    } catch (error) {
      next(error);
    }
  });

  // La clave solo se entrega en pedidos sin mensaje, donde el negocio se la dicta al cliente.
  // En los demás va el estado del mensaje: la clave es solo para el cliente.
  router.get("/pedidos/:id", async (req, res, next) => {
    try {
      const pedido = await prisma.pedido.findFirst({
        where: { id: leerId(req.params.id, "del pedido"), restauranteId: req.restaurante.id },
        include: { ...INCLUIR_PRODUCTOS, ...INCLUIR_MENSAJE },
      });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      res.set("Cache-Control", "no-store");
      // Los de la app tampoco: el cliente ve su clave en la app.
      let aviso = {};
      if (pedido.origen === "NEGOCIO") {
        aviso = pedido.tokenCliente === null ? { claveEntrega: pedido.claveEntrega } : { mensaje: leerEstadoMensaje(pedido) };
      }
      res.json({ ok: true, pedido: { ...presentarPedido(pedido, req), ...aviso } });
    } catch (error) {
      next(error);
    }
  });

  // Dónde viene el repartidor. Solo mientras va por el pedido: desde que lo recoge, lo sigue viendo el cliente.
  router.get("/pedidos/:id/ubicacion", async (req, res) => {
    const pedido = await prisma.pedido.findFirst({
      where: { id: leerId(req.params.id, "del pedido"), restauranteId: req.restaurante.id },
      select: { estado: true, repartidorId: true, restaurante: { select: { latitud: true, longitud: true } } },
    });
    if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
    const { latitud, longitud } = pedido.restaurante;
    const negocio = latitud === null || longitud === null ? null : { latitud: Number(latitud), longitud: Number(longitud) };
    const punto = pedido.estado === "ASIGNADO" ? ubicaciones.leer(pedido.repartidorId) : null;
    res.set("Cache-Control", "no-store").json({
      ok: true,
      negocio,
      ubicacion: punto && { latitud: punto.latitud, longitud: punto.longitud, actualizadaEn: punto.actualizadaEn.toISOString(), metros: estadoLlegada(punto, negocio).metros },
    });
  });

  const leerReenvio = (req) => ({
    pedidoId: leerId(req.params.id, "del pedido"),
    restauranteId: req.restaurante.id,
    usuario: req.usuario,
    activo: mensajesActivos,
    ahora: ahora(),
  });

  router.post("/pedidos/:id/reenviar", async (req, res) => {
    const datos = leerReenvio(req);
    await prisma.$transaction((tx) => reenviarMensaje(tx, datos));
    res.json({ ok: true });
  });

  // Genera clave y enlace nuevos, y envía otra vez el mensaje.
  router.post("/pedidos/:id/telefono", async (req, res) => {
    const datos = { ...leerReenvio(req), telefono: leerTelefonoCliente(req.body?.telefono) };
    const pedido = await prisma.$transaction((tx) => corregirTelefono(tx, datos));
    res.json({ ok: true });
    // El repartidor ve el teléfono nuevo, y el enlace anterior, si está abierto, deja de mostrar la clave.
    tiempoReal.avisarPedido(pedido);
  });

  router.post("/pedidos/:id/cancelar", async (req, res, next) => {
    try {
      const pedidoId = leerId(req.params.id, "del pedido");
      const motivo = leerTexto(req.body?.motivo, "el motivo de la cancelación", 300);
      const restauranteId = req.restaurante.id;

      const pedido = await prisma.$transaction(async (tx) => {
        const cancelado = await cancelarPedido(tx, { pedidoId, restauranteId, motivo, usuario: req.usuario });
        return cancelado && tx.pedido.findUnique({ where: { id: pedidoId }, include: INCLUIR_PRODUCTOS });
      });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      // Pagado con tarjeta: se devuelve al cliente. Si el procesador falla, se reintenta y el administrador lo ve en Pedidos.
      if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
      res.json({
        ok: true,
        pedido: presentarPedido(pedido, req),
        ...(pedido.pagadoAnticipado ? { aviso: AVISO_ANTICIPADO } : {}),
      });
      tiempoReal.avisarPedido(pedido, { disponibles: true });
    } catch (error) {
      next(error);
    }
  });

  router.get("/ventas", async (req, res, next) => {
    try {
      const dia = leerDia(req.query.dia);
      const pedidos = await prisma.pedido.findMany({
        where: { restauranteId: req.restaurante.id, dia },
        select: CAMPOS_PEDIDO,
      });
      res.json({ ok: true, dia: fechaISO(dia), ...resumirPedidos(pedidos.map(paraResumen)) });
    } catch (error) {
      next(error);
    }
  });

  // Corte de la semana: el guardado si ya existe (sus montos no se recalculan); si no, un estimado.
  router.get("/corte", async (req, res, next) => {
    try {
      const inicio = leerDia(req.query.semana);
      if (!esLunes(inicio)) throw new ErrorEntrada("semana debe ser la fecha de un lunes");
      const { datos } = await consultarCorte(prisma, req.restaurante.id, inicio);
      res.json({ ok: true, ...datos });
    } catch (error) {
      next(error);
    }
  });

  // Solo lectura: los reclamos los registra y aprueba el administrador.
  router.get("/reclamos", async (req, res, next) => {
    try {
      const reclamos = await prisma.reclamo.findMany({
        where: { pedido: { restauranteId: req.restaurante.id } },
        include: { pedido: { select: { dia: true } }, corte: { select: { periodoInicio: true } } },
        orderBy: { id: "desc" },
      });
      res.json({
        ok: true,
        reclamos: reclamos.map((r) => ({
          id: r.id,
          pedidoId: r.pedidoId,
          diaPedido: fechaISO(r.pedido.dia),
          motivo: r.motivo,
          evidencia: r.evidencia,
          montoDescontarCentavos: aCentavos(r.montoDescontar),
          estado: r.estado,
          semanaCorte: r.corte ? fechaISO(r.corte.periodoInicio) : null,
          creadoEn: r.creadoEn.toISOString(),
        })),
      });
    } catch (error) {
      next(error);
    }
  });

  // Errores de entrada con mensaje en español. El resto lo maneja la app (500 sin detalles).
  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    if (error instanceof ErrorEstadoPedido) return res.status(409).json({ ok: false, error: error.message });
    if (error instanceof ErrorFueraDeCobertura) return res.status(400).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasRestaurante };
