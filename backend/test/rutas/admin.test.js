const { test, describe, before, after, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { sembrar, TARIFAS } = require("../../prisma/seed");
const {
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  crearPedidoEjemplo,
  crearPedido,
  CLAVE_PRUEBA,
} = require("../ayudantes/baseDatos");

const TOKEN = crypto.randomBytes(32).toString("hex");
const INE = "ABCDEF12345678XY99";
const VARIABLES = ["NODE_ENV", "PEDIMO_ID_POR_ENCABEZADO", "PEDIMO_ADMIN_TOKEN"];

describe("rutas /api/admin en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;

  /** Deja solo las tarifas del documento, sin el historial que crean estas pruebas. */
  async function restaurarTarifas() {
    await verificarBase(prisma);
    await prisma.tarifa.deleteMany();
    await sembrar(prisma);
  }

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) {
      await restaurarTarifas();
      await prisma.$disconnect();
    }
  });

  beforeEach(async () => {
    entornoOriginal = VARIABLES.map((v) => [v, process.env[v]]);
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
    process.env.PEDIMO_ADMIN_TOKEN = TOKEN;
    await limpiarTablas(prisma);
    await restaurarTarifas();
  });
  afterEach(() => {
    for (const [clave, valor] of entornoOriginal) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  async function llamar(metodo, ruta, cuerpo, encabezados = {}) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { ...encabezados, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto), encabezados: r.headers };
  }
  const admin = (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, cuerpo, { "X-Admin-Token": TOKEN });

  const altaRestaurante = (cambios = {}) =>
    admin("POST", "/restaurantes", { nombre: "Fonda Lupita", direccion: "Centro 5", contacto: "555-0101", ...cambios });
  const altaRepartidor = (cambios = {}) =>
    admin("POST", "/repartidores", { nombre: "Ana", telefono: "555-0202", ine: INE, ...cambios });

  // --- Acceso ---

  test("401 sin token, con token incorrecto, sin configurar, corto o en producción", async () => {
    const pedir = (token) => llamar("GET", "/admin/restaurantes", undefined, token ? { "X-Admin-Token": token } : {});
    assert.equal((await pedir()).status, 401);
    assert.equal((await pedir("x".repeat(64))).status, 401);
    const bien = await pedir(TOKEN);
    assert.equal(bien.status, 200);
    assert.equal(bien.encabezados.get("cache-control"), "no-store");

    delete process.env.PEDIMO_ADMIN_TOKEN;
    assert.equal((await pedir(TOKEN)).status, 401);
    process.env.PEDIMO_ADMIN_TOKEN = "corto";
    assert.equal((await pedir("corto")).status, 401);
    process.env.PEDIMO_ADMIN_TOKEN = TOKEN;
    process.env.NODE_ENV = "production";
    assert.equal((await pedir(TOKEN)).status, 401);
  });

  test("los encabezados de restaurante y repartidor no abren el panel", async () => {
    const { restaurante, repartidor } = await crearPedidoEjemplo(prisma);
    for (const e of [{ "X-Restaurante-Id": String(restaurante.id) }, { "X-Repartidor-Id": String(repartidor.id) }]) {
      assert.equal((await llamar("GET", "/admin/pedidos?dia=2026-11-25", undefined, e)).status, 401);
    }
  });

  // --- Restaurantes ---

  test("alta de restaurante con la comisión general o la pactada, y Auditoría", async () => {
    const r = await altaRestaurante();
    assert.equal(r.status, 201);
    assert.equal(r.datos.restaurante.comisionPorcentaje, "10.00");
    assert.equal(r.datos.restaurante.estado, "ACTIVO");
    const otra = await altaRestaurante({ nombre: "Otra", comisionPorcentaje: "8.5" });
    assert.equal(otra.datos.restaurante.comisionPorcentaje, "8.50");

    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "Restaurante" } });
    assert.equal(auditoria.length, 2);
    assert.ok(auditoria.every((a) => a.accion === "ALTA" && a.usuario === "administrador"));
    assert.equal((await admin("GET", "/restaurantes")).datos.restaurantes.length, 2);
  });

  test("alta de restaurante inválida: 400; repetida: 409, también con doble toque", async () => {
    for (const cambios of [{ nombre: " " }, { direccion: undefined }, { contacto: 5 }, { comisionPorcentaje: "101" },
      { comisionPorcentaje: "-1" }, { comisionPorcentaje: "8.555" }, { comisionPorcentaje: null }]) {
      assert.equal((await altaRestaurante(cambios)).status, 400, JSON.stringify(cambios));
    }
    assert.equal(await prisma.restaurante.count(), 0);

    await verificarParalelismo(prisma);
    const dobles = await Promise.all([altaRestaurante(), altaRestaurante()]);
    assert.deepEqual(dobles.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await altaRestaurante({ nombre: "FONDA LUPITA" })).status, 409);
    assert.equal(await prisma.restaurante.count(), 1);
  });

  test("editar restaurante no cambia la comisión de los pedidos guardados", async () => {
    const { restaurante, pedido } = await crearPedidoEjemplo(prisma);
    const r = await admin("PATCH", `/restaurantes/${restaurante.id}`, { comisionPorcentaje: "12", estado: "BAJA" });
    assert.equal(r.status, 200);
    assert.equal(r.datos.restaurante.comisionPorcentaje, "12.00");
    assert.equal(r.datos.restaurante.estado, "ACTIVO"); // el estado solo cambia en su propia ruta
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).comisionRestaurante.toFixed(2), "30.00");

    assert.equal((await admin("PATCH", `/restaurantes/${restaurante.id}`, {})).status, 400);
    assert.equal((await admin("PATCH", "/restaurantes/999", { nombre: "X" })).status, 404);
    assert.equal((await admin("PATCH", "/restaurantes/abc", { nombre: "X" })).status, 400);
  });

  test("suspender restaurante pide motivo, le cierra el acceso e informa los pedidos en curso", async () => {
    const { restaurante } = await crearPedidoEjemplo(prisma);
    const estado = (cuerpo) => admin("POST", `/restaurantes/${restaurante.id}/estado`, cuerpo);
    const menu = () => llamar("GET", "/restaurante/menu", undefined, { "X-Restaurante-Id": String(restaurante.id) });

    assert.equal((await estado({ estado: "SUSPENDIDO" })).status, 400);
    assert.equal((await estado({ estado: "OTRO", motivo: "x" })).status, 400);
    const r = await estado({ estado: "SUSPENDIDO", motivo: "No pagó el corte" });
    assert.equal(r.status, 200);
    assert.equal(r.datos.pedidosEnCurso, 1);
    assert.equal((await menu()).status, 403);
    await estado({ estado: "SUSPENDIDO", motivo: "Repetido" }); // sin cambio: no se audita
    assert.equal((await estado({ estado: "ACTIVO" })).status, 200);
    assert.equal((await menu()).status, 200);

    const auditoria = await prisma.auditoria.findMany({ orderBy: { id: "asc" } });
    assert.deepEqual(auditoria.map((a) => a.accion), ["ESTADO ACTIVO → SUSPENDIDO", "ESTADO SUSPENDIDO → ACTIVO"]);
    assert.equal(auditoria[0].valorNuevo.motivo, "No pagó el corte");
  });

  // --- Menú ---

  test("menú: alta, edición y desactivación se reflejan en el menú del restaurante", async () => {
    const { id } = (await altaRestaurante()).datos.restaurante;
    const menu = async () =>
      (await llamar("GET", "/restaurante/menu", undefined, { "X-Restaurante-Id": String(id) })).datos.productos;

    const alta = await admin("POST", `/restaurantes/${id}/menu`, { nombre: "Guisado", precioCentavos: 12550 });
    assert.equal(alta.status, 201);
    const ruta = `/restaurantes/${id}/menu/${alta.datos.producto.id}`;
    assert.equal((await menu())[0].precioCentavos, 12550);

    assert.equal((await admin("PATCH", ruta, { precioCentavos: 13000 })).datos.producto.precioCentavos, 13000);
    assert.equal((await menu())[0].precioCentavos, 13000);

    assert.equal((await admin("PATCH", ruta, { activo: false })).status, 200);
    assert.deepEqual(await menu(), []);
    assert.equal((await admin("GET", `/restaurantes/${id}/menu`)).datos.productos.length, 1); // el administrador sí lo ve

    // Con otro producto activo del mismo nombre, el anterior no se puede reactivar.
    assert.equal((await admin("POST", `/restaurantes/${id}/menu`, { nombre: "guisado", precioCentavos: 100 })).status, 201);
    assert.equal((await admin("PATCH", ruta, { activo: true })).status, 409);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "ProductoMenu" } }), 4);
  });

  test("menú: precio inválido 400; producto de otro restaurante 404", async () => {
    const a = (await altaRestaurante()).datos.restaurante;
    const b = (await altaRestaurante({ nombre: "Otra" })).datos.restaurante;
    for (const precioCentavos of [0, -100, 10.5, "1000", undefined, 10_000_000_000]) {
      assert.equal((await admin("POST", `/restaurantes/${a.id}/menu`, { nombre: "Taco", precioCentavos })).status, 400);
    }
    const { producto } = (await admin("POST", `/restaurantes/${a.id}/menu`, { nombre: "Taco", precioCentavos: 1500 })).datos;
    assert.equal((await admin("PATCH", `/restaurantes/${b.id}/menu/${producto.id}`, { precioCentavos: 1 })).status, 404);
    assert.equal((await admin("PATCH", `/restaurantes/${a.id}/menu/${producto.id}`, { activo: "no" })).status, 400);
    assert.equal((await admin("POST", "/restaurantes/999/menu", { nombre: "Taco", precioCentavos: 1500 })).status, 404);
    assert.equal((await prisma.productoMenu.findUnique({ where: { id: producto.id } })).precio.toFixed(2), "15.00");
  });

  // --- Repartidores ---

  test("repartidor: la INE completa no se guarda, no sale ni llega a Auditoría", async () => {
    const alta = await altaRepartidor();
    assert.equal(alta.status, 201);
    const { repartidor } = alta.datos;
    assert.equal(repartidor.ineTerminacion, "XY99");
    assert.equal(repartidor.capitalMaximoCentavos, 50000);

    const nueva = "ZZZZZZ87654321WW11";
    const edicion = await admin("PATCH", `/repartidores/${repartidor.id}`, { ine: nueva, capitalMaximoCentavos: 80000 });
    assert.equal(edicion.datos.repartidor.ineTerminacion, "WW11");
    assert.equal(edicion.datos.repartidor.capitalMaximoCentavos, 80000);
    const guardado = await prisma.repartidor.findUnique({ where: { id: repartidor.id } });
    assert.match(guardado.ineHash, /^[0-9a-f]{64}$/);
    assert.equal(guardado.ineUltimos4, "WW11");

    const lista = await admin("GET", "/repartidores");
    const auditoria = await prisma.auditoria.findMany({ orderBy: { id: "asc" } });
    assert.equal(auditoria.length, 2);
    assert.equal(auditoria[1].valorNuevo.ineCambiada, true);
    for (const texto of [alta.texto, edicion.texto, lista.texto, JSON.stringify(auditoria)]) {
      assert.ok(!texto.includes("ineHash") && !texto.includes(guardado.ineHash));
    }
    for (const ine of [INE, nueva]) {
      assert.ok(!JSON.stringify(guardado).includes(ine));
      for (const texto of [alta.texto, edicion.texto, lista.texto]) assert.ok(!texto.includes(ine));
      assert.ok(!JSON.stringify(auditoria).includes(ine.slice(-4)));
    }
  });

  test("repartidor: datos inválidos 400; INE repetida 409", async () => {
    for (const cambios of [{ nombre: "" }, { telefono: null }, { ine: "123" }, { ine: "ABC 123 456 789 00" }, { ine: INE.slice(1) }, { ine: `${INE}0` }, { capitalMaximoCentavos: 0 }]) {
      assert.equal((await altaRepartidor(cambios)).status, 400, JSON.stringify(cambios));
    }
    const dobles = await Promise.all([altaRepartidor(), altaRepartidor()]);
    assert.deepEqual(dobles.map((r) => r.status).sort(), [201, 409]);
    assert.equal((await altaRepartidor({ ine: INE.toLowerCase() })).status, 409);
    const otro = (await altaRepartidor({ ine: "OTRA00000000000001" })).datos.repartidor;
    assert.equal((await admin("PATCH", `/repartidores/${otro.id}`, { ine: INE })).status, 409);
    assert.equal((await admin("PATCH", "/repartidores/999", { nombre: "X" })).status, 404);
  });

  test("repartidor con pedidos activos no se suspende; al terminar, sí", async () => {
    const { repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });
    const suspender = () => admin("POST", `/repartidores/${repartidor.id}/estado`, { estado: "SUSPENDIDO", motivo: "Faltante" });

    assert.equal((await suspender()).status, 409);
    assert.equal((await prisma.repartidor.findUnique({ where: { id: repartidor.id } })).estado, "ACTIVO");
    await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "ENTREGADO" } });
    assert.equal((await suspender()).datos.repartidor.estado, "SUSPENDIDO");
    const r = await llamar("GET", "/repartidor/pedidos", undefined, { "X-Repartidor-Id": String(repartidor.id) });
    assert.equal(r.status, 403);
  });

  // --- Tarifas ---

  const propuesta = () =>
    TARIFAS.map((t) => ({ hastaKm: t.hastaKm, tarifaClienteCentavos: Number(t.tarifaCliente.replace(".", "")) }));

  test("tarifas: guarda con historial y los pedidos nuevos usan la vigente", async () => {
    const antes = await admin("GET", "/tarifas");
    assert.equal(antes.datos.tarifaMinimaCentavos, 1700);
    assert.deepEqual(antes.datos.tramos, propuesta());

    const { id } = (await altaRestaurante()).datos.restaurante;
    const { producto } = (await admin("POST", `/restaurantes/${id}/menu`, { nombre: "Comida", precioCentavos: 30000 })).datos;
    const dia = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
    const cotizar = async () =>
      (await llamar("POST", "/restaurante/pedidos/cotizar", { dia, distanciaKm: "2", productos: [{ productoId: producto.id, cantidad: 1 }] },
        { "X-Restaurante-Id": String(id) })).datos;
    assert.equal((await cotizar()).totalClienteCentavos, 33000);

    // Cambia 2 km a $32, quita 4.5 km y agrega 5 km; en desorden.
    const tramos = propuesta().filter((t) => t.hastaKm !== "4.50").map((t) => (t.hastaKm === "2.00" ? { ...t, tarifaClienteCentavos: 3200 } : t));
    const r = await admin("PUT", "/tarifas", { tramos: [{ hastaKm: 5, tarifaClienteCentavos: 6000 }, ...tramos] });
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos.tramos, [...tramos, { hastaKm: "5.00", tarifaClienteCentavos: 6000 }]);
    assert.equal((await cotizar()).totalClienteCentavos, 33200);

    const cerradas = await prisma.tarifa.findMany({ where: { vigenteHasta: { not: null } }, orderBy: { hastaKm: "asc" } });
    assert.deepEqual(cerradas.map((t) => t.tarifaCliente.toFixed(2)), ["30.00", "55.00"]);
    assert.equal(await prisma.tarifa.count(), 10);

    // Guardar lo mismo no crea historial ni Auditoría.
    await admin("PUT", "/tarifas", { tramos: r.datos.tramos });
    assert.equal(await prisma.tarifa.count(), 10);
    assert.equal(await prisma.auditoria.count({ where: { entidad: "Tarifa" } }), 1);
  });

  test("tarifas: $17 se acepta; $16, centavos sueltos y listas inválidas se rechazan sin guardar nada", async () => {
    const con = (tarifaClienteCentavos, hastaKm = "1.00") => [{ hastaKm, tarifaClienteCentavos }, ...propuesta().slice(1)];
    const baja = await admin("PUT", "/tarifas", { tramos: con(1600) });
    assert.equal(baja.status, 400);
    assert.match(baja.datos.error, /mínima es \$17/);
    for (const tramos of [undefined, [], [null], con(1750), con(0), con("2000"), con(2000, "1.50"), con(2000, "1.555"), con(2000, "0"), con(2000, "100")]) {
      assert.equal((await admin("PUT", "/tarifas", { tramos })).status, 400, JSON.stringify(tramos?.[0]));
    }
    assert.equal(await prisma.tarifa.count(), TARIFAS.length);
    assert.equal((await admin("PUT", "/tarifas", { tramos: con(1700) })).status, 200);
  });

  test("tarifas: dos guardados a la vez no dejan tramos duplicados", async () => {
    await verificarParalelismo(prisma);
    const con = (tarifa) => ({ tramos: [{ hastaKm: "1", tarifaClienteCentavos: tarifa }] });
    const r = await Promise.all([admin("PUT", "/tarifas", con(2100)), admin("PUT", "/tarifas", con(2200))]);
    assert.deepEqual(r.map((x) => x.status), [200, 200]);
    assert.equal(await prisma.tarifa.count({ where: { vigenteHasta: null } }), 1);
  });

  // --- Pedidos ---

  test("pedidos del día de todos los restaurantes, con conteo por estado y sin la clave", async () => {
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "ENTREGADO", asignado: true });
    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "X", contacto: "Y" } });
    await crearPedido(prisma, { restauranteId: otro.id });
    await crearPedido(prisma, { restauranteId: otro.id, dia: "2026-11-26" });

    const r = await admin("GET", "/pedidos?dia=2026-11-25");
    assert.equal(r.status, 200);
    assert.deepEqual(r.datos.porEstado, { PENDIENTE: 1, ASIGNADO: 0, RECOGIDO: 0, ENTREGADO: 1, CANCELADO: 0, DEVUELTO: 0 });
    const [primero, segundo] = r.datos.pedidos;
    assert.equal(primero.id, pedido.id);
    assert.deepEqual(primero.restaurante, { id: restaurante.id, nombre: restaurante.nombre });
    assert.deepEqual(primero.repartidor, { id: repartidor.id, nombre: repartidor.nombre });
    assert.equal(segundo.repartidor, null);
    assert.deepEqual(
      [primero.totalClienteCentavos, primero.comisionRestauranteCentavos, primero.pagoRepartidorCentavos, primero.comisionEnvioCentavos],
      [33000, 3000, 2700, 300]
    );
    assert.ok(!r.texto.includes(CLAVE_PRUEBA) && !r.texto.includes("claveEntrega"));
    for (const dia of ["", "2026-02-30", "hoy"]) assert.equal((await admin("GET", `/pedidos?dia=${dia}`)).status, 400);
  });

  test("desbloquear: tras 3 claves incorrectas, el repartidor puede entregar con la correcta", async () => {
    const { repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });
    let n = 0;
    const entregar = async (claveEntrega) => {
      n += 1;
      const cambio = { idCambio: `c-${n}`, pedidoId: pedido.id, a: "ENTREGADO", claveEntrega, horaTelefono: "2026-11-25T18:00:00Z" };
      const r = await llamar("POST", "/repartidor/sincronizar", { cambios: [cambio] }, { "X-Repartidor-Id": String(repartidor.id) });
      return r.datos.resultados[0].resultado;
    };
    const desbloquear = () => admin("POST", `/pedidos/${pedido.id}/desbloquear`);

    assert.equal((await desbloquear()).status, 409); // todavía no está bloqueada
    for (let i = 0; i < 3; i++) assert.equal(await entregar("mala"), "RECHAZADO");
    assert.equal(await entregar(CLAVE_PRUEBA), "RECHAZADO"); // bloqueada, aunque sea la correcta

    const r = await desbloquear();
    assert.equal(r.status, 200);
    assert.equal(r.datos.pedido.claveBloqueada, false);
    assert.equal(r.datos.pedido.intentosClave, 0);
    assert.ok(!r.texto.includes(CLAVE_PRUEBA));
    assert.equal((await desbloquear()).status, 409);

    assert.equal(await entregar(CLAVE_PRUEBA), "APLICADO");
    const auditoria = await prisma.auditoria.findMany({ where: { accion: "CLAVE_DESBLOQUEADA" } });
    assert.equal(auditoria.length, 1);
    assert.equal(auditoria[0].valorAnterior.intentosClave, 3);
  });

  test("desbloquear: 404 si no existe y 409 si ya no está en RECOGIDO", async () => {
    assert.equal((await admin("POST", "/pedidos/999/desbloquear")).status, 404);
    const { pedido } = await crearPedidoEjemplo(prisma, { estado: "CANCELADO", asignado: true });
    await prisma.pedido.update({ where: { id: pedido.id }, data: { claveBloqueada: true, intentosClave: 3 } });
    assert.equal((await admin("POST", `/pedidos/${pedido.id}/desbloquear`)).status, 409);
  });
});
