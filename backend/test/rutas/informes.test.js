// Análisis, descargas, opiniones y facturas del negocio.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { MOTIVO_SIN_RESPUESTA } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const b64 = (t) => Buffer.from(t).toString("base64");
const ARCHIVOS = { pdf: b64("%PDF-1.4 factura"), xml: b64('<?xml version="1.0"?><cfdi:Comprobante Total="30"/>') };
const FISCALES = { rfc: "GOME850101AB1", razonSocial: "Ana Gómez", regimen: "612", codigoPostal: "41000" };
const SEMANA = "2026-11-23";

describe("informes del negocio en pedimo_test", () => {
  let prisma, servidor, origen, restaurante, repartidor, pedido, reloj;
  const avisos = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => reloj, enviarAviso: async (a) => avisos.push(a) }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    origen = `http://127.0.0.1:${servidor.address().port}`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    reloj = new Date("2026-12-01T18:00:00Z");
    avisos.length = 0;
    await limpiarTablas(prisma);
    await prisma.credencial.deleteMany({ where: { rol: "ADMINISTRADOR" } });
    ({ restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado: "ENTREGADO", asignado: true }));
  });

  async function llamar(metodo, ruta, cuerpo, encabezados) {
    const r = await fetch(`${origen}/api${ruta}`, {
      method: metodo, headers: { "Content-Type": "application/json", ...encabezados }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, ...(await r.json()) };
  }
  const negocio = async (metodo, ruta, cuerpo, id = restaurante.id) => llamar(metodo, `/restaurante${ruta}`, cuerpo, await autorizar(prisma, "RESTAURANTE", id));
  const admin = async (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, cuerpo, await autorizar(prisma, "ADMINISTRADOR"));
  async function cliente() {
    const { id } = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    return { origen: "APP", clienteId: id, destinoLatitud: "17.676", destinoLongitud: "-99.38" };
  }
  const otroNegocio = () => prisma.restaurante.create({ data: { nombre: "Otro", direccion: "x", contacto: "x" } });
  const cortar = () => admin("POST", "/cortes", { restauranteId: restaurante.id, semana: SEMANA });
  async function bajar(cuerpo) {
    const pedida = await negocio("POST", "/descargas", cuerpo);
    assert.equal(pedida.status, 201, JSON.stringify(pedida));
    const r = await fetch(origen + pedida.ruta);
    assert.equal(r.status, 200);
    return { texto: Buffer.from(await r.arrayBuffer()).toString("utf8"), encabezados: r.headers, ruta: pedida.ruta };
  }

  test("el análisis compara la semana con la anterior, sin mezclar otros negocios", async () => {
    const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Pozole", precio: "150.00" } });
    // 02:30 UTC del jueves es 20:30 del miércoles en México.
    await prisma.pedido.update({ where: { id: pedido.id }, data: { creadoEn: new Date("2026-11-26T02:30:00Z"), productos: { create: { productoId: producto.id, cantidad: 2, precioUnitario: "150.00" } } } });
    const sinRespuesta = await crearPedido(prisma, { restauranteId: restaurante.id, estado: "RECHAZADO" });
    await prisma.pedido.update({ where: { id: sinRespuesta.id }, data: { motivoRechazo: MOTIVO_SIN_RESPUESTA } });
    await crearPedido(prisma, { restauranteId: restaurante.id, estado: "CANCELADO" });
    await crearPedido(prisma, { restauranteId: restaurante.id, estado: "ENTREGADO", dia: "2026-11-22" });
    await crearPedido(prisma, { restauranteId: (await otroNegocio()).id, estado: "ENTREGADO" });
    const r = await negocio("GET", `/analisis?semana=${SEMANA}`);
    assert.deepEqual(r.actual, {
      pedidos: 1, ventasCentavos: 30000, promedioCentavos: 30000, rechazados: 1, sinRespuesta: 1,
      masVendidos: [{ nombre: "Pozole", cantidad: 2, importeCentavos: 30000 }], horas: [{ hora: 20, pedidos: 1 }],
    });
    assert.deepEqual([r.anterior.pedidos, r.anterior.ventasCentavos], [1, 30000]);
    assert.equal((await negocio("GET", "/analisis?semana=2026-11-24")).status, 400);
  });

  test("el CSV trae los pedidos del periodo, sin datos del cliente, y cuadra con el corte", async () => {
    await crearPedido(prisma, { restauranteId: restaurante.id, estado: "CANCELADO" });
    // El cliente desistió: pagó la mitad de los productos.
    const cargo = await crearPedido(prisma, { restauranteId: restaurante.id, estado: "CANCELADO" });
    await prisma.pedido.update({ where: { id: cargo.id }, data: { ...(await cliente()), metodoPago: "TARJETA", causaCancelacion: "DESISTIO", porcentajeCancelacion: 50 } });
    await crearPedido(prisma, { restauranteId: restaurante.id, estado: "ENTREGADO", dia: "2026-12-01" });
    const { texto, encabezados } = await bajar({ tipo: "PEDIDOS", desde: SEMANA, hasta: "2026-11-29" });
    const renglones = texto.trim().split("\r\n").slice(1).map((r) => r.split(",").slice(5));
    assert.deepEqual(renglones, [
      ["Entregado", "300.00", "300.00", "30.00", "270.00"], ["Cancelado", "300.00", "0.00", "0.00", "0.00"], ["Cancelado", "300.00", "150.00", "15.00", "135.00"],
    ]);
    const corte = await negocio("GET", `/corte?semana=${SEMANA}`);
    assert.deepEqual([corte.entregados.montoComidaCentavos, corte.comisionCentavos], [45000, 4500]);
    assert.doesNotMatch(texto, /Cliente Prueba|7475550003|Calle 2/);
    assert.match(encabezados.get("content-disposition"), /attachment; filename=pedidos-2026-11-23-a-2026-11-29\.csv/);
    assert.equal(encabezados.get("cache-control"), "no-store");
    for (const [cuerpo, status] of [
      [{ tipo: "PEDIDOS", desde: "2026-11-29", hasta: SEMANA }, 400], [{ tipo: "PEDIDOS", desde: "2026-01-01", hasta: "2026-04-03" }, 400],
      [{ tipo: "PEDIDOS", desde: "2025-01-01", hasta: "2025-01-02" }, 404], [{ tipo: "OTRO" }, 400], [{ tipo: "toString" }, 400], [undefined, 400],
    ]) assert.equal((await negocio("POST", "/descargas", cuerpo)).status, status, JSON.stringify(cuerpo));
  });

  test("el PDF solo existe con el corte hecho, y el enlace vence", async () => {
    assert.equal((await negocio("POST", "/descargas", { tipo: "CORTE", semana: SEMANA })).status, 409);
    assert.equal((await cortar()).status, 201);
    const { texto, encabezados, ruta } = await bajar({ tipo: "CORTE", semana: SEMANA });
    assert.match(texto, /^%PDF-/);
    assert.equal(encabezados.get("content-type"), "application/pdf");
    reloj = new Date(reloj.getTime() + 5 * 60_000);
    assert.equal((await fetch(origen + ruta)).status, 404);
  });

  test("imprime solo sus pedidos, en 58 u 80 mm", async () => {
    const { texto, encabezados } = await bajar({ tipo: "COMANDA", pedidoId: pedido.id, ancho: 58 });
    assert.match(texto, new RegExp(`Pedido ${pedido.id}`));
    assert.match(encabezados.get("content-security-policy"), /default-src 'none'/);
    const ajeno = await otroNegocio();
    assert.equal((await negocio("POST", "/descargas", { tipo: "COMANDA", pedidoId: pedido.id, ancho: 58 }, ajeno.id)).status, 404);
    assert.equal((await negocio("POST", "/descargas", { tipo: "COMANDA", pedidoId: pedido.id, ancho: 70 })).status, 400);
  });

  test("lee comentarios desde 5 calificaciones, solo los escritos sabiendo que los leería", async () => {
    const calificar = async (i, datos) => {
      const { id } = await crearPedido(prisma, { restauranteId: restaurante.id, estado: "ENTREGADO" });
      await prisma.calificacion.create({ data: { pedidoId: id, restauranteId: restaurante.id, negocio: 4, creadaEn: new Date(`2026-11-2${i}T18:00:00Z`), ...datos } });
    };
    await calificar(1, { comentario: "Viejo y privado" });
    await calificar(2, { comentario: "Rico", comentarioVisible: true });
    await calificar(3, { comentario: "Frío", comentarioVisible: true, negocio: 2 });
    await calificar(4, {});
    assert.deepEqual(await negocio("GET", "/opiniones"), { status: 200, ok: true, resumen: null, comentarios: [] });
    await calificar(5, {});
    assert.deepEqual(await negocio("GET", "/opiniones"), {
      status: 200, ok: true, resumen: { promedio: 3.6, cantidad: 5 },
      comentarios: [{ estrellas: 4, comentario: "Rico", mes: "2026-11" }, { estrellas: 2, comentario: "Frío", mes: "2026-11" }],
    });
  });

  test("la app nueva marca el comentario como visible; la anterior no", async () => {
    const deAna = await cliente();
    const otro = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: "ENTREGADO" });
    await prisma.pedido.updateMany({ data: { ...deAna, entregadoEn: reloj } });
    const calificar = async (id, datos) => llamar("POST", `/cliente/cuenta/pedidos/${id}/calificacion`, { negocio: 5, entrega: 5, comentario: "Rico", ...datos }, await autorizar(prisma, "CLIENTE", deAna.clienteId));
    assert.equal((await calificar(pedido.id, {})).status, 201);
    assert.equal((await calificar(otro.id, { comentarioVisible: true })).status, 201);
    const filas = await prisma.calificacion.findMany({ orderBy: { pedidoId: "asc" } });
    assert.deepEqual(filas.map((c) => c.comentarioVisible), [false, true]);
  });

  test("pide la factura de un corte, el administrador la sube y el negocio la baja", async () => {
    const pedir = () => negocio("POST", "/facturacion/solicitudes", { semana: SEMANA });
    assert.equal((await pedir()).status, 409); // sin corte
    await cortar();
    assert.equal((await pedir()).status, 409); // sin datos fiscales
    assert.equal((await negocio("PUT", "/facturacion/datos", { ...FISCALES, rfc: "X" })).status, 400);
    assert.equal((await negocio("PUT", "/facturacion/datos", FISCALES)).status, 200);
    assert.deepEqual((await negocio("GET", "/facturacion")).porFacturar, [{ semana: SEMANA, semanaFin: "2026-11-29", montoCentavos: 3000 }]);
    const { status, factura } = await pedir();
    assert.deepEqual([status, factura.estado, factura.montoCentavos, factura.rfc], [201, "SOLICITADA", 3000, FISCALES.rfc]);
    assert.deepEqual([(await pedir()).status, await prisma.factura.count()], [200, 1]);
    assert.deepEqual((await negocio("GET", "/facturacion")).porFacturar, []);
    assert.doesNotMatch(JSON.stringify(await prisma.auditoria.findMany()), /GOME850101AB1/);

    const bajarla = { tipo: "FACTURA", facturaId: factura.id, formato: "XML" };
    assert.equal((await negocio("POST", "/descargas", bajarla)).status, 409);
    // Cambiar los datos después no toca la que ya pidió.
    await negocio("PUT", "/facturacion/datos", { ...FISCALES, razonSocial: "Otra" });
    const [pendiente] = (await admin("GET", "/facturas")).pendientes;
    assert.deepEqual([pendiente.id, pendiente.razonSocial, pendiente.restaurante.nombre], [factura.id, "Ana Gómez", "Fonda Prueba"]);
    assert.equal((await admin("POST", `/facturas/${factura.id}`, { pdf: ARCHIVOS.pdf })).status, 400);

    // El aviso es solo para el dueño, aunque el empleado también tenga la app.
    await prisma.sesion.updateMany({ where: { credencial: { restauranteId: restaurante.id } }, data: { origen: "APP", tokenPush: "dueño" } });
    const empleado = await prisma.empleado.create({ data: { restauranteId: restaurante.id, nombre: "Luis" } });
    await prisma.credencial.create({
      data: { rol: "EMPLEADO", empleadoId: empleado.id, secretoHash: "x", sesiones: { create: { tokenHash: "x", origen: "APP", tokenPush: "empleado", expiraEn: new Date("2100-01-01") } } },
    });
    const subida = await admin("POST", `/facturas/${factura.id}`, ARCHIVOS);
    assert.deepEqual([subida.status, subida.factura.estado], [200, "LISTA"], JSON.stringify(subida));
    for (let i = 0; i < 50 && avisos.length === 0; i++) await new Promise((r) => setTimeout(r, 20));
    assert.deepEqual(avisos.map((a) => a.tokenPush), ["dueño"]);

    const guardada = await prisma.factura.findUnique({ where: { id: factura.id } });
    assert.ok(!Buffer.from(guardada.xml).includes("Comprobante")); // cifrada
    assert.equal(b64((await bajar(bajarla)).texto), ARCHIVOS.xml);
    assert.equal(b64((await bajar({ ...bajarla, formato: "PDF" })).texto), ARCHIVOS.pdf);
    assert.equal((await negocio("POST", "/descargas", bajarla, (await otroNegocio()).id)).status, 404);
  });

  test("sin comisión no hay nada que facturar", async () => {
    await prisma.pedido.update({ where: { id: pedido.id }, data: { comisionRestaurante: "0" } });
    assert.equal((await cortar()).status, 201);
    await negocio("PUT", "/facturacion/datos", FISCALES);
    assert.equal((await negocio("POST", "/facturacion/solicitudes", { semana: SEMANA })).status, 409);
  });
});
