// Pedidos del cliente desde la app: /api/cliente/cuenta/cotizar y /pedidos.
// El pedido nace POR_CONFIRMAR (efectivo) o PAGO_PENDIENTE (tarjeta). Cuando el negocio lo acepta pasa a PENDIENTE
// y desde ahí sigue el mismo camino que los que registra el negocio: Disponibles, tomar, recoger, entregar.
// El que el cliente recoge en el negocio (tipoEntrega RECOGER) no pasa por los repartidores: src/recoger.js.
// Precios, envío y montos se calculan aquí con src/calculos/; lo que mande la app se ignora.

const { ErrorEntrada, ID_MAXIMO, leerId, leerTelefono, leerTexto } = require("../entrada");
const { cargarParametros } = require("../configuracion");
const { calcularPedido, calcularPedidoRecoger } = require("../calculos/pedido");
const { calcularMontoComida } = require("../calculos/montoComida");
const { limiteCalificar } = require("../calculos/calificacion");
const { montosPedido, totalCliente } = require("../calculos/montosPedido");
const { precioVigente, sumarDescuento } = require("../calculos/promocion");
const { ErrorOpciones, elegirOpciones, sumarExtras } = require("../calculos/opciones");
const { INCLUIR_ELEGIDAS, INCLUIR_GRUPOS, presentarElegidas, presentarGrupos } = require("../opciones");
const { descuentoDelPedido, preciosGuardados, promocionesVigentes } = require("../promociones");
const { sinRepartidor } = require("../limites");
const { metrosAKm } = require("../calculos/distancia");
const { estadoLlegada } = require("../calculos/llegada");
const { MINIMO_TARJETA_CENTAVOS, saldoAplicable } = require("../calculos/saldo");
const { ErrorFueraDeCobertura } = require("../calculos/tarifas");
const { aCentavos, aPesos, escalarEntero } = require("../calculos/dinero");
const { ESTADOS_EN_CURSO, generarClaveEntrega, sinSecretos } = require("../claveEntrega");
const { cancelacionConCargo, cargoDe, desistio, sinConfirmar } = require("../desistir");
const { aplicarCupon } = require("../cupones");
const { motivoSinEfectivo } = require("../efectivoCliente");
const { apartarExistencias, exigirExistencias, regresarExistencias, seVendeA, textoHorario } = require("../existencias");
const { estaAbierto, horasParaProgramar } = require("../horario");
const { APARTADO, estaApartado } = require("../programados");
const { DIRECCION_RECOGER, esRecoger, limiteRecoger } = require("../recoger");
const { leerSaldo } = require("../saldoCliente");
const { diaMexico } = require("../semana");
const { urlImagen } = require("../imagenes");
const { ESTADOS_SIN_COBRO } = require("../pagos");
const { productosVisibles } = require("../productosApp");
const { VISIBLE } = require("./catalogo");
const { registrarAvisos } = require("./avisosRepartidor");
const { CUENTA_REPARTIDOR, pedidoNegocio } = require("../avisos/destinos");

const MAX_PRODUCTOS = 50;
const MAX_CANTIDAD = 100;
const MAX_OPCIONES = 100; // por renglón
const MAX_ESPERANDO = 3; // Pedidos por pagar o por confirmar a la vez
const MINUTOS_PARA_CONFIRMAR = 10; // la hora que eligió sigue sirviendo aunque tarde en pedir
const MAX_PROPINA_CENTAVOS = 20_000; // $200
const MONTO_MAXIMO_CENTAVOS = 9_999_999_999;
const ESTADOS_ESPERANDO = ["PAGO_PENDIENTE", "POR_CONFIRMAR"];
/** Por qué no puede pedir, o null. El motivo que escribió el administrador no se le muestra. */
function cuentaBloqueada({ bloqueadoPorImpago, motivoBloqueo }) {
  if (bloqueadoPorImpago) return "Tu cuenta tiene un pedido sin pagar o que no recibiste. Escríbenos a soporte para volver a pedir";
  return motivoBloqueo === null ? null : "Tu cuenta está bloqueada para pedir. Escríbenos a soporte";
}
const METODOS = ["EFECTIVO", "TARJETA"];
const TIPOS_ENTREGA = ["ENVIO", "RECOGER"];
const RECOGER_SIN_EFECTIVO = "Para recoger en el local se paga con tarjeta";

const INCLUIR_DETALLE = {
  restaurante: { select: { id: true, nombre: true, direccion: true, latitud: true, longitud: true, logoId: true } },
  repartidor: { select: { nombre: true, tipoVehiculo: true, vehiculoColor: true, vehiculoMarca: true } },
  productos: { include: { producto: { select: { nombre: true } }, ...INCLUIR_ELEGIDAS }, orderBy: { id: "asc" } },
  pago: { select: { estado: true, montoDevuelto: true, quitadoDevueltoEn: true } },
  cupon: { select: { codigo: true } },
  calificacion: { select: { negocio: true, entrega: true, comentario: true } },
};

/** Qué pasa con lo que pagó con tarjeta si el pedido no se entregó. null: no hubo cobro o el pedido sigue. */
function estadoDevolucion(p) {
  if (p.porResolver) return "EN_REVISION";
  if (p.causaCancelacion === "CLIENTE") return "NO_APLICA";
  if (desistio(p)) return p.pago?.montoDevuelto == null ? "PARTE_EN_PROCESO" : "PARTE_DEVUELTA";
  if (!ESTADOS_SIN_COBRO.includes(p.estado)) return null;
  return { APROBADO: "EN_PROCESO", REEMBOLSADO: "DEVUELTA" }[p.pago?.estado] ?? null;
}

/** Lo que el negocio quitó por agotado: los montos del pedido ya son sin eso. null: nada. */
function presentarQuitados(p) {
  if (p.quitados === null) return null;
  const { productos, diferenciaCentavos, aTarjetaCentavos, aSaldoCentavos } = p.quitados;
  return {
    productos: productos.map(({ nombre, cantidad, opciones }) => ({ nombre, cantidad, opciones })),
    diferenciaCentavos, aTarjetaCentavos, aSaldoCentavos,
    devuelto: aTarjetaCentavos === 0 || p.pago.quitadoDevueltoEn !== null,
  };
}

/** Lo que pagó por cancelarlo ya aceptado. null si no fue así. */
function cargoPagado(p) {
  if (!desistio(p)) return null;
  const { cargoCentavos, devolucionCentavos, aSaldoCentavos } = cargoDe(p);
  return { cargoCentavos, devolucionCentavos, aSaldoCentavos }; // aSaldo: la parte de la devolución que regresó a su saldo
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

/** Ids sin repetir y en orden: con ellos se sabe si dos renglones son iguales. */
function leerOpciones(lista = []) {
  if (!Array.isArray(lista) || lista.length > MAX_OPCIONES) throw new ErrorEntrada("Las opciones del producto no son válidas");
  lista.forEach((id) => leerEntero(id, "La opción"));
  if (new Set(lista).size !== lista.length) throw new ErrorEntrada("Hay opciones repetidas");
  return [...lista].sort((a, b) => a - b);
}

function leerProductos(lista) {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorEntrada("Tu carrito está vacío");
  if (lista.length > MAX_PRODUCTOS) throw new ErrorEntrada(`Máximo ${MAX_PRODUCTOS} productos distintos por pedido`);
  const productos = lista.map((p) => {
    const { productoId, cantidad, notas, opciones } = p ?? {};
    leerEntero(productoId, "El producto");
    if (!Number.isInteger(cantidad) || cantidad <= 0 || cantidad > MAX_CANTIDAD) {
      throw new ErrorEntrada(`La cantidad debe ser de 1 a ${MAX_CANTIDAD}`);
    }
    return { productoId, cantidad, notas: leerOpcional(notas, "las notas del producto", 140), opcionIds: leerOpciones(opciones) };
  });
  if (new Set(productos.map((p) => `${p.productoId}:${p.opcionIds}`)).size !== productos.length) {
    throw new ErrorEntrada("Hay productos repetidos; usa la cantidad");
  }
  return productos;
}

/** Código en mayúsculas, o null. Si no existe se dice al cotizar. */
function leerCupon(valor) {
  return leerOpcional(valor, "el cupón", 40)?.toUpperCase() ?? null;
}

function leerInterruptor(valor = false, nombre) {
  if (typeof valor !== "boolean") throw new ErrorEntrada(`${nombre} debe ser verdadero o falso`);
  return valor;
}

/** Hora de entrega elegida, o null: lo antes posible. Si se puede a esa hora se revisa con el horario. */
function leerProgramado(valor) {
  if (valor === undefined || valor === null) return null;
  const fecha = typeof valor === "string" && /^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(valor) ? new Date(valor) : null;
  if (fecha === null || Number.isNaN(fecha.getTime())) throw new ErrorEntrada("La hora de entrega no es válida");
  return fecha;
}

/** Quien lo recibe si no es el cliente, o null. */
function leerReceptor(valor) {
  if (valor === undefined || valor === null) return null;
  return {
    receptorNombre: leerTexto(valor.nombre, "el nombre de quien lo recibe", 80),
    receptorTelefono: leerTelefono(leerTexto(valor.telefono, "el teléfono de quien lo recibe", 30)),
  };
}

function leerSolicitud(c) {
  const tipoEntrega = c.tipoEntrega ?? "ENVIO";
  if (!TIPOS_ENTREGA.includes(tipoEntrega)) throw new ErrorEntrada(`tipoEntrega debe ser ${TIPOS_ENTREGA.join(" o ")}`);
  return {
    tipoEntrega,
    restauranteId: leerEntero(c.restauranteId, "El negocio"),
    direccionId: esRecoger({ tipoEntrega }) ? null : leerEntero(c.direccionId, "La dirección"),
    productos: leerProductos(c.productos),
    codigoCupon: leerCupon(c.cupon),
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
    calificacion: p.calificacion,
    calificarHasta: p.calificacion ? null : limiteCalificar(p)?.toISOString() ?? null,
    motivo: p.motivoRechazo ?? p.motivoCancelacion ?? null,
    devolucion: estadoDevolucion(p),
    cargo: cargoPagado(p),
    sinRepartidor: sinRepartidor(p),
    programadoPara: p.programadoPara?.toISOString() ?? null,
    apartado: estaApartado(p), // aceptado; se busca repartidor poco antes de su hora
    cancelable: ESTADOS_ESPERANDO.includes(p.estado) || estaApartado(p), // gratis
    cancelacionConCargo: cancelacionConCargo(p),
    ...(sinConfirmar(p) ? { sinConfirmar: true } : {}), // cancelar ahora no cobra el envío
    tipoEntrega: p.tipoEntrega,
    requiereEdad: p.requiereEdad, // lleva alcohol: le piden su identificación al recibirlo
    quitarAgotados: p.quitarAgotados, // lo que eligió por si algo se agota
    quitados: presentarQuitados(p),
    listoEn: (esRecoger(p) && p.listoEn?.toISOString()) || null, // en un envío es solo para el repartidor
    recogerAntesDe: limiteRecoger(p)?.toISOString() ?? null,
    esperaHasta: (p.estado === "RECOGIDO" && p.esperaHasta?.toISOString()) || null, // el repartidor está afuera
    receptor: p.receptorNombre === null ? null : { nombre: p.receptorNombre, telefono: p.receptorTelefono },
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
      opciones: presentarElegidas(x),
    })),
    montoComidaCentavos: montos.montoComidaCentavos, // ya con descuento
    descuentoCentavos: descuentoDelPedido(p),
    tarifaClienteCentavos: montos.tarifaClienteCentavos,
    cuotaServicioCentavos: montos.cuotaServicioCentavos,
    propinaCentavos: montos.propinaCentavos,
    cargoPrioridadCentavos: montos.cargoPrioridadCentavos,
    descuentoCuponCentavos: montos.descuentoCuponCentavos,
    cupon: p.cupon?.codigo ?? null,
    totalCentavos: montos.totalClienteCentavos,
    saldoUsadoCentavos: montos.saldoUsadoCentavos,
    porPagarCentavos: montos.porPagarCentavos, // el total menos su saldo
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

  const ofreceRecoger = (restaurante) => restaurante.aceptaRecoger && pagos !== null;

  /** Distancia y montos. Al recoger no hay envío: ni se mide la ruta. */
  async function calcularMontos({ restaurante, direccion, montoCentavos, parametros }) {
    const datos = { comisionRestaurantePorcentaje: restaurante.comisionPorcentaje, montoComida: aPesos(montoCentavos) };
    if (direccion === null) return { distanciaKm: "0.00", montos: calcularPedidoRecoger(datos) };
    const origen = { latitud: Number(restaurante.latitud), longitud: Number(restaurante.longitud) };
    const destino = { latitud: Number(direccion.latitud), longitud: Number(direccion.longitud) };
    const { metros } = await rutas.medir(origen, destino, escalarEntero(parametros.factorRuta, 2, "Factor de ruta"));
    const distanciaKm = metrosAKm(metros);
    try {
      return { distanciaKm, montos: calcularPedido({ ...parametros, ...datos, distanciaKm }) };
    } catch (error) {
      if (!(error instanceof ErrorFueraDeCobertura)) throw error;
      const recoger = ofreceRecoger(restaurante) ? ". Puedes pasar por tu pedido al local" : "";
      throw new ErrorEntrada(`Tu dirección está fuera de la zona de entrega de este negocio${recoger}`, 422);
    }
  }

  /** Cotiza con la dirección guardada del cliente, si se le lleva, y el menú vigente. Lanza ErrorEntrada con el motivo para el cliente. */
  async function cotizar(clienteId, solicitud, instante) {
    const [restaurante, direccion] = await Promise.all([
      prisma.restaurante.findFirst({ where: { id: solicitud.restauranteId, ...VISIBLE } }),
      solicitud.direccionId === null ? null : prisma.direccionCliente.findFirst({ where: { id: solicitud.direccionId, clienteId } }),
    ]);
    const recoge = esRecoger(solicitud);
    if (!restaurante) throw new ErrorEntrada("Este negocio no está disponible", 404);
    if (recoge && !ofreceRecoger(restaurante)) throw new ErrorEntrada("Este negocio no tiene pedidos para recoger. Elige que te lo llevemos", 409);
    if (!recoge && !direccion) throw new ErrorEntrada("Esa dirección ya no existe. Elige otra", 404);

    const parametros = await cargarParametros(prisma, instante);
    const menu = await prisma.productoMenu.findMany({
      where: { id: { in: solicitud.productos.map((p) => p.productoId) }, restauranteId: restaurante.id, ...productosVisibles(parametros) },
      include: INCLUIR_GRUPOS,
    });
    const promociones = (await promocionesVigentes(prisma, [restaurante.id], instante)).get(restaurante.id) ?? [];
    const porId = new Map(menu.map((p) => [p.id, p]));
    const horas = recoge ? [] : horasParaProgramar(restaurante, instante);
    const productos = solicitud.productos.map((p) => {
      const producto = porId.get(p.productoId);
      if (producto === undefined) {
        throw new ErrorEntrada("Uno de tus productos ya no está disponible. Revisa tu carrito", 409, { productoId: p.productoId });
      }
      const base = precioVigente({ productoId: producto.id, precioCentavos: aCentavos(producto.precio) }, promociones);
      try {
        const { opciones, extraCentavos } = elegirOpciones({ producto: producto.nombre, grupos: presentarGrupos(producto), opcionIds: p.opcionIds });
        return { ...p, opciones, ...sumarExtras(base, extraCentavos) };
      } catch (error) {
        if (error instanceof ErrorOpciones) throw new ErrorEntrada(error.message, 409, { productoId: p.productoId });
        throw error;
      }
    });
    exigirExistencias(menu, productos); // al pedir se vuelve a revisar, ya con los productos bloqueados
    const montoCentavos = calcularMontoComida(productos); // ya con descuento: de aquí salen la comisión del negocio y el corte
    const descuentoCentavos = sumarDescuento(productos);
    if (montoCentavos > MONTO_MAXIMO_CENTAVOS) throw new ErrorEntrada("El pedido es demasiado grande");

    const { distanciaKm, montos } = await calcularMontos({ restaurante, direccion, montoCentavos, parametros });
    const cuotaServicioCentavos = aCentavos(parametros.cuotaServicio);
    const datosCupon = solicitud.codigoCupon && {
      codigo: solicitud.codigoCupon, clienteId, montoComidaCentavos: montos.montoComida, promocionCentavos: descuentoCentavos, tarifaClienteCentavos: montos.tarifaCliente, instante,
    };
    const cupon = datosCupon && (await aplicarCupon(prisma, datosCupon));
    // El mínimo cuenta los precios sin descuento: una promoción no obliga a pedir más.
    const faltaMinimoCentavos = Math.max(0, aCentavos(restaurante.pedidoMinimo) - montoCentavos - descuentoCentavos);
    const seVendenA = (hora) => menu.every((p) => seVendeA(p, hora));
    const fuera = menu.filter((p) => !seVendeA(p, instante));
    return {
      recoge, restaurante, direccion, productos, montos, descuentoCentavos, cuotaServicioCentavos, faltaMinimoCentavos, distanciaKm, parametros, datosCupon, cupon,
      requiereEdad: menu.some((p) => p.esAlcohol),
      abierto: estaAbierto(restaurante, instante),
      horasParaProgramar: horas.filter(seVendenA),
      avisoHorario: fuera.length === 0 ? null : `Ahora no se vende: ${fuera.map((p) => `${p.nombre} (${textoHorario(p, instante).toLowerCase()})`).join(", ")}`,
      seVendenA,
    };
  }

  const totalDe = ({ montos, cuotaServicioCentavos, cupon }, { propinaCentavos = 0, cargoPrioridadCentavos = 0 } = {}) =>
    totalCliente({
      montoComidaCentavos: montos.montoComida,
      tarifaClienteCentavos: montos.tarifaCliente,
      cuotaServicioCentavos,
      propinaCentavos,
      cargoPrioridadCentavos,
      descuentoCuponCentavos: cupon?.descuentoCentavos ?? 0,
    });

  /** Por qué no puede pagar en efectivo, o null. En la transacción del pedido se vuelve a revisar. */
  const sinEfectivo = async (cliente, clienteId, { recoge, montos, parametros }) =>
    recoge ? RECOGER_SIN_EFECTIVO : motivoSinEfectivo(cliente, { clienteId, montoComidaCentavos: montos.montoComida, parametros });

  /** Sin propina ni prioridad: las elige el cliente y la app las suma. El cupón ya está restado. Al pedir se revisa el total que vio. */
  const presentarCotizacion = (cotizacion, motivo, saldoCentavos) => {
    const { montos, descuentoCentavos, distanciaKm, abierto, cuotaServicioCentavos, faltaMinimoCentavos, parametros, cupon } = cotizacion;
    return {
      abierto,
      requiereEdad: cotizacion.requiereEdad, // al pedir debe declarar que es mayor de edad
      horasParaProgramar: cotizacion.horasParaProgramar.map((h) => h.toISOString()), // hoy; vacío: no se puede
      avisoHorario: cotizacion.avisoHorario, // qué producto no se vende ahora: solo puede programarlo o quitarlo
      distanciaKm,
      montoComidaCentavos: montos.montoComida,
      descuentoCentavos, // ya restado de montoComidaCentavos
      tarifaClienteCentavos: montos.tarifaCliente,
      cuotaServicioCentavos,
      totalCentavos: totalDe(cotizacion),
      descuentoCuponCentavos: cupon?.descuentoCentavos ?? 0,
      errorCupon: cupon?.error ?? null,
      cargoPrioridadCentavos: cotizacion.recoge ? 0 : aCentavos(parametros.cargoPrioridad), // 0: no se ofrece
      maxPropinaCentavos: MAX_PROPINA_CENTAVOS,
      faltaMinimoCentavos,
      saldoCentavos, // el que tiene. La app calcula cuánto se usa, según el total y cómo paga (calculos/saldo.js)
      minimoTarjetaCentavos: MINIMO_TARJETA_CENTAVOS,
      tarjetaDisponible: pagos !== null,
      cargoCancelacionPorcentaje: parametros.cargoCancelacionPorcentaje, // de los productos; solo con tarjeta
      motivoSinEfectivo: motivo,
    };
  };

  registrarAvisos(router, prisma);

  router.post("/cotizar", async (req, res) => {
    const solicitud = leerSolicitud(req.body ?? {});
    const cotizacion = await cotizar(req.cliente.id, solicitud, ahora());
    const motivo = await sinEfectivo(prisma, req.cliente.id, cotizacion);
    res.json({ ok: true, cotizacion: presentarCotizacion(cotizacion, motivo, Math.max(0, await leerSaldo(prisma, req.cliente.id))) });
  });

  router.post("/pedidos", async (req, res) => {
    const c = req.body ?? {};
    const cliente = req.cliente;
    const solicitud = leerSolicitud(c);
    const idRegistro = leerTexto(c.idRegistro, "idRegistro", 100);
    const notas = leerOpcional(c.notas, "las notas", 300);
    const propinaCentavos = leerPropina(c.propinaCentavos);
    const conPrioridad = leerInterruptor(c.prioridad, "prioridad");
    const usarSaldo = leerInterruptor(c.usarSaldo, "usarSaldo"); // las versiones anteriores de la app no lo mandan
    const mayorDeEdad = leerInterruptor(c.mayorDeEdad, "mayorDeEdad");
    const quitarAgotados = leerInterruptor(c.quitarAgotados, "quitarAgotados"); // sin él, si algo se agota el negocio rechaza el pedido
    const programadoPara = leerProgramado(c.programadoPara);
    const receptor = leerReceptor(c.receptor);
    if (esRecoger(solicitud) && (propinaCentavos > 0 || conPrioridad || programadoPara !== null || receptor !== null)) {
      throw new ErrorEntrada("Al recoger en el local no hay propina, prioridad, hora de entrega ni otra persona que reciba");
    }
    const metodoPago = c.metodoPago ?? "EFECTIVO";
    if (!METODOS.includes(metodoPago)) throw new ErrorEntrada("El método de pago debe ser efectivo o tarjeta");
    if (metodoPago === "TARJETA" && !pagos) throw new ErrorEntrada("Por ahora solo aceptamos efectivo", 409);
    if (receptor !== null && metodoPago !== "TARJETA") throw new ErrorEntrada("Para que lo reciba otra persona, paga con tarjeta", 409);

    const buscarRepetido = () => prisma.pedido.findFirst({ where: { idRegistro, clienteId: cliente.id }, include: INCLUIR_DETALLE });
    const previo = await buscarRepetido();
    if (previo) return res.json({ ok: true, repetido: true, pedido: presentarPedidoCliente(previo) });

    if (cuentaBloqueada(cliente)) throw new ErrorEntrada(cuentaBloqueada(cliente), 403);
    if (cliente.telefono === null) throw new ErrorEntrada("Antes de pedir, verifica tu teléfono. El repartidor lo usa si no te encuentra", 409, { faltaTelefono: true });
    const instante = ahora();
    const cotizacion = await cotizar(cliente.id, solicitud, instante);
    // Un doble toque pudo guardarse mientras se cotizaba: se responde ese pedido, y no que su cupón ya se usó.
    const recien = await buscarRepetido();
    if (recien) return res.json({ ok: true, repetido: true, pedido: presentarPedidoCliente(recien) });
    if (cotizacion.requiereEdad && !mayorDeEdad) throw new ErrorEntrada("Tu pedido lleva alcohol. Confirma que eres mayor de 18 años", 409);
    if (programadoPara === null && !cotizacion.abierto) throw new ErrorEntrada("El negocio ya cerró. Intenta más tarde", 409);
    if (programadoPara === null && cotizacion.avisoHorario) throw new ErrorEntrada(`${cotizacion.avisoHorario}. Quítalo para pedir lo demás`, 409);
    const { recoge, restaurante, direccion, productos, montos, distanciaKm, cuotaServicioCentavos, faltaMinimoCentavos, parametros, datosCupon, cupon } = cotizacion;
    if (programadoPara !== null) {
      const horas = horasParaProgramar(restaurante, instante, { tolerancia: MINUTOS_PARA_CONFIRMAR });
      if (!horas.some((h) => h.getTime() === programadoPara.getTime())) throw new ErrorEntrada("Ya no se puede entregar a esa hora. Elige otra de hoy", 409);
      if (!cotizacion.seVendenA(programadoPara)) throw new ErrorEntrada("Uno de tus productos no se vende a esa hora. Elige otra", 409);
    }
    if (cupon?.error) throw new ErrorEntrada(`${cupon.error}. Quítalo para pedir sin él`, 409);
    const cargoPrioridadCentavos = conPrioridad ? aCentavos(parametros.cargoPrioridad) : 0;
    if (faltaMinimoCentavos > 0) {
      throw new ErrorEntrada(`El pedido mínimo de este negocio es de $${aPesos(aCentavos(restaurante.pedidoMinimo))} en productos. Te faltan $${aPesos(faltaMinimoCentavos)}`, 409);
    }
    // Cambió un precio, el envío o la cuota después de que lo vio: se le muestra el nuevo antes de cobrarle.
    // Las versiones anteriores de la app no mandan el total.
    const total = totalDe(cotizacion, { propinaCentavos, cargoPrioridadCentavos });
    const saldoPara = async (tx) => (usarSaldo ? saldoAplicable({ saldoCentavos: Math.max(0, await leerSaldo(tx, cliente.id)), totalCentavos: total, metodoPago }) : 0);
    const saldoUsadoCentavos = await saldoPara(prisma);
    const porPagar = total - saldoUsadoCentavos;
    if (c.totalCentavos !== undefined && c.totalCentavos !== porPagar) {
      throw new ErrorEntrada(`El total cambió: ahora es de $${aPesos(porPagar)}. Revísalo y vuelve a pedir`, 409);
    }

    if (metodoPago === "TARJETA" && total === 0) throw new ErrorEntrada("Con tu cupón no queda nada que cobrar. Elige efectivo", 409);

    let pedido;
    try {
      pedido = await prisma.$transaction(async (tx) => {
        // Con la fila bloqueada: dos pedidos a la vez no rebasan los límites, y un impago recién marcado cuenta.
        const [actual] = await tx.$queryRaw`SELECT "bloqueadoPorImpago", "motivoBloqueo", "eliminadaEn" FROM clientes WHERE id = ${cliente.id} FOR UPDATE`;
        if (actual.eliminadaEn !== null) throw new ErrorEntrada("Esta cuenta se eliminó", 403);
        if (cuentaBloqueada(actual)) throw new ErrorEntrada(cuentaBloqueada(actual), 403);
        // Un doble toque espera aquí al primero: se responde ese pedido, y no que su cupón ya se usó.
        if (await tx.pedido.findUnique({ where: { idRegistro }, select: { id: true } })) throw Object.assign(new Error("Repetido"), { code: "P2002" });
        const esperando = await tx.pedido.count({ where: { clienteId: cliente.id, estado: { in: ESTADOS_ESPERANDO } } });
        if (esperando >= MAX_ESPERANDO) throw new ErrorEntrada(`Tienes ${esperando} pedidos esperando. Espera a que los confirmen`, 409);
        const motivo = metodoPago === "EFECTIVO" ? await sinEfectivo(tx, cliente.id, cotizacion) : null;
        if (motivo) throw new ErrorEntrada(motivo, 409);
        if ((await saldoPara(tx)) !== saldoUsadoCentavos) throw new ErrorEntrada("Tu saldo cambió. Revisa el total y vuelve a pedir", 409);
        if (datosCupon) {
          const actualizado = await aplicarCupon(tx, datosCupon, { bloquear: true });
          if (actualizado.id !== cupon.id || actualizado.descuentoCentavos !== cupon.descuentoCentavos) {
            throw new ErrorEntrada(`${actualizado.error ?? "El cupón cambió"}. Quítalo para pedir sin él`, 409);
          }
        }
        const creado = await tx.pedido.create({
          data: {
            idRegistro,
            origen: "APP",
            metodoPago,
            estado: metodoPago === "TARJETA" ? "PAGO_PENDIENTE" : "POR_CONFIRMAR",
            restauranteId: restaurante.id,
            clienteId: cliente.id,
            dia: diaMexico(instante), // los programados también son para hoy
            programadoPara,
            clienteNombre: cliente.nombre,
            clienteTelefono: cliente.telefono,
            tipoEntrega: solicitud.tipoEntrega,
            clienteDireccion: recoge ? DIRECCION_RECOGER : [direccion.direccion, direccion.referencias].filter(Boolean).join(". "),
            destinoLatitud: direccion?.latitud ?? null,
            destinoLongitud: direccion?.longitud ?? null,
            ...receptor,
            notas,
            requiereEdad: cotizacion.requiereEdad,
            quitarAgotados,
            claveEntrega: generarClaveEntrega(),
            distanciaKm,
            montoComida: aPesos(montos.montoComida),
            tarifaCliente: aPesos(montos.tarifaCliente),
            pagoRepartidor: aPesos(montos.pagoRepartidor),
            comisionEnvio: aPesos(montos.comisionEnvio),
            comisionRestaurante: aPesos(montos.comisionRestaurante),
            cuotaServicio: aPesos(cuotaServicioCentavos),
            propina: aPesos(propinaCentavos),
            cargoPrioridad: aPesos(cargoPrioridadCentavos),
            saldoUsado: aPesos(saldoUsadoCentavos),
            porcentajeCancelacion: metodoPago === "TARJETA" ? parametros.cargoCancelacionPorcentaje : null,
            cuponId: cupon?.id ?? null,
            descuentoCupon: aPesos(cupon?.descuentoCentavos ?? 0),
            productos: {
              create: productos.map(({ productoId, cantidad, notas: notasProducto, precioCentavos, precioListaCentavos, opciones }) => ({
                productoId,
                cantidad,
                notas: notasProducto,
                precioUnitario: aPesos(precioCentavos),
                precioLista: precioListaCentavos === null ? null : aPesos(precioListaCentavos),
                opciones: { create: opciones.map(({ precioExtraCentavos, ...o }) => ({ ...o, precioExtra: aPesos(precioExtraCentavos) })) },
              })),
            },
          },
          include: INCLUIR_DETALLE,
        });
        await apartarExistencias(tx, creado.productos);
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
        await prisma.$transaction(async (tx) => {
          const { count } = await tx.pedido.updateMany({
            where: { id: pedido.id, estado: "PAGO_PENDIENTE" },
            data: { estado: "CANCELADO", motivoCancelacion: "No se pudo iniciar el pago" },
          });
          if (count > 0) await regresarExistencias(tx, pedido.id);
        });
        throw new ErrorEntrada("No pudimos conectar con el pago con tarjeta. Intenta de nuevo o paga en efectivo", 503);
      }
    }

    res.status(201).json({ ok: true, repetido: false, pedido: presentarPedidoCliente(pedido), urlPago });
    tiempoReal.avisarPedido(pedido);
    if (pedido.estado === "POR_CONFIRMAR") {
      avisarCuenta(prisma, enviarAviso, { restauranteId: restaurante.id }, { titulo: "Pedido por aceptar", texto: `Pedido ${pedido.id} desde la app`, ...pedidoNegocio(pedido.id) }, { ahora: instante });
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

  /**
   * Con tarjeta y ya aceptado (src/desistir.js). Con la fila bloqueada: un repartidor puede tomarlo o recogerlo a la vez.
   * @param cargoCentavos el que aceptó el cliente. Si ya es otro, no se cancela y se le dice el nuevo
   */
  async function cancelarConCargo(tx, { id, clienteId, cargoCentavos }) {
    await tx.$queryRaw`SELECT id FROM pedidos WHERE id = ${id} FOR UPDATE`;
    const p = await tx.pedido.findUnique({ where: { id }, include: INCLUIR_DETALLE });
    if (desistio(p)) return p; // dos toques a la vez
    const cargo = pagos === null ? null : cancelacionConCargo(p);
    if (cargo === null) throw new ErrorEntrada("Tu pedido avanzó y ya no se puede cancelar desde la app", 409);
    if (cargo.cargoCentavos !== cargoCentavos) {
      throw new ErrorEntrada(`El cargo cambió: ahora es de $${aPesos(cargo.cargoCentavos)}. Revísalo antes de cancelar`, 409);
    }
    const cancelado = await tx.pedido.update({
      where: { id },
      data: { estado: "CANCELADO", motivoCancelacion: "Cancelado por el cliente", causaCancelacion: "DESISTIO", confirmarAntesDe: null, ...(sinConfirmar(p) ? { repartidorId: null } : {}) },
      include: INCLUIR_DETALLE,
    });
    await tx.auditoria.create({
      data: { entidad: "Pedido", entidadId: String(id), accion: "CANCELADO CON CARGO", valorAnterior: { estado: p.estado }, valorNuevo: cargo, usuario: `cliente:${clienteId}` },
    });
    return cancelado;
  }

  // Gratis antes de que el negocio lo acepte o, si es programado, hasta que se ofrece a los repartidores. Después, solo con tarjeta
  // y con cargo: la app manda cargoCentavos. Sin él (versiones anteriores) nunca se cobra. Lo que toque devolver se reembolsa.
  router.post("/pedidos/:id/cancelar", async (req, res) => {
    const anterior = await buscarPropio(req);
    const { id } = anterior;
    const { cargoCentavos } = req.body ?? {};
    if (cargoCentavos !== undefined && (!Number.isInteger(cargoCentavos) || cargoCentavos < 0)) throw new ErrorEntrada("El cargo no es válido");
    if (cargoCentavos !== undefined && desistio(anterior)) return res.json({ ok: true, pedido: presentarPedidoCliente(anterior) }); // repitió el toque
    const pedido = await prisma.$transaction(async (tx) => {
      const { count } = await tx.pedido.updateMany({
        where: { id, clienteId: req.cliente.id, OR: [{ estado: { in: ESTADOS_ESPERANDO } }, APARTADO] },
        data: { estado: "CANCELADO", motivoCancelacion: "Cancelado por el cliente" },
      });
      if (count === 0 && cargoCentavos !== undefined) return cancelarConCargo(tx, { id, clienteId: req.cliente.id, cargoCentavos });
      if (count === 0 && anterior.programadoPara) throw new ErrorEntrada("El negocio ya prepara tu pedido; ya no se puede cancelar desde la app", 409);
      if (count === 0 && cancelacionConCargo(anterior)) throw new ErrorEntrada("El negocio ya aceptó tu pedido; ya no se puede cancelar gratis", 409);
      if (count === 0) throw new ErrorEntrada("El negocio ya aceptó tu pedido; ya no se puede cancelar desde la app", 409);
      await regresarExistencias(tx, id);
      await tx.auditoria.create({ data: { entidad: "Pedido", entidadId: String(id), accion: "CANCELADO POR CLIENTE", usuario: `cliente:${req.cliente.id}` } });
      return tx.pedido.findUnique({ where: { id }, include: INCLUIR_DETALLE });
    });
    if (pagos && pedido.metodoPago === "TARJETA") await pagos.reembolsarPedido(pedido.id);
    res.json({ ok: true, pedido: presentarPedidoCliente(desistio(pedido) ? await buscarPropio(req) : pedido) });
    // También a quien se le había asignado en automático y no confirmó.
    const repartidorId = pedido.repartidorId ?? anterior.repartidorId;
    tiempoReal.avisarPedido({ ...pedido, repartidorId }, { disponibles: desistio(pedido) });
    if (desistio(pedido) && repartidorId !== null) {
      const texto = `Lo canceló el cliente: ya no vayas${pedido.repartidorId === null ? "" : ". Te pagamos tu envío"}`;
      avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: `Se canceló el pedido ${id}`, texto, ...CUENTA_REPARTIDOR }, { ahora: ahora() });
    }
    if (pedido.aceptadoEn) {
      avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restauranteId }, { titulo: `Se canceló el pedido ${id}`, texto: desistio(pedido) ? "Lo canceló el cliente. Ya no lo prepares: cobras tu parte en el corte" : "Lo canceló el cliente. Ya no lo prepares", ...pedidoNegocio(id) }, { ahora: ahora() });
    }
  });
}

module.exports = { registrarPedidosCliente, presentarPedidoCliente, ubicacionRepartidor, INCLUIR_DETALLE, ESTADOS_ESPERANDO };
