// Rutas de la pantalla del restaurante: /api/restaurante/...
// Toda consulta filtra por req.restaurante.id; el restaurante nunca se toma del cuerpo ni de la URL.

const express = require("express");
const { identificarRestaurante } = require("../middleware/identificarRestaurante");
const { cargarParametros } = require("../configuracion");
const { generarClaveEntrega } = require("../claveEntrega");
const { cancelarPedido, ErrorEstadoPedido } = require("../estadosRestaurante");
const { DIAS_PLAZO, sumarDias, esLunes, lunesDelDia, razonDiaRechazado, semanaDeDescuento } = require("../semana");
const { calcularPedido } = require("../calculos/pedido");
const { calcularMontoComida } = require("../calculos/montoComida");
const { resumirPedidos, aplicarDescuentos, calcularCorte } = require("../calculos/corte");
const { ErrorFueraDeCobertura } = require("../calculos/tarifas");
const { aCentavos, aPesos, escalarEntero } = require("../calculos/dinero");

const ID_MAXIMO = 2147483647; // Int de PostgreSQL
const MAX_PRODUCTOS = 50;
const MAX_CANTIDAD = 100;
const MONTO_MAXIMO_CENTAVOS = 9_999_999_999; // Decimal(10,2)

const AVISO_ANTICIPADO = "la transferencia debe devolverse fuera del sistema";

const INCLUIR_PRODUCTOS = {
  productos: { include: { producto: { select: { nombre: true } } }, orderBy: { id: "asc" } },
};

class ErrorEntrada extends Error {
  constructor(mensaje, status = 400, datos = {}) {
    super(mensaje);
    this.status = status;
    this.datos = datos; // campos extra de la respuesta
  }
}

function fechaISO(fecha) {
  return fecha.toISOString().slice(0, 10);
}

function leerDia(texto) {
  if (typeof texto !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    throw new ErrorEntrada("El día debe tener formato AAAA-MM-DD");
  }
  const fecha = new Date(`${texto}T00:00:00.000Z`);
  if (Number.isNaN(fecha.getTime()) || fechaISO(fecha) !== texto) throw new ErrorEntrada(`Fecha inválida: ${texto}`);
  return fecha;
}

function leerIdPedido(texto) {
  if (!/^[1-9]\d{0,9}$/.test(texto) || Number(texto) > ID_MAXIMO) {
    throw new ErrorEntrada("El id del pedido debe ser un entero positivo");
  }
  return Number(texto);
}

function leerTexto(valor, nombre, maximo) {
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (texto === "") throw new ErrorEntrada(`Falta ${nombre}`);
  // PostgreSQL no acepta el carácter nulo en textos.
  if (texto.length > maximo || texto.includes("\0")) throw new ErrorEntrada(`Es inválido o muy largo: ${nombre}`);
  return texto;
}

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
    clienteTelefono: leerTexto(c.clienteTelefono, "el teléfono del cliente", 30),
    clienteDireccion: leerTexto(c.clienteDireccion, "la dirección del cliente", 300),
    pagadoAnticipado: c.pagadoAnticipado ?? false,
  };
}

/** Lista blanca de campos para el restaurante dueño. Nunca incluye claveEntrega. */
function presentarPedido(p) {
  const montoComidaCentavos = aCentavos(p.montoComida);
  const tarifaClienteCentavos = aCentavos(p.tarifaCliente);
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
    motivoCancelacion: p.motivoCancelacion,
    creadoEn: p.creadoEn.toISOString(),
    montoComidaCentavos,
    tarifaClienteCentavos,
    totalClienteCentavos: montoComidaCentavos + tarifaClienteCentavos,
    comisionRestauranteCentavos: aCentavos(p.comisionRestaurante),
    productos: p.productos.map((x) => ({
      productoId: x.productoId,
      nombre: x.producto.nombre,
      cantidad: x.cantidad,
      precioUnitarioCentavos: aCentavos(x.precioUnitario),
    })),
  };
}

const FECHA_LARGA = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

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
      `La semana del ${FECHA_LARGA.format(lunes)} ya tiene corte; no se pueden registrar pedidos ahí`,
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
  if (montoCentavos > MONTO_MAXIMO_CENTAVOS) throw new ErrorEntrada("El monto de la comida es demasiado alto");

  const montos = calcularPedido({
    ...(await cargarParametros(prisma)),
    comisionRestaurantePorcentaje: restaurante.comisionPorcentaje,
    montoComida: aPesos(montoCentavos),
    distanciaKm: registro.distanciaKm,
  });
  return { productos, montos };
}

async function guardarPedido(prisma, restauranteId, registro, { productos, montos }) {
  return prisma.$transaction(async (tx) => {
    const pedido = await tx.pedido.create({
      data: {
        ...registro,
        restauranteId,
        claveEntrega: generarClaveEntrega(),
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
        valorNuevo: JSON.parse(JSON.stringify({ ...pedido, claveEntrega: undefined })),
        usuario: `restaurante:${restauranteId}`,
      },
    });
    return pedido;
  });
}

/** Pedidos del restaurante entre dos días (incluidos), en el formato de calculos/corte.js. */
async function pedidosParaCorte(prisma, restauranteId, desde, hasta) {
  const pedidos = await prisma.pedido.findMany({
    where: { restauranteId, dia: { gte: desde, lte: hasta } },
    select: { id: true, estado: true, montoComida: true, comisionRestaurante: true },
  });
  return pedidos.map((p) => ({
    id: p.id,
    estado: p.estado,
    montoComidaCentavos: aCentavos(p.montoComida),
    comisionCentavos: aCentavos(p.comisionRestaurante),
  }));
}

/** Descuentos en centavos de los reclamos aprobados que tocan a una semana todavía sin corte. */
async function descuentosPendientes(prisma, restauranteId, lunes) {
  const [reclamos, cortes] = await Promise.all([
    prisma.reclamo.findMany({
      where: { estado: "APROBADO", corteId: null, pedido: { restauranteId } },
      select: { montoDescontar: true, creadoEn: true },
    }),
    prisma.corte.findMany({ where: { restauranteId }, select: { periodoInicio: true } }),
  ]);
  const lunesConCorte = cortes.map((c) => c.periodoInicio);
  return reclamos
    .filter((r) => semanaDeDescuento(r.creadoEn, lunesConCorte).getTime() === lunes.getTime())
    .map((r) => aCentavos(r.montoDescontar));
}

function crearRutasRestaurante(prisma, { ahora }) {
  const router = express.Router();
  router.use(identificarRestaurante(prisma));

  const buscarRegistro = (restauranteId, idRegistro) =>
    prisma.pedido.findFirst({ where: { idRegistro, restauranteId }, include: INCLUIR_PRODUCTOS });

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
        comisionRestauranteCentavos: montos.comisionRestaurante,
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
      const repetido = (pedido) => res.json({ ok: true, repetido: true, pedido: presentarPedido(pedido) });

      // Antes de validar el día y cotizar: un reintento debe responder igual aunque ya haya corte o cambie el menú.
      const previo = await buscarRegistro(restauranteId, registro.idRegistro);
      if (previo) return repetido(previo);

      await validarDia(prisma, restauranteId, registro.dia, ahora());
      const cotizacion = await cotizar(prisma, req.restaurante, registro);
      let pedido;
      try {
        pedido = await guardarPedido(prisma, restauranteId, registro, cotizacion);
      } catch (error) {
        if (error.code !== "P2002") throw error;
        // Otra petición con el mismo idRegistro ganó la carrera.
        const ganador = await buscarRegistro(restauranteId, registro.idRegistro);
        if (ganador) return repetido(ganador);
        throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
      }
      res.status(201).json({ ok: true, repetido: false, pedido: presentarPedido(pedido) });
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
      res.json({ ok: true, dia: fechaISO(dia), pedidos: pedidos.map(presentarPedido) });
    } catch (error) {
      next(error);
    }
  });

  // Único lugar donde se entrega claveEntrega: el restaurante se la dicta al cliente.
  router.get("/pedidos/:id", async (req, res, next) => {
    try {
      const pedido = await prisma.pedido.findFirst({
        where: { id: leerIdPedido(req.params.id), restauranteId: req.restaurante.id },
        include: INCLUIR_PRODUCTOS,
      });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      res.set("Cache-Control", "no-store");
      res.json({ ok: true, pedido: { ...presentarPedido(pedido), claveEntrega: pedido.claveEntrega } });
    } catch (error) {
      next(error);
    }
  });

  router.post("/pedidos/:id/cancelar", async (req, res, next) => {
    try {
      const pedidoId = leerIdPedido(req.params.id);
      const motivo = leerTexto(req.body?.motivo, "el motivo de la cancelación", 300);
      const restauranteId = req.restaurante.id;

      const pedido = await prisma.$transaction(async (tx) => {
        const cancelado = await cancelarPedido(tx, { pedidoId, restauranteId, motivo });
        return cancelado && tx.pedido.findUnique({ where: { id: pedidoId }, include: INCLUIR_PRODUCTOS });
      });
      if (!pedido) throw new ErrorEntrada("Pedido no encontrado", 404);
      res.json({
        ok: true,
        pedido: presentarPedido(pedido),
        ...(pedido.pagadoAnticipado ? { aviso: AVISO_ANTICIPADO } : {}),
      });
    } catch (error) {
      next(error);
    }
  });

  router.get("/ventas", async (req, res, next) => {
    try {
      const dia = leerDia(req.query.dia);
      const pedidos = await pedidosParaCorte(prisma, req.restaurante.id, dia, dia);
      res.json({ ok: true, dia: fechaISO(dia), ...resumirPedidos(pedidos) });
    } catch (error) {
      next(error);
    }
  });

  // Corte de la semana: el guardado si ya existe (sus montos no se recalculan); si no, un estimado.
  router.get("/corte", async (req, res, next) => {
    try {
      const inicio = leerDia(req.query.semana);
      if (!esLunes(inicio)) throw new ErrorEntrada("semana debe ser la fecha de un lunes");
      const restauranteId = req.restaurante.id;
      const fin = sumarDias(inicio, 6);

      const [corte, pedidos] = await Promise.all([
        prisma.corte.findUnique({ where: { restauranteId_periodoInicio: { restauranteId, periodoInicio: inicio } } }),
        pedidosParaCorte(prisma, restauranteId, inicio, fin),
      ]);
      // Corte.comisionTotal es la comisión antes de descuentos.
      const montos = corte
        ? { ...resumirPedidos(pedidos), ...aplicarDescuentos(aCentavos(corte.comisionTotal), aCentavos(corte.descuentos)) }
        : calcularCorte({ pedidos, descuentosCentavos: await descuentosPendientes(prisma, restauranteId, inicio) });

      res.json({
        ok: true,
        estimado: corte === null,
        estado: corte?.estado ?? null,
        fechaPago: corte?.fechaPago?.toISOString() ?? null,
        periodoInicio: fechaISO(inicio),
        periodoFin: fechaISO(fin),
        plazoPago: fechaISO(sumarDias(fin, DIAS_PLAZO)),
        ...montos,
      });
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
