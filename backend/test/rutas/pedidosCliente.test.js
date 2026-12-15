// Pedidos desde la app del cliente: cotizar, pedir, el negocio acepta o rechaza, y el repartidor entrega como siempre.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { leerIne } = require("../../src/ine");
const { crearRutas } = require("../../src/rutasMapa");
const { vencerPedidos, MOTIVO_SIN_RESPUESTA, MOTIVO_SIN_PAGO } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

// Negocio en el centro; la casa a 0.01° al norte: 1,112 m en línea recta × 1.30 = 1,446 m → 1.45 km → tramo de $25.
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.676, longitud: -99.38 };
const LEJOS = { latitud: 17.766, longitud: -99.38 }; // 11 km × 1.3: fuera de cobertura

describe("pedidos de la app del cliente en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let negocio;
  let taco;
  let agua;
  let ana;
  let casa;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora, rutas: crearRutas({ modo: "linea" }) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z"); // lunes 12:00 en México
    await limpiarTablas(prisma);
    negocio = await prisma.restaurante.create({
      data: { nombre: "Fonda Atliaca", direccion: "Centro 1", contacto: "Doña Rosa", recibePedidosApp: true, abierto: true, ...NEGOCIO },
    });
    taco = await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: "Taco", precio: "125.50" } });
    agua = await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: "Agua", precio: "49.00" } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({
      data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", referencias: "Portón verde", ...CASA, predeterminada: true },
    });
  });

  async function llamar(ruta, { rol, id, cuerpo, metodo } = {}) {
    const r = await fetch(base + ruta, {
      method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
      headers: {
        ...(rol ? await autorizar(prisma, rol, id) : {}),
        ...(cuerpo === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }
  const comoAna = (ruta, opciones = {}) => llamar(`/cliente/cuenta${ruta}`, { rol: "CLIENTE", id: ana.id, ...opciones });
  const comoNegocio = (ruta, opciones = {}) => llamar(`/restaurante${ruta}`, { rol: "RESTAURANTE", id: negocio.id, ...opciones });

  /** Ejemplo del documento con la comida: 2 × $125.50 + $49 = $300. */
  const carrito = (cambios = {}) => ({
    restauranteId: negocio.id,
    direccionId: casa.id,
    productos: [{ productoId: taco.id, cantidad: 2, notas: "Sin cebolla" }, { productoId: agua.id, cantidad: 1 }],
    ...cambios,
  });
  const pedir = (cambios = {}) => comoAna("/pedidos", { cuerpo: { idRegistro: "app-1", notas: "Tocar fuerte", ...carrito(cambios) } });

  test("cotizar: comida, envío por distancia y total; los precios salen del menú", async () => {
    const r = await comoAna("/cotizar", { cuerpo: { ...carrito(), productos: [{ productoId: taco.id, cantidad: 2, precioCentavos: 1 }, { productoId: agua.id, cantidad: 1 }] } });
    assert.equal(r.status, 200, r.texto);
    assert.deepEqual(r.datos.cotizacion, {
      abierto: true, requiereEdad: false, horasParaProgramar: [], avisoHorario: null, distanciaKm: "1.45", montoComidaCentavos: 30000, descuentoCentavos: 0, tarifaClienteCentavos: 2500, cuotaServicioCentavos: 500, totalCentavos: 33000,
      descuentoCuponCentavos: 0, errorCupon: null, cargoPrioridadCentavos: 1000,
      maxPropinaCentavos: 20000, faltaMinimoCentavos: 0, tarjetaDisponible: false, saldoCentavos: 0, minimoTarjetaCentavos: 1000,
      cargoCancelacionPorcentaje: 50, motivoSinEfectivo: null,
    });
  });

  test("sin teléfono verificado puede cotizar, pero no pedir; la app sabe qué le falta", async () => {
    await prisma.cliente.update({ where: { id: ana.id }, data: { telefono: null } });
    assert.equal((await comoAna("/cotizar", { cuerpo: { ...carrito(), cupon: "NADA" } })).status, 200);
    const r = await pedir();
    assert.deepEqual([r.status, r.datos.faltaTelefono, /verifica tu teléfono/.test(r.datos.error)], [409, true, true]);
    assert.equal(await prisma.pedido.count(), 0);
    await prisma.cliente.update({ where: { id: ana.id }, data: { telefono: "7471112233" } });
    assert.equal((await pedir()).status, 201);
  });

  test("flujo completo: pide, el negocio acepta, el repartidor toma y entrega con la clave", async () => {
    const creado = await pedir();
    assert.equal(creado.status, 201, creado.texto);
    const { pedido } = creado.datos;
    assert.equal(pedido.estado, "POR_CONFIRMAR");
    assert.equal(pedido.metodoPago, "EFECTIVO");
    assert.equal(pedido.totalCentavos, 33000);
    assert.equal(pedido.claveEntrega, undefined, "la clave aparece hasta que el negocio acepta");
    assert.deepEqual(pedido.productos.map((p) => [p.nombre, p.cantidad, p.notas]), [["Taco", 2, "Sin cebolla"], ["Agua", 1, null]]);
    assert.equal(pedido.destino.direccion, "Calle 5. Portón verde");

    // Montos guardados: comisión del negocio 10% de la comida, repartidor 90% del envío con mínimo $15.
    const guardado = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.deepEqual(
      [guardado.origen, guardado.clienteId, guardado.clienteNombre, guardado.clienteTelefono, String(guardado.comisionRestaurante), String(guardado.pagoRepartidor), String(guardado.comisionEnvio)],
      ["APP", ana.id, "Ana López", "7471112233", "30", "22.5", "2.5"]
    );

    // El repartidor todavía no lo ve.
    const repartidor = await prisma.repartidor.create({
      data: { nombre: "Beto", telefono: "7470000009", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000001") },
    });
    const comoBeto = (ruta, opciones = {}) => llamar(`/repartidor${ruta}`, { rol: "REPARTIDOR", id: repartidor.id, ...opciones });
    assert.deepEqual((await comoBeto("/pedidos/disponibles")).datos.pedidos, []);

    // El negocio lo ve por aceptar, sin la clave.
    const delNegocio = await comoNegocio(`/pedidos/${pedido.id}`);
    assert.equal(delNegocio.datos.pedido.origen, "APP");
    assert.equal(delNegocio.datos.pedido.claveEntrega, undefined);
    assert.equal(delNegocio.datos.pedido.notas, "Tocar fuerte");
    const aceptado = await comoNegocio(`/pedidos/${pedido.id}/aceptar`, { cuerpo: { minutos: 20 } });
    assert.equal(aceptado.status, 200, aceptado.texto);
    assert.equal(aceptado.datos.pedido.estado, "PENDIENTE");
    assert.equal(aceptado.datos.pedido.listoEstimado, "2026-12-14T18:20:00.000Z");
    assert.equal((await comoNegocio(`/pedidos/${pedido.id}/aceptar`, { cuerpo: { minutos: 20 } })).status, 409);

    // Ahora el cliente ve su clave y el repartidor el pedido, sin datos personales.
    const conClave = await comoAna(`/pedidos/${pedido.id}`);
    assert.match(conClave.datos.pedido.claveEntrega, /^\d{4}$/);
    const disponibles = await comoBeto("/pedidos/disponibles");
    assert.equal(disponibles.datos.pedidos.length, 1);
    assert.equal(disponibles.datos.pedidos[0].metodoPago, "EFECTIVO");
    assert.ok(!disponibles.texto.includes("Ana López"));

    assert.equal((await comoBeto(`/pedidos/${pedido.id}/tomar`, { metodo: "POST" })).status, 200);
    const horaTelefono = "2026-12-14T18:30:00Z";
    const cambios = [
      { idCambio: "c-1", pedidoId: pedido.id, a: "RECOGIDO", horaTelefono },
      { idCambio: "c-2", pedidoId: pedido.id, a: "ENTREGADO", claveEntrega: conClave.datos.pedido.claveEntrega, horaTelefono },
    ];
    const sync = await comoBeto("/sincronizar", { cuerpo: { cambios } });
    assert.deepEqual(sync.datos.resultados.map((r) => r.resultado), ["APLICADO", "APLICADO"]);

    const final = await comoAna(`/pedidos/${pedido.id}`);
    assert.equal(final.datos.pedido.estado, "ENTREGADO");
    assert.equal(final.datos.pedido.repartidor.nombre, "Beto");
    assert.equal(final.datos.pedido.claveEntrega, undefined);
    assert.deepEqual((await comoAna("/pedidos")).datos.pedidos.map((p) => p.id), [pedido.id]);
  });

  test("repetir el idRegistro no duplica el pedido", async () => {
    const primero = await pedir();
    const segundo = await pedir();
    assert.equal(segundo.status, 200);
    assert.equal(segundo.datos.repetido, true);
    assert.equal(segundo.datos.pedido.id, primero.datos.pedido.id);
    assert.equal(await prisma.pedido.count(), 1);
  });

  test("negocio cerrado, fuera de cobertura, producto inactivo, tarjeta sin procesador y cliente bloqueado", async () => {
    await prisma.restaurante.update({ where: { id: negocio.id }, data: { abierto: false } });
    const cerrado = await pedir();
    assert.equal(cerrado.status, 409);
    assert.match(cerrado.datos.error, /cerró/);
    assert.equal((await comoAna("/cotizar", { cuerpo: carrito() })).datos.cotizacion.abierto, false);
    await prisma.restaurante.update({ where: { id: negocio.id }, data: { abierto: true } });

    const lejos = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Rancho", direccion: "Lejos", ...LEJOS } });
    const fuera = await comoAna("/cotizar", { cuerpo: carrito({ direccionId: lejos.id }) });
    assert.equal(fuera.status, 422);

    await prisma.productoMenu.update({ where: { id: agua.id }, data: { activo: false } });
    const inactivo = await pedir();
    assert.equal(inactivo.status, 409);
    assert.equal(inactivo.datos.productoId, agua.id);
    await prisma.productoMenu.update({ where: { id: agua.id }, data: { activo: true } });

    assert.equal((await pedir({ metodoPago: "TARJETA" })).status, 409);
    assert.equal((await pedir({ metodoPago: "CHEQUE" })).status, 400);

    await prisma.cliente.update({ where: { id: ana.id }, data: { bloqueadoPorImpago: true } });
    assert.equal((await pedir()).status, 403);
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("cada quien ve lo suyo: otro cliente no ve el pedido ni usa la dirección; otro negocio no lo acepta", async () => {
    const { datos } = await pedir();
    const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7470000002" } });
    const comoBeto = (ruta, opciones = {}) => llamar(`/cliente/cuenta${ruta}`, { rol: "CLIENTE", id: beto.id, ...opciones });
    assert.equal((await comoBeto(`/pedidos/${datos.pedido.id}`)).status, 404);
    assert.deepEqual((await comoBeto("/pedidos")).datos.pedidos, []);
    assert.equal((await comoBeto("/cotizar", { cuerpo: carrito() })).status, 404, "la dirección es de Ana");

    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "X", contacto: "Y" } });
    const ajeno = await llamar(`/restaurante/pedidos/${datos.pedido.id}/aceptar`, { rol: "RESTAURANTE", id: otro.id, cuerpo: { minutos: 10 } });
    assert.equal(ajeno.status, 404);
  });

  test("el negocio rechaza con motivo; el cliente cancela solo antes de que lo acepten", async () => {
    const primero = await pedir();
    const rechazo = await comoNegocio(`/pedidos/${primero.datos.pedido.id}/rechazar`, { cuerpo: { motivo: "Se acabó el pastor" } });
    assert.equal(rechazo.datos.pedido.estado, "RECHAZADO");
    assert.equal((await comoAna(`/pedidos/${primero.datos.pedido.id}`)).datos.pedido.motivo, "Se acabó el pastor");
    assert.equal((await comoNegocio(`/pedidos/${primero.datos.pedido.id}/rechazar`, { cuerpo: { motivo: "x" } })).status, 409);

    const segundo = await comoAna("/pedidos", { cuerpo: { idRegistro: "app-2", ...carrito() } });
    const cancelado = await comoAna(`/pedidos/${segundo.datos.pedido.id}/cancelar`, { metodo: "POST" });
    assert.equal(cancelado.datos.pedido.estado, "CANCELADO");

    const tercero = await comoAna("/pedidos", { cuerpo: { idRegistro: "app-3", ...carrito() } });
    await comoNegocio(`/pedidos/${tercero.datos.pedido.id}/aceptar`, { cuerpo: { minutos: 10 } });
    assert.equal((await comoAna(`/pedidos/${tercero.datos.pedido.id}/cancelar`, { metodo: "POST" })).status, 409);
  });

  test("máximo 3 pedidos esperando a la vez", async () => {
    // Con 2 entregados ya no es cliente nuevo: puede tener varios en efectivo.
    for (const n of [1, 2]) {
      const { datos } = await comoAna("/pedidos", { cuerpo: { idRegistro: `previo-${n}`, ...carrito() } });
      await prisma.pedido.update({ where: { id: datos.pedido.id }, data: { estado: "ENTREGADO" } });
    }
    for (const n of [1, 2, 3]) assert.equal((await comoAna("/pedidos", { cuerpo: { idRegistro: `m-${n}`, ...carrito() } })).status, 201);
    assert.equal((await comoAna("/pedidos", { cuerpo: { idRegistro: "m-4", ...carrito() } })).status, 409);
  });

  test("vencimientos: sin respuesta del negocio se rechaza; sin pago se cancela", async () => {
    const { datos } = await pedir();
    assert.deepEqual((await vencerPedidos(prisma, new Date(Date.now() + 5 * 60_000))).rechazados, [], "antes de 10 minutos no");
    const { rechazados } = await vencerPedidos(prisma, new Date(Date.now() + 11 * 60_000));
    assert.deepEqual(rechazados.map((p) => p.id), [datos.pedido.id]);
    const p = await prisma.pedido.findUnique({ where: { id: datos.pedido.id } });
    assert.deepEqual([p.estado, p.motivoRechazo], ["RECHAZADO", MOTIVO_SIN_RESPUESTA]);

    const porPagar = await prisma.pedido.update({ where: { id: datos.pedido.id }, data: { estado: "PAGO_PENDIENTE", metodoPago: "TARJETA" } });
    const { cancelados } = await vencerPedidos(prisma, new Date(porPagar.creadoEn.getTime() + 31 * 60_000));
    assert.deepEqual(cancelados.map((c) => [c.id, c.estado, c.motivoCancelacion]), [[porPagar.id, "CANCELADO", MOTIVO_SIN_PAGO]]);
  });

  test("los pedidos que registra el negocio no cambian", async () => {
    const r = await comoNegocio("/pedidos", {
      cuerpo: {
        idRegistro: "neg-1", dia: "2026-12-14", distanciaKm: "2.00",
        productos: [{ productoId: taco.id, cantidad: 2 }, { productoId: agua.id, cantidad: 1 }],
        clienteNombre: "Por teléfono", clienteTelefono: "7475550003", clienteDireccion: "Calle 2",
      },
    });
    assert.equal(r.status, 201, r.texto);
    assert.deepEqual([r.datos.pedido.estado, r.datos.pedido.origen, r.datos.pedido.metodoPago], ["PENDIENTE", "NEGOCIO", "EFECTIVO"]);
    assert.equal(r.datos.pedido.totalClienteCentavos, 33000);
  });
});
