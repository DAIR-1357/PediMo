// Pedidos que nadie acepta: el negocio que no responde y el pedido que ningún repartidor toma.

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { sembrar } = require("../ayudantes/reglas");
const { crearApp } = require("../../src/app");
const { leerIne } = require("../../src/ine");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { diaMexico } = require("../../src/semana");
const { vencerPedidos, avisarVencidos, MOTIVO_SIN_RESPUESTA, MOTIVO_SIN_REPARTIDOR } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

const MINUTO = 60_000;

describe("pedidos que nadie acepta en pedimo_test", () => {
  let prisma, servidor, base, inicio, negocio, ana, beto, numero;
  let enviados = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    servidor = crearApp(prisma, { enviarAviso: async (a) => enviados.push(a) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    inicio = new Date();
    numero = 0;
    enviados = [];
    negocio = await prisma.restaurante.create({
      data: { nombre: "Fonda Atliaca", direccion: "Centro 1", contacto: "Doña Rosa", recibePedidosApp: true, abierto: true, latitud: "17.666", longitud: "-99.38" },
    });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    beto = await prisma.repartidor.create({
      data: { nombre: "Beto", telefono: "7470000009", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000001") },
    });
  });

  /** $300 a 2 km, el ejemplo del documento. */
  const crearPedido = (datos = {}) => {
    numero += 1;
    const deApp = datos.origen !== "NEGOCIO";
    return prisma.pedido.create({
      data: {
        restauranteId: negocio.id, dia: diaMexico(inicio), clienteNombre: "Ana", clienteTelefono: "7471112233", clienteDireccion: "Calle 5",
        claveEntrega: `CLAVE-${numero}`, montoComida: "300", distanciaKm: "2", tarifaCliente: "30", pagoRepartidor: "27", comisionEnvio: "3",
        comisionRestaurante: "30", creadoEn: inicio, estado: "PENDIENTE",
        ...(deApp ? { origen: "APP", clienteId: ana.id, destinoLatitud: "17.676", destinoLongitud: "-99.38", aceptadoEn: inicio } : {}),
        ...datos,
      },
    });
  };
  const aLos = (minutos) => new Date(inicio.getTime() + minutos * MINUTO);
  const leer = (id) => prisma.pedido.findUnique({ where: { id } });
  const ids = (lista) => lista.map((p) => p.id);
  async function llamar(rol, id, ruta, metodo = "GET", cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }

  test("sin repartidor: se avisa una vez a los 5 minutos y se cancela a los 20", async () => {
    const { id } = await crearPedido();
    assert.deepEqual((await vencerPedidos(prisma, aLos(4))).porAvisar, []);
    assert.deepEqual(ids((await vencerPedidos(prisma, aLos(5))).porAvisar), [id]);
    assert.deepEqual((await vencerPedidos(prisma, aLos(6))).porAvisar, [], "no se repite");

    const visto = await llamar("CLIENTE", ana.id, `/cliente/cuenta/pedidos/${id}`);
    assert.equal(visto.datos.pedido.sinRepartidor, true, JSON.stringify(visto.datos));
    const enNegocio = await llamar("RESTAURANTE", negocio.id, `/restaurante/pedidos/${id}`);
    assert.equal(enNegocio.datos.pedido.sinRepartidor, true);

    assert.deepEqual((await vencerPedidos(prisma, aLos(19))).sinTomar, []);
    assert.deepEqual(ids((await vencerPedidos(prisma, aLos(20))).sinTomar), [id]);
    const p = await leer(id);
    assert.deepEqual([p.estado, p.motivoCancelacion, p.porResolver], ["CANCELADO", MOTIVO_SIN_REPARTIDOR, false]);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Pedido", entidadId: String(id), accion: "CANCELADO", usuario: "sistema" } }), 1);
    const tarde = await llamar("REPARTIDOR", beto.id, `/repartidor/pedidos/${id}/tomar`, "POST");
    assert.equal(tarde.status, 409, "ya no se puede tomar");
  });

  test("si alguien lo toma, ni se avisa ni se cancela", async () => {
    const { id } = await crearPedido();
    await vencerPedidos(prisma, aLos(5));
    const r = await llamar("REPARTIDOR", beto.id, `/repartidor/pedidos/${id}/tomar`, "POST");
    assert.equal(r.status, 200, JSON.stringify(r.datos));
    const { porAvisar, sinTomar } = await vencerPedidos(prisma, aLos(60));
    assert.deepEqual([porAvisar, sinTomar], [[], []]);
    assert.equal((await leer(id)).estado, "ASIGNADO");
    assert.equal((await llamar("CLIENTE", ana.id, `/cliente/cuenta/pedidos/${id}`)).datos.pedido.sinRepartidor, false);
  });

  test("el que registró el negocio se avisa, pero no se cancela solo; el de otro día no se anuncia", async () => {
    const { id } = await crearPedido({ origen: "NEGOCIO" });
    await crearPedido({ origen: "NEGOCIO", creadoEn: aLos(-25 * 60) });
    const { porAvisar, sinTomar } = await vencerPedidos(prisma, aLos(90));
    assert.deepEqual([ids(porAvisar), sinTomar], [[id], []]);
    assert.equal((await leer(id)).estado, "PENDIENTE");
  });

  test("los minutos para cancelar salen de las reglas", async () => {
    const { id } = await crearPedido();
    const { id: reglas } = await prisma.parametros.findFirst({ where: { vigenteHasta: null } });
    await prisma.parametros.update({ where: { id: reglas }, data: { minutosSinRepartidor: 40 } });
    try {
      assert.deepEqual((await vencerPedidos(prisma, aLos(39))).sinTomar, []);
      assert.deepEqual(ids((await vencerPedidos(prisma, aLos(40))).sinTomar), [id]);
    } finally {
      await prisma.parametros.update({ where: { id: reglas }, data: { minutosSinRepartidor: 20 } });
    }
  });

  test("con tarjeta se devuelve todo y el negocio no paga comisión", async () => {
    const procesador = crearSimulado({ urlApp: "http://app" });
    const devueltos = [];
    procesador.reembolsar = async (idPago) => devueltos.push(idPago);
    const pagos = crearPagos({ modo: "simulado" }, prisma, { procesador });
    const { id } = await crearPedido({ metodoPago: "TARJETA" });
    await prisma.pago.create({ data: { pedidoId: id, proveedor: "simulado", idPreferencia: "pref-1", idPago: "pago-1", estado: "APROBADO", monto: "330" } });
    await vencerPedidos(prisma, aLos(20), { pagos });
    assert.deepEqual(devueltos, ["pago-1"]);
    assert.equal((await prisma.pago.findUnique({ where: { pedidoId: id } })).estado, "REEMBOLSADO");
    const { datos } = await llamar("RESTAURANTE", negocio.id, `/restaurante/pedidos/${id}`);
    assert.equal(datos.pedido.canceladoCobrado, false);
  });

  const sinResponder = () => crearPedido({ estado: "POR_CONFIRMAR", aceptadoEn: null });
  const abierto = async () => (await prisma.restaurante.findUnique({ where: { id: negocio.id } })).abierto;

  test("dos pedidos seguidos sin respuesta cierran el negocio en la app; abrirlo quita el aviso", async () => {
    await sinResponder();
    assert.deepEqual((await vencerPedidos(prisma, aLos(11))).cerrados, []);
    assert.equal(await abierto(), true, "uno solo no lo cierra");
    await sinResponder();
    const { rechazados, cerrados } = await vencerPedidos(prisma, aLos(11));
    assert.deepEqual([rechazados.map((p) => p.motivoRechazo), cerrados], [[MOTIVO_SIN_RESPUESTA], [negocio.id]]);
    assert.equal(await abierto(), false);
    assert.equal((await llamar("RESTAURANTE", negocio.id, "/restaurante/tienda")).datos.tienda.cerradoSinRespuesta, true);

    const r = await llamar("RESTAURANTE", negocio.id, "/restaurante/tienda", "PATCH", { abierto: true });
    assert.deepEqual([r.datos.tienda.abierto, r.datos.tienda.cerradoSinRespuesta], [true, false]);
  });

  test("no lo cierran los que sí respondió ni los que canceló el cliente", async () => {
    await sinResponder();
    await vencerPedidos(prisma, aLos(11));
    await crearPedido({ estado: "RECHAZADO", aceptadoEn: null, motivoRechazo: "Se acabó el gas" });
    await crearPedido({ estado: "CANCELADO", aceptadoEn: null });
    await sinResponder();
    assert.deepEqual((await vencerPedidos(prisma, aLos(11))).cerrados, []);
    assert.equal(await abierto(), true);
  });

  async function conTelefono(rol, id, tokenPush) {
    await autorizar(prisma, rol, id);
    const dueno = { CLIENTE: { clienteId: id }, RESTAURANTE: { restauranteId: id }, REPARTIDOR: { repartidorId: id } }[rol];
    const sesion = await prisma.sesion.findFirst({ where: { credencial: dueno } });
    await prisma.sesion.update({ where: { id: sesion.id }, data: { origen: "APP", tokenPush, expiraEn: new Date("2100-01-01") } });
  }

  const tomar = (repartidorId, id) => llamar("REPARTIDOR", repartidorId, `/repartidor/pedidos/${id}/tomar`, "POST");
  const soltar = (repartidorId, pedidoId, datos = {}) =>
    llamar("REPARTIDOR", repartidorId, "/repartidor/sincronizar", "POST", {
      cambios: [{ idCambio: `s-${pedidoId}`, pedidoId, a: "PENDIENTE", motivo: "Se ponchó la moto", horaTelefono: inicio.toISOString(), ...datos }],
    });
  const crearLuis = () =>
    prisma.repartidor.create({ data: { nombre: "Luis", telefono: "7470000010", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000002") } });

  test("soltar: regresa a la lista, avisa a los demás y otro lo toma; el reenvío no se lo quita", async () => {
    const luis = await crearLuis();
    const { id } = await crearPedido();
    assert.equal((await tomar(beto.id, id)).status, 200);
    await conTelefono("CLIENTE", ana.id, "tel-ana");
    await conTelefono("RESTAURANTE", negocio.id, "tel-negocio");
    await conTelefono("REPARTIDOR", beto.id, "tel-beto");
    await conTelefono("REPARTIDOR", luis.id, "tel-luis");
    enviados = [];

    const r = await soltar(beto.id, id);
    const [resultado] = r.datos.resultados;
    assert.equal(resultado.resultado, "APLICADO", JSON.stringify(r.datos));
    assert.deepEqual(resultado.pedido, { id, estado: "PENDIENTE" }, "ya no recibe los datos del cliente");
    const p = await leer(id);
    assert.deepEqual([p.estado, p.repartidorId, p.motivoCancelacion], ["PENDIENTE", null, null]);
    const registro = await prisma.auditoria.findFirst({ where: { accion: "CAMBIO_ESTADO ASIGNADO → PENDIENTE" } });
    assert.deepEqual([registro.usuario, registro.valorNuevo.motivo], [`repartidor:${beto.id}`, "Se ponchó la moto"]);
    for (let i = 0; enviados.length < 3 && i < 40; i++) await new Promise((ok) => setTimeout(ok, 50));
    assert.deepEqual(enviados.map((a) => a.tokenPush).sort(), ["tel-ana", "tel-luis", "tel-negocio"], "al que lo soltó no se le ofrece");

    assert.equal((await tomar(luis.id, id)).status, 200);
    const repetido = (await soltar(beto.id, id)).datos.resultados[0];
    assert.deepEqual([repetido.repetido, repetido.pedido], [true, { id, estado: "ASIGNADO" }]);
    assert.equal((await leer(id)).repartidorId, luis.id);
  });

  test("soltar no se puede sin motivo, ya recogido, ni si es de otro", async () => {
    const luis = await crearLuis();
    const { id } = await crearPedido({ estado: "ASIGNADO", repartidorId: beto.id });
    const recogido = await crearPedido({ estado: "RECOGIDO", repartidorId: beto.id });
    for (const [quien, pedidoId, datos] of [[beto.id, id, { idCambio: "a", motivo: " " }], [luis.id, id, { idCambio: "b" }], [beto.id, recogido.id, { idCambio: "c" }]]) {
      assert.equal((await soltar(quien, pedidoId, datos)).datos.resultados[0].resultado, "RECHAZADO");
    }
    assert.deepEqual([(await leer(id)).estado, (await leer(recogido.id)).estado], ["ASIGNADO", "RECOGIDO"]);
  });

  test("al soltarlo, los 5 y los 20 minutos empiezan otra vez", async () => {
    const { id } = await crearPedido({ soltadoEn: aLos(30) });
    const a31 = await vencerPedidos(prisma, aLos(31));
    assert.deepEqual([a31.porAvisar, a31.sinTomar], [[], []]);
    assert.deepEqual(ids((await vencerPedidos(prisma, aLos(35))).porAvisar), [id]);
    assert.deepEqual((await vencerPedidos(prisma, aLos(49))).sinTomar, []);
    assert.deepEqual(ids((await vencerPedidos(prisma, aLos(50))).sinTomar), [id]);
  });

  test("avisos: cada quien recibe el suyo, sin datos del cliente", async () => {
    await conTelefono("CLIENTE", ana.id, "tel-ana");
    await conTelefono("RESTAURANTE", negocio.id, "tel-negocio");
    await conTelefono("REPARTIDOR", beto.id, "tel-beto");
    const { id } = await crearPedido();
    const avisosA = async (minutos) => {
      const enviados = [];
      const ahora = aLos(minutos);
      await avisarVencidos(prisma, await vencerPedidos(prisma, ahora), { ahora, enviarAviso: async (a) => enviados.push(a) });
      assert.ok(!/Ana|Calle 5|747/.test(JSON.stringify(enviados.map(({ titulo, texto }) => [titulo, texto]))));
      return Object.fromEntries(enviados.map((a) => [a.tokenPush, a.titulo]));
    };
    assert.deepEqual(await avisosA(5), {
      "tel-ana": "Tu pedido de Fonda Atliaca", "tel-negocio": `El pedido ${id} no tiene repartidor`, "tel-beto": "Pedido sin repartidor",
    });
    assert.deepEqual(await avisosA(20), { "tel-ana": "Tu pedido de Fonda Atliaca", "tel-negocio": `Se canceló el pedido ${id}` });
  });
});
