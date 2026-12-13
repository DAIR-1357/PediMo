// Pedidos del cliente desde la app: /api/cliente/cuenta/cotizar y /pedidos.
// El pedido nace POR_CONFIRMAR (efectivo) o PAGO_PENDIENTE (tarjeta). Cuando el negocio lo acepta pasa a PENDIENTE
// y desde ahí sigue el mismo camino que los que registra el negocio: Disponibles, tomar, recoger, entregar.
// Precios, envío y montos se calculan aquí con src/calculos/; lo que mande la app se ignora.

const { ErrorEntrada, ID_MAXIMO, leerId, leerTexto } = require("../entrada");
const { cargarParametros } = require("../configuracion");
const { calcularPedido } = require("../calculos/pedido");
const { calcularMontoComida } = require("../calculos/montoComida");
const { montosPedido, totalCliente } = require("../calculos/montosPedido");
const { precioVigente, sumarDescuento } = require("../calculos/promocion");
const { descuentoDelPedido, preciosGuardados, promocionesVigentes } = require("../promociones");
const { sinRepartidor } = require("../limites");
const { metrosAKm } = require("../calculos/distancia");
const { estadoLlegada } = require("../calculos/llegada");
const { ErrorFueraDeCobertura } = require("../calculos/tarifas");
const { aCentavos, aPesos, escalarEntero } = require("../calculos/dinero");
const { ESTADOS_EN_CURSO, generarClaveEntrega, sinSecretos } = require("../claveEntrega");
const { motivoSinEfectivo } = require("../efectivoCliente");
const { estaAbierto } = require("../horario");
const { diaMexico } = require("../semana");
const { urlImagen } = require("../imagenes");
const { ESTADOS_SIN_COBRO } = require("../pagos");
const { VISIBLE } = require("./catalogo");
const { registrarAvisos } = require("./avisosRepartidor");

const MAX_PRODUCTOS = 50;
const MAX_CANTIDAD = 100;
const MAX_ESPERANDO = 3; // Pedidos por pagar o por confirmar a la vez
const MAX_PROPINA_CENTAVOS = 20_000; // $200
const MONTO_MAXIMO_CENTAVOS = 9_999_999_999;
const ESTADOS_ESPERANDO = ["PAGO_PENDIENTE", "POR_CONFIRMAR"];
const CUENTA_BLOQUEADA = "Tu cuenta tiene un pedido sin pagar. Escríbenos a soporte para volver a pedir";
const METODOS = ["EFECTIVO", "TARJETA"];

const INCLUIR_DETALLE = {
  restaurante: { select: { id: true, nombre: true, direccion: true, latitud: true, longitud: true, logoId: true } },
  repartidor: { select: { nombre: true, tipoVehiculo: true, vehiculoColor: true, vehiculoMarca: true } },
  productos: { include: { producto: { select: { nombre: true } } }, orderBy: { id: "asc" } },
  pago: { select: { estado: true } },
};

/** Qué pasa con lo que pagó con tarjeta si el pedido no se entregó. null: no hubo cobro o el pedido sigue. */
function estadoDevolucion(p) {
  if (p.porResolver) return "EN_REVISION";
  if (p.causaCancelacion === "CLIENTE") return "NO_APLICA";
  if (!ESTADOS_SIN_COBRO.includes(p.estado)) return null;
  return { APROBADO: "EN_PROCESO", REEMBOLSADO: "DEVUELTA" }[p.pago?.estado] ?? null;
}

function leerOpcional(valor, nombre, maximo) {
  if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === "")) return null;
  return leerTexto(valor, nombre, maximo);
}

function leerEntero(valor, nombre) {
  if (!Number.isInteger(valor) || valor <= 0 || valor > ID_MAXIMO) throw new ErrorEntrada(`${nombre} no es válido`);
  return valor;
}

/** Opcional. Es completa para el repartidor. */
function leerPropina(valor = 0) {
  if (!Number.isInteger(valor) || valor < 0 || valor > MAX_PROPINA_CENTAVOS) throw new ErrorEntrada("La propina debe ser de $0 a $200");
  return valor;
}

function leerProductos(lista) {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorEntrada("Tu carrito está vacío");
  if (lista.length > MAX_PRODUCTOS) throw new ErrorEntrada(`Máximo ${MAX_PRODUCTOS} productos distintos por pedido`);
  const productos = lista.map((p) => {
    const { productoId, cantidad, notas } = p ?? {};
    leerEntero(productoId, "El producto");
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_CANTIDAD) {
      throw new ErrorEntrada(`La cantidad debe ser de 1 a ${MAX_CANTIDAD}`);
    }
    return { productoId, cantidad, notas: leerOpcional(notas, "las notas del producto", 140) };
  });
  if (new Set(productos.map((p) => p.productoId)).size !== productos.length) {
    throw new ErrorEntrada("Hay productos repetidos; usa la cantidad");
  }
  return productos;
}

function leerSolicitud(c) {
  return {
    restauranteId: leerEntero(c.restauranteId, "El negocio"),
    direccionId: leerEntero(c.direccionId, "La dirección"),
    productos: leerProductos(c.productos),
  };
}

/** Lo que ve el cliente de su pedido. La clave solo mientras el pedido está en camino a él. */
/** @param porLlegar true/false si el repartidor que lo lleva compartió su ubicación; null si no se sabe. */
function presentarPedidoCliente(p, porLlegar = null) {
  const montos = montosPedido(p);
  return {
    id: p.id,
    estado: p.estado,
    metodoPago: p.metodoPago,
    creadoEn: p.creadoEn.toISOString(),
    aceptadoEn: p.aceptadoEn?.toISOString() ?? null,
    listoEstimado: p.listoEstimado?.toISOString() ?? null,
    motivo: p.motivoRechazo ?? p.motivoCancelacion ?? null,
    devolucion: estadoDevolucion(p),
    sinRepartidor: sinRepartidor(p),
    negocio: {
      id: p.restaurante.id,
      nombre: p.restaurante.nombre,
      direccion: p.restaurante.direccion,
      logo: urlImagen(p.restaurante.logoId),
      ubicacion: p.restaurante.latitud === null ? null : { latitud: Number(p.restaurante.latitud), longitud: Number(p.restaurante.longitud) },
    },
    destino: {
      direccion: p.clienteDireccion,
      ubicacion: p.destinoLatitud === null ? null : { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) },
    },
    repartidor: p.repartidor
      ? { nombre: p.repartidor.nombre, vehiculo: [p.repartidor.vehiculoMarca, p.repartidor.vehiculoColor].filter(Boolean).join(" ") || null }
      : null,
    notas: p.notas,
    productos: p.productos.map((x) => ({
      productoId: x.productoId,
      nombre: x.producto.nombre,
      cantidad: x.cantidad,
      precioUnitarioCentavos: aCentavos(x.precioUnitario),
      precioListaCentavos: preciosGuardados(x).precioListaCentavos,
      notas: x.notas,
    })),
    montoComidaCentavos: montos.montoComidaCentavos, // ya con descuento
    descuentoCentavos: descuentoDelPedido(p),
    tarifaClienteCentavos: montos.tarifaClienteCentavos,
    cuotaServicioCentavos: montos.cuotaServicioCentavos,
    propinaCentavos: montos.propinaCentavos,
    totalCentavos: montos.totalClienteCentavos,
    porLlegar,
    ...(ESTADOS_EN_CURSO.includes(p.estado) ? { claveEntrega: p.claveEntrega } : {}),
  };
}

/**
 * @param opciones.rutas lo que devuelve crearRutas() (src/rutasMapa)
 * @param opciones.pagos procesador de tarjeta; null: solo efectivo
 * @param opciones.alCrear (pedido) => void, después de responder: avisos al negocio
 */
/** Punto del repartidor que lleva el pedido y cuánto le falta. Solo en RECOGIDO; si no, null. */
function ubicacionRepartidor(ubicaciones, p) {
  if (p.estado !== "RECOGIDO" || p.repartidorId === null) return null;
  const punto = ubicaciones.leer(p.repartidorId);
  if (!punto) return null;
  const destino = p.destinoLatitud === null ? null : { latitud: Number(p.destinoLatitud), longitud: Number(p.destinoLongitud) };
  return { punto, ...estadoLlegada(punto, destino) };
}

function registrarPedidosCliente(router, prisma, { ahora, rutas, pagos = null, tiempoReal, ubicaciones, enviarAviso = null, avisarCuenta }) {
  const presentarConLlegada = (p) => presentarPedidoCliente(p, ubicacionRepartidor(ubicaciones, p)?.porLlegar ?? null);

  /** Cotiza con la dirección guardada del cliente y el menú vigente. Lanza ErrorEntrada con el motivo para el cliente. */
  async function cotizar(clienteId, solicitud, instante) {
    const [restaurante, direccion] = await Promise.all([
      prisma.restaurante.findFirst({ where: { id: solicitud.restauranteId, ...VISIBLE } }),
      prisma.direccionCliente.findFirst({ where: { id: solicitud.direccionId, clienteId } }),
    ]);
    if (!restaurante) throw new ErrorEntrada("Este negocio no está disponible", 404);
    if (!direccion) throw new ErrorEntrada("Esa dirección ya no existe. Elige otra", 404);

    const menu = await prisma.productoMenu.findMany({
      where: { id: { in: solicitud.productos.map((p) => p.productoId) }, restauranteId: restaurante.id, activo: true },
      select: { id: true, precio: true, nombre: true },
    });
    const promociones = (await promocionesVigentes(prisma, [restaurante.id], instante)).get(restaurante.id) ?? [];
    const precios = new Map(menu.map((p) => [p.id, precioVigente({ productoId: p.id, precioCentavos: aCentavos(p.precio) }, promociones)]));
    const productos = solicitud.productos.map((p) => {
      const precio = precios.get(p.productoId);
      if (precio === undefined) {
        throw new ErrorEntrada("Uno de tus productos ya no está disponible. Revisa tu carrito", 409, { productoId: p.productoId });
      }
      return { ...p, ...precio };
    });
    const montoCentavos = calcularMontoComida(productos); // ya con descuento: de aquí salen la comisión del negocio y el corte
    const descuentoCentavos = sumarDescuento(productos);
    if (montoCentavos > MONTO_MAXIMO_CENTAVOS) throw new ErrorEntrada("El pedido es demasiado grande");

    const parametros = await cargarParametros(prisma, instante);
    const origen = { latitud: Number(restaurante.latitud), longitud: Number(restaurante.longitud) };
    const destino = { latitud: Number(direccion.latitud), longitud: Number(direccion.longitud) };
    const { metros } = await rutas.medir(origen, destino, escalarEntero(parametros.factorRuta, 2, "Factor de ruta"));
    const distanciaKm = metrosAKm(metros);
    let montos;
    try {
      montos = calcularPedido({
        ...parametros,
        comisionRestaurantePorcentaje: restaurante.comisionPorcentaje,
        montoComida: aPesos(montoCentavos),
        distanciaKm,
      });
    } catch (error) {
      if (error instanceof ErrorFueraDeCobertura) {
        throw new ErrorEntrada("Tu dirección está fuera de la zona de entrega de este negocio", 422);
      }
      throw error;
    }
    const cuotaServicioCentavos = aCentavos(parametros.cuotaServicio);
    // El mínimo cuenta los precios sin descuento: una promoción no obliga a pedir más.
    const faltaMinimoCentavos = Math.max(0, aCentavos(restaurante.pedidoMinimo) - montoCentavos - descuentoCentavos);
    return { restaurante, direccion, productos, montos, descuentoCentavos, cuotaServicioCentavos, faltaMinimoCentavos, distanciaKm, parametros, abierto: estaAbierto(restaurante, instante) };
  }

  const totalDe = ({ montos, cuotaServicioCentavos }, propinaCentavos) =>
    totalCliente({ montoComidaCentavos: montos.montoComida, tarifaClienteCentavos: montos.tarifaCliente, cuotaServicioCentavos, propinaCentavos });

  /** Por qué no puede pagar en efectivo, o null. En la transacción del pedido se vuelve a revisar. */
  const sinEfectivo = (cliente, clienteId, { montos, parametros }) =>
    motivoSinEfectivo(cliente, { clienteId, montoComidaCentavos: montos.montoComida, parametros });

  /** Sin propina: la elige el cliente y la app la suma. Al pedir se revisa el total que vio. */
  const presentarCotizacion = (cotizacion, motivo) => {
    const { montos, descuentoCentavos, distanciaKm, abierto, cuotaServicioCentavos, faltaMinimoCentavos } = cotizacion;
    return {
      abierto,
      distanciaKm,
      montoComidaCentavos: montos.montoComida,
      descuentoCentavos, // ya restado de montoComidaCentavos
      tarifaClienteCentavos: montos.tarifaCliente,
      cuotaServicioCentavos,
      totalCentavos: totalDe(cotizacion, 0),
      maxPropinaCentavos: MAX_PROPINA_CENTAVOS,
      faltaMinimoCentavos,
      tarjetaDisponible: pagos !== null,
      motivoSinEfectivo: motivo,
    };
  };

  registrarAvisos(router, prisma);

  router.post("/cotizar", async (req, res) => {
    const solicitud = leerSolicitud(req.body ?? {});
    const cotizacion = await cotizar(req.cliente.id, solicitud, ahora());
    res.json({ ok: true, cotizacion: presentarCotizacion(cotizacion, await sinEfectivo(prisma, req.cliente.id, cotizacion)) });
  });

  router.post("/pedidos", async (req, res) => {
    const c = req.body ?? {};
    const cliente = req.cliente;
    const solicitud = leerSolicitud(c);
    const idRegistro = leerTexto(c.idRegistro, "idRegistro", 100);
    const notas = leerOpcional(c.notas, "las notas", 300);
    const propinaCentavos = leerPropina(c.propinaCentavos);
    const metodoPago = c.metodoPago ?? "EFECTIVO";
    if (!METODOS.includes(metodoPago)) throw new ErrorEntrada("El método de pago debe ser efectivo o tarjeta");
    if (metodoPago === "TARJETA" && !pagos) throw new ErrorEntrada("Por ahora solo aceptamos efectivo", 409);

    const buscarRepetido = () => prisma.pedido.findFirst({ where: { idRegistro, clienteId: cliente.id }, include: INCLUIR_DETALLE });
    const previo = await buscarRepetido();
    if (previo) return res.json({ ok: true, repetido: true, pedido: presentarPedidoCliente(previo) });

    if (cliente.bloqueadoPorImpago) throw new ErrorEntrada(CUENTA_BLOQUEADA, 403);
    const instante = ahora();
    const cotizacion = await cotizar(cliente.id, solicitud, instante);
    if (!cotizacion.abierto) throw new ErrorEntrada("El negocio ya cerró. Intenta más tarde", 409);
    const { restaurante, direccion, productos, montos, distanciaKm, cuotaServicioCentavos, faltaMinimoCentavos } = cotizacion;
    if (faltaMinimoCentavos > 0) {
      throw new ErrorEntrada(`El pedido mínimo de este negocio es de $${aPesos(aCentavos(restaurante.pedidoMinimo))} en productos. Te faltan $${aPesos(faltaMinimoCentavos)}`, 409);
    }
    // Cambió un precio, el envío o la cuota después de que lo vio: se le muestra el nuevo antes de cobrarle.
    // Las versiones anteriores de la app no mandan el total.
    const total = totalDe(cotizacion, propinaCentavos);
    if (c.totalCentavos !== undefined && c.totalCentavos !== total) {
      throw new ErrorEntrada(`El total cambió: ahora es de $${aPesos(total)}. Revísalo y vuelve a pedir`, 409);
    }

    let pedido;
    try {
      pedido = await prisma.$transaction(async (tx) => {
        // Con la fila bloqueada: dos pedidos a la vez no rebasan los límites, y un impago recién marcado cuenta.
        const [actual] = await tx.$queryRaw`SELECT "bloqueadoPorImpago" FROM clientes WHERE id = ${cliente.id} FOR UPDATE`;
        if (actual.bloqueadoPorImpago) throw new ErrorEntrada(CUENTA_BLOQUEADA, 403);
        const esperando = await tx.pedido.count({ where: { clienteId: cliente.id, estado: { in: ESTADOS_ESPERANDO } } });
        if (esperando >= MAX_ESPERANDO) throw new ErrorEntrada(`Tienes ${esperando} pedidos esperando. Espera a que los confirmen`, 409);
        const motivo = metodoPago === "EFECTIVO" ? await sinEfectivo(tx, cliente.id, cotizacion) : null;
        if (motivo) throw new ErrorEntrada(motivo, 409);
        const creado = await tx.pedido.create({
          data: {
            idRegistro,
            origen: "APP",
            metodoPago,
            estado: metodoPago === "TARJETA" ? "PAGO_PENDIENTE" : "POR_CONFIRMAR",
            restauranteId: restaurante.id,
            clienteId: cliente.id,
            dia: diaMexico(instante),
            clienteNombre: cliente.nombre,
            clienteTelefono: cliente.telefono,
            clienteDireccion: [direccion.direccion, direccion.referencias].filter(Boolean).join(". "),
            destinoLatitud: direccion.latitud,
            destinoLongitud: direccion.longitud,
            notas,
            claveEntrega: generarClaveEntrega(),
            distanciaKm,
            montoComida: aPesos(montos.montoComida),
            tarifaCliente: aPesos(montos.tarifaCliente),
            pagoRepartidor: aPesos(montos.pagoRepartidor),
            comisionEnvio: aPesos(montos.comisionEnvio),
            comisionRestaurante: aPesos(montos.comisionRestaurante),
            cuotaServicio: aPesos(cuotaServicioCentavos),
            propina: aPesos(propinaCentavos),
            productos: {
              create: productos.map(({ productoId, cantidad, notas: notasProducto, precioCentavos, precioListaCentavos }) => ({
                productoId,
                cantidad,
                notas: notasProducto,
                precioUnitario: aPesos(precioCentavos),
                precioLista: precioListaCentavos === null ? null : aPesos(precioListaCentavos),
              })),
            },
          },
          include: INCLUIR_DETALLE,
        });
        await tx.auditoria.create({
          data: { entidad: "Pedido", entidadId: String(creado.id), accion: "REGISTRO APP", valorNuevo: sinSecretos(creado), usuario: `cliente:${cliente.id}` },
        });
        return creado;
      });
    } catch (error) {
      if (error.code !== "P2002") throw error;
      const ganador = await buscarRepetido();
      if (ganador) return res.json({ ok: true, repetido: true, pedido: presentarPedidoCliente(ganador) });
      throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
    }

    let urlPago = null;
    if (metodoPago === "TARJETA") {
      try {
        urlPago = await pagos.iniciar(pedido, instante);
      } catch (error) {
        console.error(`Cobro del pedido ${pedido.id}: ${error.message}`);
        await prisma.pedido.updateMany({
          where: { id: pedido.id, estado: "PAGO_PENDIENTE" },
          data: { estado: "CANCELADO", motivoCancelacion: "No se pudo iniciar el pago" },
        });
        throw new ErrorEntrada("No pudimos conectar con el pago con tarjeta. Intenta de nuevo o paga en efectivo", 503);
      }
    }

    res.status(201).json({ ok: true, repetido: false, pedido: presentarPedidoCliente(pedido), urlPago });
    tiempoReal.avisarPedido(pedido);
    if (pedido.estado === "POR_CONFIRMAR") {
      avisarCuenta(prisma, enviarAviso, { restauranteId: restaurante.id }, { titulo: "Pedido por aceptar", texto: `Pedido ${pedido.id} desde la app` }, { ahora: instante });
    }
  });

  router.get("/pedidos", async (req, res) => {
    const pedidos = await prisma.pedido.findMany({
      where: { clienteId: req.cliente.id },
      include: INCLUIR_DETALLE,
      orderBy: { id: "desc" },
      take: 50,
    });
    res.json({ ok: true, pedidos: pedidos.map(presentarConLlegada) });
  });

  async function buscarPropio(req) {
    const id = leerId(req.params.id, "del pedido");
    const p = await prisma.pedido.findFirst({ where: { id, clienteId: req.cliente.id }, include: INCLUIR_DETALLE });
    if (!p) throw new ErrorEntrada("Pedido no encontrado", 404);
    return p;
  }

  router.get("/pedidos/:id", async (req, res) => {
    res.json({ ok: true, pedido: presentarConLlegada(await buscarPropio(req)) });
  });

  // Dónde va el repartidor. Solo para el dueño del pedido y solo mientras lo lleva (RECOGIDO).
  router.get("/pedidos/:id/ubicacion", async (req, res) => {
    res.set("Cache-Control", "no-store");
    const u = ubicacionRepartidor(ubicaciones, await buscarPropio(req));
    if (!u) return res.json({ ok: true, ubicacion: null });
    const { latitud, longitud, precision, actualizadaEn } = u.punto;
    res.json({ ok: true, ubicacion: { latitud, longitud, precision, actualizadaEn: actualizadaEn.toISOString(), metros: u.metros, porLlegar: u.porLlegar } });
  });

  // Dónde pagar un pedido con tarjeta que sigue esperando el pago: otra tarjeta, otro teléfono o se perdió la respuesta.
  router.post("/pedidos/:id/pago", async (req, res) => {
    const p = await buscarPropio(req);
    if (p.estado !== "PAGO_PENDIENTE") throw new ErrorEntrada("Este pedido ya no está esperando el pago", 409);
    let urlPago = null;
    try {
      urlPago = pagos ? await pagos.urlDe(p.id) : null;
    } catch (error) {
      console.error(`Cobro del pedido ${p.id}: ${error.message}`);
    }
    if (!urlPago) throw new ErrorEntrada("No pudimos abrir el pago con tarjeta. Intenta de nuevo en un momento", 503);
    res.json({ ok: true, urlPago });
  });

  router.get("/pedidos/:id/eventos", async (req, res) => {
    const p = await buscarPropio(req);
    tiempoReal.conectar(res, [`pedido:${p.id}`]);
  });

  // Solo antes de que el negocio lo acepte. Si ya se pagó con tarjeta, se reembolsa.
  router.post("/pedidos/:id/cancelar", async (req, res) => {
    const { id } = await buscarPropio(req);
    const pedido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({
        where: { id, clienteId: req.cliente.id, estado: { in: ESTADOS_ESPERANDO } },
        data: { estado: "CANCELADO", motivoCancelacion: "Cancelado por el cliente" },
      });
      if (count === 0) throw new ErrorEntrada("El negocio ya aceptó tu pedido; ya no se puede cancelar desde la app", 409);
      await tx.auditoria.create({ data: { entidad: "Pedido", entidadId: String(id), accion: "CANCELADO POR CLIENTE", usuario: `cliente:${req.cliente.id}` } });
      return tx.pedido.findUnique({ where: { id }, include: INCLUIR_DETALLE });
    });
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    res.json({ ok: true, pedido: presentarPedidoCliente(pedido) });
    tiempoReal.avisarPedido(pedido);
  });
}

module.exports = { registrarPedidosCliente, presentarPedidoCliente, ubicacionRepartidor, INCLUIR_DETALLE, ESTADOS_ESPERANDO };
