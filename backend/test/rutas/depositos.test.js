// Pagar lo que debe el repartidor: comprobante con foto, ficha en tienda y límite de deuda.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { avisarPedidoNuevo } = require("../../src/avisos/pedidoNuevo");
const { limpiar } = require("../../src/limpieza");
const { crearPagos } = require("../../src/pagos");
const { crearMercadoPago } = require("../../src/pagos/mercadoPago");
const { crearSimulado } = require("../../src/pagos/simulado");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");
const { imagen } = require("../ayudantes/solicitudes");

const CLABE = "032180000118359719";
const TARJETA = "4111111111111111";

describe("pagar la deuda en pedimo_test", () => {
  let prisma, servidor, base, ahora, restaurante, repartidor, simulado, errores;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    const pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: (m) => errores.push(m) });
    servidor = crearApp(prisma, { ahora: () => ahora, pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    await prisma?.parametros.updateMany({ data: { topeDeudaRepartidor: "300" } });
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-16T18:00:00Z");
    errores = [];
    await limpiarTablas(prisma);
    await ponerTope("300");
    ({ restaurante, repartidor } = await crearPedidoEjemplo(prisma));
    await prisma.pedido.deleteMany();
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { disponibleHasta: new Date("2100-01-01") } });
  });

  const ponerTope = (topeDeudaRepartidor) => prisma.parametros.updateMany({ data: { topeDeudaRepartidor } });
  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(rol ? await autorizar(prisma, rol, id) : {}), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  /** Cada uno deja $3 de comisión por entregar. */
  const entregar = async (cuantos) => {
    for (let i = 0; i < cuantos; i++) await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO", dia: "2026-12-14" });
  };
  const pendiente = async () => (await reparto("GET", "/cuenta")).datos.pendienteCentavos;
  const comprobante = (datos) => ({ idRegistro: "d-1", metodo: "TRANSFERENCIA", montoCentavos: 900, folio: "abc 123", foto: imagen("comprobante"), ...datos });

  test("el administrador guarda la cuenta de Pedimo y el repartidor la ve con su concepto", async () => {
    const datos = { titular: "Pedimo", banco: "Banco Prueba", clabe: CLABE, tarjeta: "4111 1111 1111 1111" };
    assert.equal((await reparto("GET", "/depositos")).datos.datos, null);
    assert.equal((await admin("PUT", "/datos-deposito", { ...datos, clabe: "", tarjeta: "" })).status, 400);
    assert.equal((await admin("PUT", "/datos-deposito", { ...datos, tarjeta: "4111111111111112" })).status, 400);
    assert.equal((await admin("PUT", "/datos-deposito", datos)).status, 200);
    await admin("PUT", "/datos-deposito", datos); // igual: no cuenta como cambio
    const visto = (await reparto("GET", "/depositos")).datos;
    assert.deepEqual(visto.datos, { titular: "Pedimo", banco: "Banco Prueba", clabe: CLABE, tarjeta: TARJETA });
    assert.equal(visto.concepto, `PEDIMO-R${repartidor.id}`);
    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "DatosDeposito" } });
    assert.equal(auditoria.length, 1);
    assert.equal(JSON.stringify(auditoria).includes(CLABE), false);
  });

  test("un comprobante no cuenta hasta aprobarlo; aprobarlo dos veces cuenta una", async () => {
    await entregar(3);
    const enviado = await reparto("POST", "/depositos", comprobante());
    assert.deepEqual([enviado.status, enviado.datos.deposito.estado, enviado.datos.deposito.folio], [201, "PENDIENTE", "ABC123"]);
    assert.equal((await reparto("POST", "/depositos", comprobante())).status, 200); // reintento
    assert.equal(await pendiente(), 900);

    const [d] = (await admin("GET", "/depositos")).datos.pendientes;
    assert.deepEqual([d.repartidor.id, d.montoDeclaradoCentavos, d.fotos.length], [repartidor.id, 900, 1]);
    assert.equal((await admin("GET", `/fotos/${d.fotos[0].id}`)).datos.imagen, imagen("comprobante"));
    assert.equal((await reparto("GET", "/cuenta")).status, 200);

    const [a, b] = await Promise.all([admin("POST", `/depositos/${d.id}/aprobar`, {}), admin("POST", `/depositos/${d.id}/aprobar`, {})]);
    assert.deepEqual([a.status, b.status, [a.datos.repetido, b.datos.repetido].sort()], [200, 200, [false, true]]);
    assert.equal(await pendiente(), 0);
    const entregas = await prisma.entregaEfectivo.findMany();
    assert.deepEqual(entregas.map((e) => [e.metodo, e.montoEntregado.toFixed(2)]), [["TRANSFERENCIA", "9.00"]]);
    assert.equal((await admin("POST", `/depositos/${d.id}/rechazar`, { motivo: "x" })).status, 409);
  });

  test("el administrador corrige el monto; si llegó de más, Pedimo se lo queda a deber", async () => {
    await entregar(2);
    const { deposito } = (await reparto("POST", "/depositos", comprobante({ montoCentavos: 600 }))).datos;
    await admin("POST", `/depositos/${deposito.id}/aprobar`, { montoCentavos: 1000 });
    assert.equal(await pendiente(), -400);
    const [visto] = (await reparto("GET", "/depositos")).datos.depositos;
    assert.deepEqual([visto.estado, visto.montoDeclaradoCentavos, visto.montoAprobadoCentavos], ["APROBADO", 600, 1000]);
  });

  test("el mismo folio no cuenta dos veces, pero uno rechazado se puede corregir", async () => {
    const { deposito } = (await reparto("POST", "/depositos", comprobante())).datos;
    const otra = () => reparto("POST", "/depositos", comprobante({ idRegistro: `d-${Math.random()}`, folio: "ABC-123" }));
    assert.equal((await otra()).status, 409);
    assert.equal((await reparto("POST", "/depositos", comprobante({ idRegistro: "d-3", metodo: "DEPOSITO" }))).status, 201); // otro método
    assert.equal((await admin("POST", `/depositos/${deposito.id}/rechazar`, {})).status, 400);
    assert.equal((await admin("POST", `/depositos/${deposito.id}/rechazar`, { motivo: "No se lee" })).status, 200);
    assert.equal((await reparto("GET", "/depositos")).datos.depositos.find((d) => d.id === deposito.id).motivoRechazo, "No se lee");
    assert.equal((await otra()).status, 201);
  });

  test("datos incompletos y máximo de comprobantes en revisión", async () => {
    for (const mal of [{ foto: undefined }, { foto: "x" }, { folio: "1" }, { metodo: "FICHA" }, { montoCentavos: 0 }, { montoCentavos: 9.5 }, { montoCentavos: 1_000_001 }]) {
      assert.equal((await reparto("POST", "/depositos", comprobante(mal))).status, 400, JSON.stringify(mal));
    }
    for (let i = 0; i < 5; i++) assert.equal((await reparto("POST", "/depositos", comprobante({ idRegistro: `n-${i}`, folio: `folio${i}` }))).status, 201);
    assert.equal((await reparto("POST", "/depositos", comprobante({ idRegistro: "n-6", folio: "folio6" }))).status, 429);
  });

  test("ficha en tienda: se cuenta sola, una vez por pago, y su comisión va al reporte", async () => {
    await entregar(3);
    assert.equal((await reparto("POST", "/depositos/ficha", {})).status, 409); // $9: menos del mínimo
    await entregar(1);
    const { url, montoCentavos } = (await reparto("POST", "/depositos/ficha", {})).datos;
    assert.equal(montoCentavos, 1200);
    assert.equal((await reparto("POST", "/depositos/ficha", {})).datos.url, url); // la misma
    const idPago = simulado.simular(url.split("/").pop(), true);
    const aviso = () => llamar(null, null, "POST", "/pagos/webhook", { type: "payment", data: { id: idPago } });
    await Promise.all([aviso(), aviso()]);
    await aviso();
    assert.equal(await pendiente(), 0);
    assert.deepEqual((await prisma.entregaEfectivo.findMany()).map((e) => [e.metodo, e.idRegistro]), [["FICHA", `pago-${idPago}`]]);
    const reporte = (await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-16")).datos;
    assert.equal(reporte.comisionesProcesadorCentavos, 49); // 3.49% + IVA de $12
    assert.equal((await admin("GET", "/reportes?desde=2026-12-14&hasta=2026-12-15")).datos.comisionesProcesadorCentavos, 0);

    // La misma ficha pagada otra vez: el dinero llegó y queda a su favor.
    await llamar(null, null, "POST", "/pagos/webhook", { type: "payment", data: { id: simulado.simular(url.split("/").pop(), true) } });
    assert.equal(await pendiente(), -1200);
    assert.equal((await llamar(null, null, "POST", `/pagos/simulado/${url.split("/").pop()}`, { aprobado: false })).status, 200);
    assert.equal(await pendiente(), -1200);
  });

  test("al llegar al límite no toma en efectivo, sí con tarjeta; un comprobante sin revisar no lo desbloquea", async () => {
    await ponerTope("6");
    await entregar(1);
    const nuevo = (datos = {}) => crearPedido(prisma, { restauranteId: restaurante.id }).then((p) => prisma.pedido.update({ where: { id: p.id }, data: datos }));
    const efectivo = await nuevo();
    const anticipado = await nuevo({ pagadoAnticipado: true });
    const { id: clienteId } = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    const tarjeta = await nuevo({ metodoPago: "TARJETA", origen: "APP", clienteId, destinoLatitud: "17.5", destinoLongitud: "-99.3" });
    assert.deepEqual((await reparto("GET", "/cuenta")).datos.limite, { topeCentavos: 600, bloqueado: false, cerca: false });
    const bloqueados = async () => (await reparto("GET", "/pedidos/disponibles")).datos.pedidos.map((p) => p.bloqueadoPorDeuda);
    assert.deepEqual(await bloqueados(), [false, false, false]);

    await entregar(1); // $6: justo en el límite
    assert.equal((await reparto("GET", "/cuenta")).datos.limite.bloqueado, true);
    assert.deepEqual(await bloqueados(), [true, true, false]);
    const { deposito } = (await reparto("POST", "/depositos", comprobante({ montoCentavos: 600 }))).datos;
    for (const p of [efectivo, anticipado]) {
      const r = await reparto("POST", `/pedidos/${p.id}/tomar`, {});
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /Debes \$6\.00 a Pedimo y el límite es \$6\.00/);
    }
    assert.equal((await reparto("POST", `/pedidos/${tarjeta.id}/tomar`, {})).status, 200);
    await admin("POST", `/depositos/${deposito.id}/aprobar`, {});
    assert.equal((await reparto("POST", `/pedidos/${anticipado.id}/tomar`, {})).status, 200);
  });

  test("no avisa de pedidos en efectivo a quien llegó al límite", async () => {
    await ponerTope("3");
    await entregar(1);
    await reparto("GET", "/cuenta"); // crea su sesión
    await prisma.sesion.updateMany({ data: { origen: "APP", tokenPush: "tel-1" } });
    const enviados = [];
    const enviar = async (a) => void enviados.push(a.tokenPush);
    const pedido = await crearPedido(prisma, { restauranteId: restaurante.id });
    await avisarPedidoNuevo(prisma, enviar, { pedido, negocio: "Fonda", ahora });
    assert.equal(enviados.length, 0);
    await avisarPedidoNuevo(prisma, enviar, { pedido: { ...pedido, metodoPago: "TARJETA" }, negocio: "Fonda", ahora });
    assert.equal(enviados.length, 1);
  });

  test("la foto del comprobante se borra 90 días después de revisarlo; el folio se conserva", async () => {
    const { deposito } = (await reparto("POST", "/depositos", comprobante())).datos;
    const en = (dias) => new Date(ahora.getTime() + dias * 24 * 3600_000);
    await limpiar(prisma, en(200));
    assert.equal(await prisma.foto.count(), 1); // sin revisar no se borra
    await admin("POST", `/depositos/${deposito.id}/rechazar`, { motivo: "No llegó" });
    await limpiar(prisma, en(89));
    assert.equal(await prisma.foto.count(), 1);
    await limpiar(prisma, en(90));
    assert.deepEqual([await prisma.foto.count(), await prisma.depositoRepartidor.count()], [0, 1]);
  });

  test("ficha en Mercado Pago: solo tienda, 3 días y referencia propia", async () => {
    const llamadas = [];
    const consultar = async (url, opciones) => {
      llamadas.push({ url, cuerpo: opciones.body && JSON.parse(opciones.body) });
      const datos = url.includes("/v1/payments/") ? { id: 5, status: "approved", external_reference: "deuda-8", currency_id: "MXN", transaction_amount: 120.5 } : { id: "p-1", init_point: "https://mp/1" };
      return { ok: true, json: async () => datos };
    };
    const mp = crearMercadoPago({ token: "t", urlApi: "https://api", urlApp: "https://app" }, { consultar });
    assert.deepEqual(await mp.crearFicha({ deudaId: 8, totalCentavos: 12050, venceEn: new Date("2026-12-19T18:00:00Z") }), { idPreferencia: "p-1", url: "https://mp/1" });
    const { cuerpo } = llamadas[0];
    assert.deepEqual([cuerpo.external_reference, cuerpo.items[0].unit_price, cuerpo.date_of_expiration], ["deuda-8", 120.5, "2026-12-19T18:00:00.000Z"]);
    assert.equal(cuerpo.payment_methods.excluded_payment_types.some((t) => t.id === "ticket"), false);
    const pago = await mp.consultarPago("5");
    assert.deepEqual([pago.deudaId, pago.totalCentavos, pago.estado], [8, 12050, "APROBADO"]);
  });
});
