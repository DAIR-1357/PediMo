// Favoritos, existencias y horario por producto, y quitar lo agotado de un pedido ya hecho.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { puedeEmpleado } = require("../../src/empleados");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { vencerPedidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const MINUTO = 60_000;

describe("favoritos, existencias y agotados, en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let pagos;
  let simulado;
  let fallaReembolso = false;
  let repartidor;
  let restaurante;
  let ana;
  let casa;
  let tacos;
  let agua;
  let numero = 0;
  const push = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
    const real = crearSimulado({ urlApp: "http://app" });
    simulado = {
      ...real,
      reembolsar: async (...args) => {
        if (fallaReembolso) throw new Error("sin conexión");
        return real.reembolsar(...args);
      },
    };
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    servidor = crearApp(prisma, { ahora: () => ahora, enviarAviso: async (a) => void push.push(a), rutas: crearRutas({ modo: "linea" }), pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    ahora = new Date("2026-12-14T18:00:00Z"); // lunes a mediodía en México
    push.length = 0;
    fallaReembolso = false;
    ({ repartidor, restaurante } = await crearPedidoEjemplo(prisma));
    await prisma.restaurante.update({
      where: { id: restaurante.id },
      data: { recibePedidosApp: true, abierto: true, aceptaRecoger: true, horario: { 1: [["09:00", "20:00"]] }, latitud: "17.666000", longitud: "-99.380000" },
    });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", latitud: 17.6795, longitud: -99.38 } });
    tacos = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Tacos", precio: "100.00" } });
    agua = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Agua", precio: "50.00" } });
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
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const comoAna = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
  const catalogo = async () => {
    const r = await (await fetch(`${base}/catalogo/negocios/${restaurante.id}`)).json();
    return r.negocio.secciones.flatMap((s) => s.productos);
  };

  /** $200 de tacos y $100 de agua: con $30 de envío y $5 de cuota, $335. */
  const DOS_Y_DOS = () => [{ productoId: tacos.id, cantidad: 2 }, { productoId: agua.id, cantidad: 2 }];
  const cuerpo = (extra) => ({ restauranteId: restaurante.id, direccionId: casa.id, productos: DOS_Y_DOS(), idRegistro: `fe-${++numero}`, ...extra });
  const solicitar = (extra = {}) => comoAna("POST", "/pedidos", cuerpo(extra));
  async function pedir(extra) {
    const r = await solicitar(extra);
    assert.equal(r.status, 201, JSON.stringify(r.datos));
    return r.datos.pedido.id;
  }
  const leerPago = (pedidoId) => prisma.pago.findUnique({ where: { pedidoId } });
  async function pedirPagado(extra) {
    const id = await pedir({ metodoPago: "TARJETA", ...extra });
    await pagos.confirmarPago(simulado.simular((await leerPago(id)).idPreferencia, true));
    return id;
  }
  const devuelto = async (id) => (await simulado.consultarPago((await leerPago(id)).idPago)).devueltoCentavos;
  const quedan = async (producto) => (await prisma.productoMenu.findUnique({ where: { id: producto.id } })).existencias;
  const ponerExistencias = (producto, existencias) => prisma.productoMenu.update({ where: { id: producto.id }, data: { existencias } });
  const renglon = async (pedidoId, producto) => (await prisma.pedidoProducto.findFirst({ where: { pedidoId, productoId: producto.id } })).id;
  const ver = async (id) => (await comoAna("GET", `/pedidos/${id}`)).datos.pedido;

  test("favoritos: se marcan y se quitan sin duplicar, y solo negocios que están en la app", async () => {
    assert.deepEqual((await comoAna("GET", "/favoritos")).datos.favoritos, []);
    assert.deepEqual((await comoAna("PUT", `/favoritos/${restaurante.id}`)).datos.favoritos, [restaurante.id]);
    assert.deepEqual((await comoAna("PUT", `/favoritos/${restaurante.id}`)).datos.favoritos, [restaurante.id]);
    assert.deepEqual((await comoAna("DELETE", `/favoritos/${restaurante.id}`)).datos.favoritos, []);
    assert.equal((await comoAna("DELETE", `/favoritos/${restaurante.id}`)).status, 200);
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: false } });
    assert.equal((await comoAna("PUT", `/favoritos/${restaurante.id}`)).status, 404);
    assert.equal((await comoAna("PUT", "/favoritos/abc")).status, 400);
  });

  describe("existencias", () => {
    test("el negocio las pone en Menú; en 0 el producto no se ve, y un empleado no las cambia", async () => {
      const r = await negocio("PATCH", `/productos/${tacos.id}`, { existencias: 3 });
      assert.equal(r.datos.producto.existencias, 3);
      for (const existencias of [-1, 1.5, "3", 10000]) assert.equal((await negocio("PATCH", `/productos/${tacos.id}`, { existencias })).status, 400);
      for (const body of [{ existencias: 3 }, { horario: null }]) assert.equal(puedeEmpleado({ method: "PATCH", path: `/productos/${tacos.id}`, body }), false);
      const enApp = await catalogo();
      assert.deepEqual(enApp.map((p) => [p.nombre, p.quedan]), [["Agua", null], ["Tacos", 3]]);
      await ponerExistencias(tacos, 50);
      assert.equal((await catalogo()).find((p) => p.nombre === "Tacos").quedan, null, "solo se dice si son pocos");
      await ponerExistencias(tacos, 0);
      assert.deepEqual((await catalogo()).map((p) => p.nombre), ["Agua"]);
      assert.match((await negocio("GET", "/productos")).datos.productos.find((p) => p.id === tacos.id).noVisible, /se terminaron/);
      assert.equal((await solicitar()).status, 409);
      assert.equal((await negocio("PATCH", `/productos/${tacos.id}`, { existencias: null })).datos.producto.existencias, null);
    });

    test("se descuentan al pedir, y no se puede pedir más de lo que queda aunque vaya en dos renglones", async () => {
      await ponerExistencias(tacos, 3);
      const grupo = await prisma.grupoOpciones.create({ data: { productoId: tacos.id, nombre: "Salsa", opciones: { create: [{ nombre: "Verde", precioExtra: "0" }] } }, include: { opciones: true } });
      const enDos = [{ productoId: tacos.id, cantidad: 2 }, { productoId: tacos.id, cantidad: 2, opciones: [grupo.opciones[0].id] }];
      const r = await solicitar({ productos: enDos });
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /Solo quedan 3 de Tacos/);
      assert.equal(await quedan(tacos), 3);
      await pedir({ productos: [{ ...enDos[0], cantidad: 1 }, enDos[1]] });
      assert.deepEqual([await quedan(tacos), await quedan(agua)], [0, null]);
    });

    test("dos clientes a la vez por el último: solo uno lo compra", async () => {
      await ponerExistencias(tacos, 1);
      const beto = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7474445566" } });
      const suya = await prisma.direccionCliente.create({ data: { clienteId: beto.id, etiqueta: "Casa", direccion: "Calle 6", latitud: 17.6795, longitud: -99.38 } });
      const productos = [{ productoId: tacos.id, cantidad: 1 }];
      const r = await Promise.all([
        solicitar({ productos }),
        llamar("CLIENTE", beto.id, "POST", "/cliente/cuenta/pedidos", cuerpo({ productos, direccionId: suya.id })),
      ]);
      assert.deepEqual(r.map((x) => x.status).sort(), [201, 409]);
      assert.equal(await quedan(tacos), 0);
    });

    test("regresan si se rechaza, si el cliente cancela gratis, si nadie responde o si no se paga", async () => {
      await ponerExistencias(tacos, 10);
      const rechazado = await pedir();
      await negocio("POST", `/pedidos/${rechazado}/rechazar`, { motivo: "Sin gas" });
      assert.equal(await quedan(tacos), 10);
      const cancelado = await pedir();
      assert.equal(await quedan(tacos), 8);
      await comoAna("POST", `/pedidos/${cancelado}/cancelar`, {});
      assert.equal((await comoAna("POST", `/pedidos/${cancelado}/cancelar`, {})).status, 409);
      assert.equal(await quedan(tacos), 10, "repetirlo no regresa de más");
      await pedir({ metodoPago: "TARJETA" });
      await prisma.pedido.updateMany({ where: { estado: "PAGO_PENDIENTE" }, data: { creadoEn: ahora } });
      const sinRespuesta = await pedir();
      await prisma.$executeRaw`UPDATE pedidos SET "actualizadoEn" = ${ahora} WHERE id = ${sinRespuesta}`;
      assert.equal(await quedan(tacos), 6);
      ahora = new Date(ahora.getTime() + 31 * MINUTO);
      await vencerPedidos(prisma, ahora, { pagos });
      assert.equal(await quedan(tacos), 10);
    });

    test("regresan si el negocio o el administrador lo cancelan antes de recogerlo; recogido o con cargo, no", async () => {
      await ponerExistencias(tacos, 10);
      const aceptar = (id) => negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 });
      const tomar = async (id) => assert.equal((await reparto("POST", `/pedidos/${id}/tomar`, {})).status, 200);
      const porNegocio = await pedir();
      await aceptar(porNegocio);
      await negocio("POST", `/pedidos/${porNegocio}/cancelar`, { motivo: "Sin gas" });
      assert.equal(await quedan(tacos), 10);

      const atorado = await pedirPagado();
      await aceptar(atorado);
      await tomar(atorado);
      assert.equal((await admin("POST", `/pedidos/${atorado}/destrabar`, { accion: "CANCELAR", motivo: "No contesta" })).status, 200);
      assert.equal(await quedan(tacos), 10);

      const conCargo = await pedirPagado();
      await aceptar(conCargo);
      const { cancelacionConCargo } = await ver(conCargo);
      assert.equal((await comoAna("POST", `/pedidos/${conCargo}/cancelar`, { cargoCentavos: cancelacionConCargo.cargoCentavos })).status, 200);
      assert.equal(await quedan(tacos), 8, "ya se estaba preparando");
    });

    test("si el negocio deja de llevar la cuenta, sigue sin límite", async () => {
      await ponerExistencias(tacos, 10);
      const id = await pedir();
      await ponerExistencias(tacos, null);
      await comoAna("POST", `/pedidos/${id}/cancelar`, {});
      assert.equal(await quedan(tacos), null);
    });
  });

  describe("horario por producto", () => {
    const ponerHorario = (horario) => negocio("PATCH", `/productos/${tacos.id}`, { horario });

    test("fuera de su horario no se pide, salvo programado para una hora en que sí se vende", async () => {
      assert.equal((await ponerHorario({ 1: [["15:00", "17:00"]] })).status, 200); // hoy, en la tarde
      const taco = (await catalogo()).find((p) => p.nombre === "Tacos");
      assert.deepEqual(taco.fueraDeHorario, { texto: "Hoy de 15:00 a 17:00", programable: true });
      const { cotizacion } = (await comoAna("POST", "/cotizar", cuerpo())).datos;
      assert.equal(cotizacion.avisoHorario, "Ahora no se vende: Tacos (hoy de 15:00 a 17:00)");
      assert.deepEqual(cotizacion.horasParaProgramar.map((h) => h.slice(11, 16)), ["21:00", "21:30", "22:00", "22:30"]);
      const r = await solicitar();
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /Tacos/);
      assert.equal((await solicitar({ programadoPara: "2026-12-14T20:00:00.000Z" })).status, 409);
      assert.equal((await solicitar({ programadoPara: "2026-12-14T21:00:00.000Z" })).status, 201);
    });

    test("hoy no se vende, y sin horario se vende siempre", async () => {
      await ponerHorario({ 2: [["08:00", "12:00"]] });
      assert.deepEqual((await catalogo()).find((p) => p.nombre === "Tacos").fueraDeHorario, { texto: "Hoy no se vende", programable: false });
      await ponerHorario(null);
      assert.equal((await catalogo()).find((p) => p.nombre === "Tacos").fueraDeHorario, null);
      assert.equal((await ponerHorario({ 1: [["8", "12"]] })).status, 400);
    });
  });

  describe("quitar lo agotado al aceptar", () => {
    const aceptarSin = async (id, producto) => negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20, quitar: [await renglon(id, producto)] });
    async function darSaldo(pesos) {
      const viejo = await prisma.pedido.findFirst({ where: { clienteId: null } });
      const reporte = await prisma.reporteSoporte.create({ data: { idRegistro: `s-${++numero}`, categoria: "PEDIDO", descripcion: "x", clienteId: ana.id, pedidoId: viejo.id, estado: "RESUELTO", respuesta: "x", resueltoEn: ahora } });
      await prisma.reembolso.create({ data: { reporteId: reporte.id, pedidoId: viejo.id, clienteId: ana.id, responsable: "PEDIMO", monto: pesos, montoSaldo: pesos, dia: new Date("2026-12-10"), creadoEn: ahora, hechoEn: ahora } });
    }
    const saldo = async () => (await comoAna("GET", "/perfil")).datos.perfil.saldoCentavos;

    test("en efectivo paga menos, y el repartidor y el corte salen de lo que se mandó", async () => {
      await ponerExistencias(agua, 5);
      const id = await pedir({ quitarAgotados: true });
      const enNegocio = (await negocio("GET", `/pedidos/${id}`)).datos.pedido;
      assert.equal(enNegocio.quitarAgotados, true);
      const r = await aceptarSin(id, agua);
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.deepEqual([r.datos.pedido.montoComidaCentavos, r.datos.pedido.comisionRestauranteCentavos, r.datos.pedido.totalClienteCentavos], [20000, 2000, 23500]);
      assert.deepEqual(r.datos.pedido.quitados, [{ nombre: "Agua", cantidad: 2, opciones: [] }]);
      const p = await ver(id);
      assert.deepEqual([p.totalCentavos, p.porPagarCentavos, p.productos.map((x) => x.nombre)], [23500, 23500, ["Tacos"]]);
      assert.deepEqual(p.quitados, { productos: [{ nombre: "Agua", cantidad: 2, opciones: [] }], diferenciaCentavos: 10000, aTarjetaCentavos: 0, aSaldoCentavos: 0, devuelto: true });
      assert.equal(await quedan(agua), 3, "lo agotado no regresa");
      const guardado = await prisma.pedido.findUnique({ where: { id } });
      assert.deepEqual([guardado.tarifaCliente, guardado.pagoRepartidor, guardado.comisionEnvio].map((m) => m.toFixed(2)), ["30.00", "27.00", "3.00"]);
      const [disponible] = (await reparto("GET", "/pedidos/disponibles")).datos.pedidos.filter((x) => x.id === id);
      assert.deepEqual([disponible.montoComidaCentavos, disponible.totalCobrarCentavos], [20000, 23500]);
    });

    test("solo si el cliente lo permitió, queda algo y es de ese pedido; si no, nada cambia", async () => {
      const sinPermiso = await pedir();
      const r = await aceptarSin(sinPermiso, agua);
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /Rechaza el pedido/);
      assert.equal((await prisma.pedido.findUnique({ where: { id: sinPermiso } })).estado, "POR_CONFIRMAR");
      assert.equal((await comoAna("POST", `/pedidos/${sinPermiso}/cancelar`, {})).status, 200);
      const id = await pedir({ quitarAgotados: true });
      const todos = (await prisma.pedidoProducto.findMany({ where: { pedidoId: id } })).map((p) => p.id);
      assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20, quitar: todos })).status, 409);
      assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20, quitar: [await renglon(sinPermiso, agua)] })).status, 409);
      assert.equal((await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20, quitar: "agua" })).status, 400);
      const p = await ver(id);
      assert.deepEqual([p.estado, p.totalCentavos, p.quitados], ["POR_CONFIRMAR", 33500, null]);
    });

    test("con tarjeta se devuelve la diferencia; si falla se reintenta, y no se devuelve dos veces", async () => {
      const id = await pedirPagado({ quitarAgotados: true });
      fallaReembolso = true;
      assert.equal((await aceptarSin(id, agua)).status, 200);
      assert.deepEqual([await devuelto(id), (await ver(id)).quitados.devuelto], [0, false]);
      const enPanel = (await admin("GET", "/pedidos?dia=2026-12-14")).datos.pedidos.find((p) => p.id === id);
      assert.equal(enPanel.quitados.devolucionPendiente, true);
      fallaReembolso = false;
      await pagos.reintentarReembolsos();
      await pagos.reintentarReembolsos();
      await pagos.devolverQuitado(id);
      assert.deepEqual([await devuelto(id), (await ver(id)).quitados.devuelto], [10000, true]);
    });

    test("cancelarlo después devuelve solo lo que falta", async () => {
      const completo = await pedirPagado({ quitarAgotados: true });
      await aceptarSin(completo, agua);
      await negocio("POST", `/pedidos/${completo}/cancelar`, { motivo: "Sin gas" });
      assert.deepEqual([await devuelto(completo), (await leerPago(completo)).estado], [33500, "REEMBOLSADO"]);

      // Con cargo: 50% de $200 y la cuota, $105. De los $235 que quedaban se devuelven $130.
      const conCargo = await pedirPagado({ quitarAgotados: true });
      await aceptarSin(conCargo, agua);
      assert.deepEqual((await ver(conCargo)).cancelacionConCargo, { cargoCentavos: 10500, devolucionCentavos: 13000 });
      await comoAna("POST", `/pedidos/${conCargo}/cancelar`, { cargoCentavos: 10500 });
      await pagos.reintentarReembolsos();
      assert.equal(await devuelto(conCargo), 33500 - 10500);
      assert.equal((await leerPago(conCargo)).montoDevuelto.toFixed(2), "130.00");
    });

    test("un reembolso por reporte se suma a lo ya devuelto y no pasa de lo que pagó", async () => {
      const id = await pedirPagado({ quitarAgotados: true });
      await aceptarSin(id, agua);
      await prisma.pedido.update({ where: { id }, data: { estado: "ENTREGADO", entregadoEn: ahora, repartidorId: repartidor.id } });
      const { datos } = await comoAna("POST", "/soporte", { idRegistro: "rep-1", categoria: "COBRO", descripcion: "Llegó mal", pedidoId: id });
      const resolver = (montoCentavos) => admin("POST", `/soporte/${datos.reporte.id}/resolver`, { respuesta: "Te devolvemos", reembolso: { montoCentavos, responsable: "PEDIMO" } });
      const deMas = await resolver(23501);
      assert.equal(deMas.status, 400, JSON.stringify(deMas.datos));
      const r = await resolver(23500);
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.deepEqual([await devuelto(id), await saldo()], [33500, 0]);
    });

    test("con cupón se conserva el descuento, y con saldo regresa lo que no cabe en la tarjeta", async () => {
      await prisma.cupon.create({ data: { codigo: "MENOS250", tipo: "MONTO", monto: "250.00", inicio: new Date("2026-12-01"), fin: new Date("2026-12-31"), usosTotales: 10, usosPorCliente: 5 } });
      const conCupon = await pedir({ quitarAgotados: true, cupon: "MENOS250" });
      assert.equal((await aceptarSin(conCupon, tacos)).status, 200);
      const p = await ver(conCupon);
      assert.deepEqual([p.descuentoCuponCentavos, p.totalCentavos], [13000, 500]); // $100 + $30 de envío; queda la cuota

      await darSaldo("325.00");
      const conSaldo = await pedirPagado({ quitarAgotados: true, usarSaldo: true });
      assert.deepEqual([(await leerPago(conSaldo)).monto.toFixed(2), await saldo()], ["10.00", 0]);
      assert.equal((await aceptarSin(conSaldo, agua)).status, 200);
      const { quitados, totalCentavos, saldoUsadoCentavos, porPagarCentavos } = await ver(conSaldo);
      assert.deepEqual([quitados.aTarjetaCentavos, quitados.aSaldoCentavos, totalCentavos, saldoUsadoCentavos, porPagarCentavos], [1000, 9000, 23500, 23500, 0]);
      assert.deepEqual([await devuelto(conSaldo), await saldo()], [1000, 9000]);
      // Cancelado sin cargo, regresa lo demás de su saldo y a la tarjeta nada más.
      await negocio("POST", `/pedidos/${conSaldo}/cancelar`, { motivo: "Sin gas" });
      assert.deepEqual([await devuelto(conSaldo), await saldo()], [1000, 32500]);
    });

    test("si se quitó el alcohol, ya no se pide identificación, y avisa al cliente", async () => {
      await prisma.parametros.updateMany({ data: { ventaAlcohol: true } });
      await prisma.restaurante.update({ where: { id: restaurante.id }, data: { alcoholAutorizado: true } });
      await prisma.productoMenu.update({ where: { id: agua.id }, data: { esAlcohol: true } });
      const id = await pedir({ quitarAgotados: true, mayorDeEdad: true });
      assert.equal((await aceptarSin(id, agua)).status, 200);
      assert.equal((await prisma.pedido.findUnique({ where: { id } })).requiereEdad, false);
      await prisma.parametros.updateMany({ data: { ventaAlcohol: false } });
    });
  });
});
