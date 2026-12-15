// Protecciones del efectivo: capital del repartidor, impago y cliente nuevo de la app.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearRutas } = require("../../src/rutasMapa");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const AHORA = new Date("2026-12-14T18:00:00Z");
const NEGOCIO = { latitud: "17.666000", longitud: "-99.380000" };
const CASA = { latitud: 17.676, longitud: -99.38 };

describe("protecciones del efectivo en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let restaurante;
  let repartidor;
  let pedido;
  let ana;
  let casa;
  let numero = 0;

  async function restaurarParametros() {
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
  }

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => AHORA, rutas: crearRutas({ modo: "linea" }) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) {
      await restaurarParametros();
      await prisma.$disconnect();
    }
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    await restaurarParametros();
    ({ restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma)); // capital de $500, pedido de $300
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: true, abierto: true, ...NEGOCIO } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", ...CASA } });
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const comoAna = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const tomar = (id) => reparto("POST", `/pedidos/${id}/tomar`);
  // Un pedido de la app siempre lleva cuenta y ubicación de entrega.
  const deAna = () => ({ clienteId: ana.id, origen: "APP", destinoLatitud: CASA.latitud, destinoLongitud: CASA.longitud });
  const otroPedido = async (datos = {}) => {
    const { id } = await crearPedido(prisma, { restauranteId: restaurante.id });
    return prisma.pedido.update({ where: { id }, data: datos });
  };

  // --- Capital ---

  test("con $500 toma un pedido de $300 y ya no otro de $300, pero sí uno con tarjeta o pagado por anticipado", async () => {
    const segundo = await otroPedido();
    const anticipado = await otroPedido({ pagadoAnticipado: true });
    const conTarjeta = await otroPedido({ ...deAna(), metodoPago: "TARJETA" });
    assert.equal((await tomar(pedido.id)).status, 200);

    const lista = (await reparto("GET", "/pedidos/disponibles")).datos.pedidos;
    assert.deepEqual(lista.map((p) => [p.id, p.alcanzaCapital]), [[segundo.id, false], [anticipado.id, true], [conTarjeta.id, true]]);

    const sinCapital = await tomar(segundo.id);
    assert.equal(sinCapital.status, 409);
    assert.match(sinCapital.datos.error, /te quedan \$200\.00 y los productos cuestan \$300\.00/);
    assert.equal((await prisma.pedido.findUnique({ where: { id: segundo.id } })).estado, "PENDIENTE");
    assert.equal((await tomar(conTarjeta.id)).status, 200);
  });

  test("dos tomas a la vez que juntas rebasan el capital: solo pasa una", async () => {
    const segundo = await otroPedido();
    const respuestas = await Promise.all([tomar(pedido.id), tomar(segundo.id)]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 409]);
    assert.equal(await prisma.pedido.count({ where: { repartidorId: repartidor.id } }), 1);
  });

  // --- Impago ---

  const asignarAna = (estado, datos = {}) =>
    prisma.pedido.update({ where: { id: pedido.id }, data: { estado, repartidorId: repartidor.id, ...deAna(), ...datos } });
  const cancelar = (cambios = {}) =>
    reparto("POST", "/sincronizar", { cambios: [{ idCambio: "c-1", pedidoId: pedido.id, a: "CANCELADO", motivo: "No salió", horaTelefono: AHORA.toISOString(), ...cambios }] });
  const bloqueada = async () => (await prisma.cliente.findUnique({ where: { id: ana.id } })).bloqueadoPorImpago;

  test("impago: bloquea al cliente una sola vez aunque la cola lo reenvíe, y el administrador lo desbloquea", async () => {
    await asignarAna("RECOGIDO");
    assert.equal((await cancelar({ causa: "IMPAGO" })).datos.resultados[0].resultado, "APLICADO");
    assert.equal((await cancelar({ causa: "IMPAGO" })).datos.resultados[0].repetido, true);
    assert.equal(await bloqueada(), true);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).impago, true);
    assert.equal(await prisma.auditoria.count({ where: { accion: "BLOQUEO_IMPAGO" } }), 1);

    const { clientes } = (await admin("GET", "/clientes/bloqueados")).datos;
    assert.equal(clientes.length, 1);
    assert.deepEqual(clientes[0].impagos, [
      { pedidoId: pedido.id, dia: "2026-11-25", totalCentavos: 33000, motivo: "No salió", ausente: false, restaurante: "Fonda Prueba", repartidor: "Repartidor Prueba" },
    ]);

    assert.equal((await admin("POST", `/clientes/${ana.id}/desbloquear`, {})).status, 400, "pide motivo");
    assert.equal((await admin("POST", `/clientes/${ana.id}/desbloquear`, { motivo: "Ya pagó" })).status, 200);
    assert.equal(await bloqueada(), false);
    assert.equal((await admin("POST", `/clientes/${ana.id}/desbloquear`, { motivo: "Ya pagó" })).status, 409);
    assert.equal((await admin("POST", "/clientes/999/desbloquear", { motivo: "x" })).status, 404);

    // El reenvío atrasado del mismo cambio no lo vuelve a bloquear.
    await cancelar({ causa: "IMPAGO" });
    assert.equal(await bloqueada(), false);
  });

  test("sin causa no bloquea: los teléfonos sin actualizar cancelan como antes", async () => {
    await asignarAna("RECOGIDO");
    assert.equal((await cancelar()).datos.resultados[0].resultado, "APLICADO");
    assert.equal(await bloqueada(), false);
  });

  test("impago solo en efectivo y ya recogido; una causa desconocida es un error", async () => {
    await asignarAna("ASIGNADO");
    const r = (await cancelar({ causa: "IMPAGO" })).datos.resultados[0];
    assert.deepEqual([r.resultado, r.pedido.estado], ["RECHAZADO", "ASIGNADO"]);
    await asignarAna("RECOGIDO", { metodoPago: "TARJETA" });
    assert.equal((await cancelar({ idCambio: "c-2", causa: "IMPAGO" })).datos.resultados[0].resultado, "RECHAZADO");
    assert.equal((await cancelar({ idCambio: "c-3", causa: "OTRA" })).datos.resultados[0].resultado, "ERROR");
    assert.equal(await bloqueada(), false);
  });

  test("impago de un pedido sin cuenta de la app: se marca y no hay a quién bloquear", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "RECOGIDO", repartidorId: repartidor.id } });
    assert.equal((await cancelar({ causa: "IMPAGO" })).datos.resultados[0].resultado, "APLICADO");
    assert.equal(await bloqueada(), false);
  });

  // --- Cliente nuevo ---

  async function carrito(precio, extra = {}) {
    numero += 1;
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: `Producto ${numero}`, precio } });
    return { restauranteId: restaurante.id, direccionId: casa.id, productos: [{ productoId: producto.id, cantidad: 1 }], idRegistro: `n-${numero}`, ...extra };
  }
  const entregados = async (cuantos) => {
    for (let i = 0; i < cuantos; i++) await otroPedido({ ...deAna(), estado: "ENTREGADO", repartidorId: repartidor.id });
  };

  test("cliente nuevo: $300 sí, $300.01 no; con 1 entregado tampoco y con 2 ya puede", async () => {
    const caro = await carrito("300.01");
    const cotizado = await comoAna("POST", "/cotizar", caro);
    assert.equal(cotizado.status, 200, "cotizar no falla: solo avisa");
    assert.match(cotizado.datos.cotizacion.motivoSinEfectivo, /hasta \$300 en productos/);
    assert.equal((await comoAna("POST", "/pedidos", caro)).status, 409);
    await entregados(1);
    assert.equal((await comoAna("POST", "/pedidos", caro)).status, 409);
    await entregados(1);
    assert.equal((await comoAna("POST", "/pedidos", caro)).status, 201);
  });

  test("cliente nuevo: dos pedidos en efectivo a la vez, solo entra uno", async () => {
    const [a, b] = [await carrito("300.00"), await carrito("50.00")];
    const respuestas = await Promise.all([comoAna("POST", "/pedidos", a), comoAna("POST", "/pedidos", b)]);
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [201, 409]);
    assert.match(respuestas.find((r) => r.status === 409).datos.error, /uno en efectivo a la vez/);
  });

  test("un pedido mayor al capital de todos los repartidores no se puede pagar en efectivo", async () => {
    await entregados(2);
    const grande = await carrito("500.01");
    const r = await comoAna("POST", "/pedidos", grande);
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /muy grande/);
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { capitalMaximo: "800.00" } });
    assert.equal((await comoAna("POST", "/pedidos", grande)).status, 201);
  });

  // --- Parámetros ---

  test("el administrador cambia el tope: queda historial, aplica al siguiente pedido y conserva lo demás", async () => {
    const antes = (await admin("GET", "/parametros")).datos.parametros;
    assert.deepEqual(antes, { minutosRespuestaNegocio: 10, minutosSinRepartidor: 20, minutosSinRecoger: 30, minutosSinEntregar: 60, diasSelfie: 0, ventaAlcohol: false, pedidosParaConfianza: 2, topeEfectivoNuevoCentavos: 30000, cuotaServicioCentavos: 500, cargoPrioridadCentavos: 1000, cargoCancelacionPorcentaje: 50, minutosEsperaCliente: 10, topeDeudaRepartidorCentavos: 30000, metaEntregas: 30, bonoMetaCentavos: 0, referidoEntregas: 20, referidoDias: 30, bonoReferidoCentavos: 0, compensacionPorcentaje: 0, cobrarIvaComision: false, ivaPorcentaje: "16.00", retencionIsrConRfc: "0.00", retencionIvaConRfc: "0.00", retencionIsrSinRfc: "0.00", retencionIvaSinRfc: "0.00" });
    const r = await admin("PATCH", "/parametros", { topeEfectivoNuevoCentavos: 10000 });
    assert.deepEqual(r.datos.parametros, { ...antes, topeEfectivoNuevoCentavos: 10000 });
    assert.equal((await admin("PATCH", "/parametros", { topeEfectivoNuevoCentavos: 10000 })).status, 200);

    const filas = await prisma.parametros.findMany({ orderBy: { id: "asc" } });
    assert.equal(filas.length, 2, "repetir el mismo valor no crea otra fila");
    assert.deepEqual(filas.map((p) => p.vigenteHasta === null), [false, true]);
    assert.equal(String(filas[1].comisionRestauranteDefault), "10");
    assert.equal((await comoAna("POST", "/pedidos", await carrito("100.01"))).status, 409);

    // Volver a correr la semilla no borra lo que cambió el administrador.
    await sembrar(prisma);
    assert.equal((await admin("GET", "/parametros")).datos.parametros.topeEfectivoNuevoCentavos, 10000);
  });

  test("parámetros fuera de rango: 400", async () => {
    for (const cuerpo of [{}, { topeEfectivoNuevoCentavos: -1 }, { topeEfectivoNuevoCentavos: 10.5 }, { pedidosParaConfianza: 21 }, { minutosRespuestaNegocio: 2 }, { minutosSinRepartidor: 9 }, { cargoCancelacionPorcentaje: 101 }, { topeDeudaRepartidorCentavos: -1 }, { metaEntregas: 0 }, { bonoMetaCentavos: 200_001 }, { referidoDias: 91 }]) {
      assert.equal((await admin("PATCH", "/parametros", cuerpo)).status, 400, JSON.stringify(cuerpo));
    }
  });
});
