// Empleados del negocio: los crea el dueño, entran con su correo y solo atienden pedidos.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { puedeEmpleado } = require("../../src/empleados");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, correoVerificado, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const TELEFONO = "7471234567";
const CORREO = "luis@correo.com";
const CONTRASENA = "contraseña de Luis";

describe("empleados del negocio en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let restaurante;
  let pedido;
  const enviados = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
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
    await sembrar(prisma);
    ({ restaurante, pedido } = await crearPedidoEjemplo(prisma));
    enviados.length = 0;
  });

  async function llamar(metodo, ruta, cuerpo, encabezados = {}) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { "Content-Type": "application/json", ...encabezados },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }
  const dueno = async (metodo, ruta, cuerpo) => llamar(metodo, `/restaurante${ruta}`, cuerpo, await autorizar(prisma, "RESTAURANTE", restaurante.id));
  const entrar = (extra = { correo: CORREO }) => llamar("POST", "/sesion", { ...extra, secreto: CONTRASENA, origen: "APP" });

  /** Alta, contraseña y entrada. Devuelve { id, como(metodo, ruta, cuerpo) } */
  async function contratar() {
    const alta = await dueno("POST", "/empleados", { nombre: "Luis", telefono: TELEFONO });
    assert.equal(alta.status, 201, alta.texto);
    const activado = await llamar("POST", "/sesion/activar", { token: alta.datos.activacion.token, registro: await correoVerificado(prisma, CORREO), contrasena: CONTRASENA });
    assert.equal(activado.status, 200, activado.texto);
    const sesion = await entrar();
    assert.equal(sesion.status, 200, sesion.texto);
    const { token, rol, id, empleadoId } = sesion.datos;
    assert.deepEqual([rol, id, empleadoId], ["RESTAURANTE", restaurante.id, alta.datos.empleado.id]);
    assert.equal(activado.datos.empleadoId, empleadoId);
    return { id: empleadoId, como: (metodo, ruta, cuerpo) => llamar(metodo, `/restaurante${ruta}`, cuerpo, { Authorization: `Bearer ${token}` }) };
  }

  test("atiende pedidos sin ver la comisión, y Auditoría dice quién fue", async () => {
    const luis = await contratar();
    const { pedidos } = (await luis.como("GET", "/pedidos?dia=2026-11-25")).datos;
    assert.deepEqual([pedidos[0].id, pedidos[0].comisionRestauranteCentavos], [pedido.id, null]);
    assert.equal((await dueno("GET", `/pedidos/${pedido.id}`)).datos.pedido.comisionRestauranteCentavos, 3000);
    const cancelado = await luis.como("POST", `/pedidos/${pedido.id}/cancelar`, { motivo: "Se acabó" });
    assert.equal(cancelado.status, 200, cancelado.texto);
    assert.equal(cancelado.datos.pedido.comisionRestauranteCentavos, null);
    const registro = await prisma.auditoria.findFirst({ where: { entidad: "Pedido" }, orderBy: { id: "desc" } });
    assert.equal(registro.usuario, `restaurante:${restaurante.id}/empleado:${luis.id}`);
    assert.deepEqual((await luis.como("GET", "/perfil")).datos.perfil.empleado, { nombre: "Luis" });
  });

  test("marca agotados y cierra la tienda, pero no cambia precios ni ve dinero", async () => {
    const luis = await contratar();
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Pozole", precio: "90.00" } });
    assert.equal((await luis.como("PATCH", `/productos/${producto.id}`, { activo: false })).status, 200);
    assert.equal((await luis.como("PATCH", "/tienda", { abierto: true })).status, 200);
    assert.equal((await luis.como("POST", "/descargas", { tipo: "COMANDA", pedidoId: pedido.id, ancho: 80 })).status, 201);
    const negados = [
      ["PATCH", `/productos/${producto.id}`, { activo: true, precioCentavos: 1 }],
      ["PATCH", "/tienda", { recibePedidosApp: false }],
      ["POST", "/productos", { nombre: "X", precioCentavos: 100 }],
      ["GET", "/ventas?dia=2026-11-25"], ["GET", "/corte?semana=2026-11-23"], ["GET", "/reclamos"], ["GET", "/promociones"], ["GET", "/soporte"],
      ["GET", "/analisis?semana=2026-11-23"], ["GET", "/opiniones"], ["GET", "/facturacion"], ["PUT", "/facturacion/datos", {}],
      ["POST", "/descargas", { tipo: "PEDIDOS", desde: "2026-11-23", hasta: "2026-11-29" }], ["POST", "/descargas", { tipo: "CORTE", semana: "2026-11-23" }], ["POST", "/descargas"],
      ["GET", "/empleados"], ["POST", "/empleados", { nombre: "Otro", telefono: "7470001111" }], ["DELETE", `/empleados/${luis.id}`],
      ["GET", "/Ventas?dia=2026-11-25"], ["GET", "/ventas/?dia=2026-11-25"],
    ];
    for (const [metodo, ruta, cuerpo] of negados) {
      const r = await luis.como(metodo, ruta, cuerpo);
      assert.deepEqual([r.status, r.datos.error], [403, "Eso solo lo puede hacer el dueño del negocio"], `${metodo} ${ruta}`);
    }
    assert.equal(puedeEmpleado({ method: "GET", path: "/una-ruta-nueva" }), false);
  });

  test("al quitarlo pierde el acceso al momento y su teléfono queda libre", async () => {
    const luis = await contratar();
    assert.equal((await dueno("GET", "/empleados")).datos.empleados[0].telefonoAcceso, TELEFONO);
    assert.equal((await dueno("DELETE", `/empleados/${luis.id}`)).status, 200);
    assert.equal((await luis.como("GET", "/menu")).status, 401);
    assert.equal((await entrar()).status, 401);
    assert.deepEqual((await dueno("GET", "/empleados")).datos.empleados, []);
    await contratar();
  });

  test("renueva con su id; un enlace nuevo cierra sus sesiones; con el negocio suspendido no entra", async () => {
    const luis = await contratar();
    assert.equal((await entrar({ rol: "EMPLEADO", id: luis.id })).datos.id, restaurante.id);
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { estado: "SUSPENDIDO" } });
    assert.equal((await entrar()).status, 403);
    assert.equal((await luis.como("GET", "/menu")).status, 403);
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { estado: "ACTIVO" } });
    assert.equal((await dueno("POST", `/empleados/${luis.id}/activacion`, { telefono: TELEFONO })).status, 200);
    assert.equal((await luis.como("GET", "/menu")).status, 401);
  });

  test("teléfono de otra cuenta, datos inválidos, empleado ajeno y máximo", async () => {
    await contratar();
    const repetido = await dueno("POST", "/empleados", { nombre: "Eva", telefono: TELEFONO });
    assert.deepEqual([repetido.status, repetido.datos.error], [409, "Ese teléfono ya es de otra cuenta de Pedimo. Usa otro"]);
    assert.equal(await prisma.empleado.count(), 1, "no queda a medias");
    assert.equal((await dueno("POST", "/empleados", { nombre: " ", telefono: "7470001111" })).status, 400);
    assert.equal((await dueno("POST", "/empleados", { nombre: "Eva", telefono: "123" })).status, 400);

    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "Centro 2", contacto: "7471110002" } });
    const ajeno = await prisma.empleado.create({ data: { restauranteId: otro.id, nombre: "Ana" } });
    assert.equal((await dueno("DELETE", `/empleados/${ajeno.id}`)).status, 404);
    assert.equal((await dueno("POST", `/empleados/${ajeno.id}/activacion`, { telefono: "7470001111" })).status, 404);

    await prisma.empleado.createMany({ data: Array.from({ length: 9 }, (_, i) => ({ restauranteId: restaurante.id, nombre: `E${i}` })) });
    assert.match((await dueno("POST", "/empleados", { nombre: "Once", telefono: "7470002222" })).datos.error, /hasta 10/);
  });

  test("los avisos de pedidos también llegan al teléfono del empleado", async () => {
    const { avisarCuenta } = require("../../src/avisos/avisarCuenta");
    const luis = await contratar();
    assert.equal((await luis.como("POST", "/push", { token: "tel-luis" })).status, 200);
    await avisarCuenta(prisma, async (a) => enviados.push(a), { restauranteId: restaurante.id }, { titulo: "Pedido por aceptar", texto: "", etiqueta: "x", ruta: "#/" }, { ahora: new Date() });
    assert.deepEqual(enviados.map((a) => a.tokenPush), ["tel-luis"]);
  });
});
