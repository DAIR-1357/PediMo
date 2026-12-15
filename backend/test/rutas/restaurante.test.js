const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, verificarParalelismo, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

const DIA = "2026-12-04";

describe("rutas /api/restaurante en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let a; // restaurante con { id, guisado, refresco, inactivo }
  let b;
  let ahora; // reloj del servidor en cada prueba

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma); // tarifas y parámetros del documento, solo en pedimo_test
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api/restaurante`;
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  async function crearRestaurante(nombre) {
    const r = await prisma.restaurante.create({ data: { nombre, direccion: "Centro 1", contacto: "555-0001" } });
    const producto = (datos) => prisma.productoMenu.create({ data: { restauranteId: r.id, ...datos } });
    return {
      id: r.id,
      guisado: await producto({ nombre: `Guisado ${nombre}`, precio: "125.50" }),
      refresco: await producto({ nombre: `Refresco ${nombre}`, precio: "49.00" }),
      inactivo: await producto({ nombre: `Inactivo ${nombre}`, precio: "10.00", activo: false }),
    };
  }

  beforeEach(async () => {
    ahora = new Date("2026-12-04T18:00:00Z"); // viernes a mediodía en México
    await limpiarTablas(prisma);
    a = await crearRestaurante("A");
    b = await crearRestaurante("B");
  });

  async function pedir(ruta, restauranteId, cuerpo, metodo = cuerpo === undefined ? "GET" : "POST") {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: {
        ...(restauranteId !== undefined ? await autorizar(prisma, "RESTAURANTE", restauranteId) : {}),
        ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto) };
  }

  /** Pedido del ejemplo del documento: 2 × $125.50 + $49.00 = $300, a 2 km. */
  const registro = (restaurante, cambios = {}) => ({
    idRegistro: "reg-1",
    dia: DIA,
    distanciaKm: "2.00",
    productos: [
      { productoId: restaurante.guisado.id, cantidad: 2 },
      { productoId: restaurante.refresco.id, cantidad: 1 },
    ],
    clienteNombre: "Cliente Prueba",
    clienteTelefono: "7475550003",
    clienteDireccion: "Calle 2",
    ...cambios,
  });

  // --- Identificación ---

  test("401 sin sesión; 403 si está suspendido", async () => {
    assert.equal((await pedir("/menu")).status, 401);
    assert.equal((await pedir("/pedidos", undefined, registro(a))).status, 401);
    await prisma.restaurante.update({ where: { id: a.id }, data: { estado: "SUSPENDIDO" } });
    assert.equal((await pedir("/menu", a.id)).status, 403);
    assert.equal((await pedir("/pedidos", a.id, registro(a))).status, 403);
  });

  // --- Menú ---

  test("GET /menu: solo productos activos del restaurante, en centavos", async () => {
    const { status, datos } = await pedir("/menu", a.id);
    assert.equal(status, 200);
    assert.deepEqual(datos.productos, [
      { id: a.guisado.id, nombre: "Guisado A", precioCentavos: 12550 },
      { id: a.refresco.id, nombre: "Refresco A", precioCentavos: 4900 },
    ]);
  });

  const editarProducto = (restauranteId, id, cambios) => pedir(`/productos/${id}`, restauranteId, cambios, "PATCH");

  test("productos: alta, edición, desactivar y reactivar se reflejan en lo que se puede pedir", async () => {
    const enMenu = async (id) => (await pedir("/menu", a.id)).datos.productos.find((p) => p.id === id);

    // El negocio es el de la sesión, aunque el cuerpo diga otro.
    const alta = await pedir("/productos", a.id, { nombre: "Taco", precioCentavos: 1550, restauranteId: b.id });
    assert.equal(alta.status, 201);
    const { id } = alta.datos.producto;
    assert.deepEqual(alta.datos.producto, { id, nombre: "Taco", precioCentavos: 1550, activo: true, descripcion: null, seccion: null, orden: 0, imagen: null, esAlcohol: false, ocultoMotivo: null, existencias: null, horario: null });
    assert.equal((await prisma.productoMenu.findUnique({ where: { id } })).restauranteId, a.id);
    assert.equal((await enMenu(id)).precioCentavos, 1550);

    assert.equal((await editarProducto(a.id, id, { nombre: "Taco dorado", precioCentavos: 1800, restauranteId: b.id })).status, 200);
    assert.deepEqual(await enMenu(id), { id, nombre: "Taco dorado", precioCentavos: 1800 });

    assert.equal((await editarProducto(a.id, id, { activo: false })).status, 200);
    assert.equal(await enMenu(id), undefined);
    const { productos } = (await pedir("/productos", a.id)).datos;
    assert.deepEqual(productos.map((p) => [p.nombre, p.activo]), [
      ["Guisado A", true], ["Refresco A", true], ["Inactivo A", false], ["Taco dorado", false],
    ]);
    assert.equal((await editarProducto(a.id, id, { activo: true })).status, 200);
    assert.equal((await enMenu(id)).precioCentavos, 1800);

    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "ProductoMenu" }, orderBy: { id: "asc" } });
    assert.deepEqual(auditoria.map((x) => x.accion), ["ALTA", "EDICION", "EDICION", "EDICION"]);
    assert.ok(auditoria.every((x) => x.usuario === `restaurante:${a.id}` && x.entidadId === String(id)));
    assert.equal(auditoria[1].valorAnterior.nombre, "Taco");
  });

  test("productos: 409 si ya hay uno activo con ese nombre, al crear, renombrar o reactivar", async () => {
    assert.equal((await pedir("/productos", a.id, { nombre: "guisado a", precioCentavos: 100 })).status, 409);
    assert.equal((await editarProducto(a.id, a.refresco.id, { nombre: "GUISADO A" })).status, 409);
    assert.equal((await pedir("/productos", a.id, { nombre: "Inactivo A", precioCentavos: 100 })).status, 201);
    assert.equal((await editarProducto(a.id, a.inactivo.id, { activo: true })).status, 409);
    assert.equal((await pedir("/productos", a.id, { nombre: "Guisado B", precioCentavos: 100 })).status, 201); // el de otro negocio no estorba
  });

  test("productos: doble toque al agregar crea uno solo", async () => {
    const alta = () => pedir("/productos", a.id, { nombre: "Taco", precioCentavos: 1500 });
    assert.deepEqual((await Promise.all([alta(), alta()])).map((r) => r.status).sort(), [201, 409]);
  });

  test("productos: 400 con datos inválidos, 404 con los de otro negocio, 401 sin sesión y 403 suspendido", async () => {
    for (const precioCentavos of [0, -100, 10.5, "1000", undefined, 10_000_000_000]) {
      assert.equal((await pedir("/productos", a.id, { nombre: "Taco", precioCentavos })).status, 400);
    }
    assert.equal((await pedir("/productos", a.id, { nombre: " ", precioCentavos: 100 })).status, 400);
    for (const cambios of [{}, { activo: "no" }, { precioCentavos: 0 }]) {
      assert.equal((await editarProducto(a.id, a.guisado.id, cambios)).status, 400);
    }
    assert.equal((await editarProducto(a.id, "abc", { activo: false })).status, 400);

    assert.equal((await editarProducto(a.id, b.guisado.id, { precioCentavos: 1 })).status, 404);
    assert.equal((await editarProducto(a.id, 999999, { precioCentavos: 1 })).status, 404);
    assert.equal((await editarProducto(undefined, a.guisado.id, { precioCentavos: 1 })).status, 401);
    await prisma.restaurante.update({ where: { id: a.id }, data: { estado: "SUSPENDIDO" } });
    assert.equal((await editarProducto(a.id, a.guisado.id, { precioCentavos: 1 })).status, 403);
    for (const { guisado } of [a, b]) {
      assert.equal((await prisma.productoMenu.findUnique({ where: { id: guisado.id } })).precio.toFixed(2), "125.50");
    }
    assert.equal(await prisma.auditoria.count({ where: { entidad: "ProductoMenu" } }), 0);
  });

  // --- Registro ---

  test("POST /pedidos: $300 a 2 km guarda 330 / 30 / 27 / 3 con precios del menú", async () => {
    // Los montos y el restaurante que mande el cliente se ignoran.
    const cuerpo = registro(a, { montoComida: "1.00", comisionRestaurante: "0", restauranteId: b.id });
    cuerpo.productos[0].precioUnitario = "1.00";
    const { status, datos } = await pedir("/pedidos", a.id, cuerpo);
    assert.equal(status, 201);
    assert.equal(datos.repetido, false);
    assert.equal(datos.pedido.montoComidaCentavos, 30000);
    assert.equal(datos.pedido.totalClienteCentavos, 33000);
    assert.equal(datos.pedido.comisionRestauranteCentavos, 3000);
    assert.equal(datos.pedido.pagadoAnticipado, false);

    const p = await prisma.pedido.findUnique({ where: { id: datos.pedido.id }, include: { productos: { orderBy: { id: "asc" } } } });
    assert.equal(p.restauranteId, a.id);
    assert.equal(p.estado, "PENDIENTE");
    assert.equal(p.dia.toISOString().slice(0, 10), DIA);
    assert.deepEqual(
      [p.montoComida, p.tarifaCliente, p.comisionRestaurante, p.pagoRepartidor, p.comisionEnvio].map((m) => m.toFixed(2)),
      ["300.00", "30.00", "30.00", "27.00", "3.00"]
    );
    assert.deepEqual(p.productos.map((x) => [x.productoId, x.cantidad, x.precioUnitario.toFixed(2)]), [
      [a.guisado.id, 2, "125.50"],
      [a.refresco.id, 1, "49.00"],
    ]);
    assert.match(p.claveEntrega, /^\d{4}$/);

    const [auditoria] = await prisma.auditoria.findMany({ where: { entidad: "Pedido", entidadId: String(p.id) } });
    assert.equal(auditoria.usuario, `restaurante:${a.id}`);
    assert.equal(auditoria.valorNuevo.claveEntrega, undefined);
  });

  test("POST /pedidos/cotizar: mismos montos que el registro, sin guardar nada", async () => {
    const { dia, distanciaKm, productos } = registro(a);
    const { status, datos } = await pedir("/pedidos/cotizar", a.id, { dia, distanciaKm, productos });
    assert.equal(status, 200);
    assert.deepEqual(datos, {
      ok: true,
      montoComidaCentavos: 30000,
      tarifaClienteCentavos: 3000,
      totalClienteCentavos: 33000,
      comisionRestauranteCentavos: 3000,
    });
    assert.equal(await prisma.pedido.count(), 0);

    const { pedido } = (await pedir("/pedidos", a.id, registro(a))).datos;
    for (const [campo, valor] of Object.entries(datos)) if (campo !== "ok") assert.equal(pedido[campo], valor, campo);
  });

  test("POST /pedidos/cotizar: 400 con datos inválidos o fuera de cobertura; 404 con productos de otro restaurante", async () => {
    const { dia, distanciaKm, productos } = registro(a);
    assert.equal((await pedir("/pedidos/cotizar", a.id, {})).status, 400);
    assert.equal((await pedir("/pedidos/cotizar", a.id, { distanciaKm, productos })).status, 400);
    assert.equal((await pedir("/pedidos/cotizar", a.id, { dia, distanciaKm, productos: [] })).status, 400);
    assert.equal((await pedir("/pedidos/cotizar", a.id, { dia, distanciaKm: "4.51", productos })).status, 400);
    assert.equal((await pedir("/pedidos/cotizar", b.id, { dia, distanciaKm, productos })).status, 404);
  });

  // --- Día del pedido ---

  const crearCorte = (restauranteId, lunes, domingo) =>
    prisma.corte.create({
      data: { restauranteId, periodoInicio: new Date(lunes), periodoFin: new Date(domingo), comisionTotal: "0" },
    });

  /** Cotiza y registra con ese día; las dos rutas deben decidir igual. */
  async function probarDia(dia, restaurante = a) {
    const cuerpo = registro(restaurante, { dia, idRegistro: `dia-${restaurante.id}-${dia}-${ahora.getTime()}` });
    const cotizado = await pedir("/pedidos/cotizar", restaurante.id, cuerpo);
    const registrado = await pedir("/pedidos", restaurante.id, cuerpo);
    if (registrado.status === 201) assert.equal(cotizado.status, 200);
    else assert.deepEqual([cotizado.status, cotizado.datos], [registrado.status, registrado.datos]);
    return registrado;
  }

  test("día: hoy, ayer y hace 10 días sin corte se aceptan; mañana da 400", async () => {
    for (const dia of ["2026-12-04", "2026-12-03", "2026-11-24"]) assert.equal((await probarDia(dia)).status, 201, dia);
    const { status, datos } = await probarDia("2026-12-05");
    assert.equal(status, 400);
    assert.match(datos.error, /fecha futura/);
    assert.equal(await prisma.pedido.count(), 3);
  });

  test("día: hace 10 días con corte da 409 con el lunes; el corte de otro restaurante no afecta", async () => {
    await crearCorte(a.id, "2026-11-23", "2026-11-29");
    const { status, datos } = await probarDia("2026-11-24");
    assert.equal(status, 409);
    assert.deepEqual(datos, {
      ok: false,
      error: "La semana del 23 de noviembre de 2026 ya tiene corte; no se pueden registrar pedidos ahí",
      semana: "2026-11-23",
    });
    assert.equal((await probarDia("2026-11-24", b)).status, 201);
    assert.equal(await prisma.pedido.count(), 1);
  });

  test("día: si la semana actual ya tiene corte, solo se aceptan hoy y ayer", async () => {
    await crearCorte(a.id, "2026-11-30", "2026-12-06");
    assert.equal((await probarDia("2026-12-04")).status, 201);
    assert.equal((await probarDia("2026-12-03")).status, 201);
    assert.equal((await probarDia("2026-12-02")).status, 409);
  });

  test("día: la semana cambia a medianoche de México", async () => {
    await crearCorte(a.id, "2026-11-30", "2026-12-06");
    ahora = new Date("2026-12-07T05:59:59Z"); // domingo 11:59 pm
    assert.equal((await probarDia("2026-12-07")).status, 400);
    assert.equal((await probarDia("2026-12-05")).status, 201);
    ahora = new Date("2026-12-07T06:00:00Z"); // lunes 12:00 am
    assert.equal((await probarDia("2026-12-07")).status, 201);
    assert.equal((await probarDia("2026-12-06")).status, 201);
    assert.equal((await probarDia("2026-12-05")).status, 409);
  });

  test("día: reintentar un pedido ya guardado lo devuelve aunque su semana ya tenga corte", async () => {
    const primero = await pedir("/pedidos", a.id, registro(a));
    await crearCorte(a.id, "2026-11-30", "2026-12-06");
    ahora = new Date("2026-12-08T18:00:00Z");
    const segundo = await pedir("/pedidos", a.id, registro(a));
    assert.equal(segundo.status, 200);
    assert.equal(segundo.datos.pedido.id, primero.datos.pedido.id);
  });

  test("POST /pedidos: usa la comisión pactada y los montos no cambian si después cambia el menú", async () => {
    await prisma.restaurante.update({ where: { id: a.id }, data: { comisionPorcentaje: "12.50" } });
    const { datos } = await pedir("/pedidos", a.id, registro(a, { pagadoAnticipado: true }));
    assert.equal(datos.pedido.comisionRestauranteCentavos, 3750);
    assert.equal(datos.pedido.pagadoAnticipado, true);

    await prisma.restaurante.update({ where: { id: a.id }, data: { comisionPorcentaje: "20" } });
    await prisma.productoMenu.update({ where: { id: a.guisado.id }, data: { precio: "999.00" } });
    const detalle = (await pedir(`/pedidos/${datos.pedido.id}`, a.id)).datos.pedido;
    assert.equal(detalle.montoComidaCentavos, 30000);
    assert.equal(detalle.comisionRestauranteCentavos, 3750);
    assert.equal(detalle.productos[0].precioUnitarioCentavos, 12550);
  });

  test("POST /pedidos: 4.50 km se acepta y 4.51 km se rechaza por cobertura", async () => {
    assert.equal((await pedir("/pedidos", a.id, registro(a, { distanciaKm: 4.5 }))).status, 201);
    const { status, datos } = await pedir("/pedidos", a.id, registro(a, { idRegistro: "reg-2", distanciaKm: "4.51" }));
    assert.equal(status, 400);
    assert.match(datos.error, /fuera de la zona de cobertura/);
    assert.equal(await prisma.pedido.count(), 1);
  });

  test("POST /pedidos: el mismo idRegistro no duplica, aunque el producto ya no esté activo", async () => {
    const primero = await pedir("/pedidos", a.id, registro(a));
    await prisma.productoMenu.update({ where: { id: a.guisado.id }, data: { activo: false } });
    const segundo = await pedir("/pedidos", a.id, registro(a));
    assert.equal(segundo.status, 200);
    assert.equal(segundo.datos.repetido, true);
    assert.deepEqual(segundo.datos.pedido, primero.datos.pedido);
    assert.equal(await prisma.pedido.count(), 1);
    assert.equal(await prisma.pedidoProducto.count(), 2);
  });

  test("POST /pedidos: envíos simultáneos con el mismo idRegistro crean un solo pedido", async () => {
    await verificarParalelismo(prisma);
    const respuestas = await Promise.all(Array.from({ length: 5 }, () => pedir("/pedidos", a.id, registro(a))));
    assert.deepEqual(respuestas.map((r) => r.status).sort(), [200, 200, 200, 200, 201]);
    assert.equal(new Set(respuestas.map((r) => r.datos.pedido.id)).size, 1);
    assert.equal(await prisma.pedido.count(), 1);
    assert.equal(await prisma.auditoria.count(), 1);
  });

  test("POST /pedidos: 400 si faltan datos del cliente", async () => {
    for (const campo of ["clienteNombre", "clienteTelefono", "clienteDireccion"]) {
      for (const valor of [undefined, "   ", 5]) {
        const { status, datos } = await pedir("/pedidos", a.id, registro(a, { [campo]: valor }));
        assert.equal(status, 400, `${campo}=${valor}`);
        assert.match(datos.error, /cliente/);
      }
    }
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("POST /pedidos: 400 con los demás datos inválidos", async () => {
    const id = a.guisado.id;
    const casos = [
      { idRegistro: undefined },
      { idRegistro: "x".repeat(101) },
      { clienteNombre: "a\u0000b" },
      { dia: undefined },
      { dia: "2026-02-30" },
      ...[undefined, 0, "-1", "2.001", "abc", [2]].map((distanciaKm) => ({ distanciaKm })),
      { productos: undefined },
      { productos: [] },
      { productos: [null] },
      ...[0, 1.5, "2", 101].map((cantidad) => ({ productos: [{ productoId: id, cantidad }] })),
      { productos: [{ productoId: 9999999999, cantidad: 1 }] },
      { productos: [{ productoId: id, cantidad: 1 }, { productoId: id, cantidad: 1 }] },
      { pagadoAnticipado: "true" },
    ];
    for (const caso of casos) {
      const { status, datos } = await pedir("/pedidos", a.id, registro(a, caso));
      assert.equal(status, 400, JSON.stringify(caso));
      assert.equal(datos.ok, false);
    }
    assert.equal(await prisma.pedido.count(), 0);
  });

  // --- Aislamiento entre restaurantes ---

  test("404 al registrar con productos de otro restaurante o inactivos", async () => {
    for (const producto of [b.guisado, a.inactivo]) {
      const productos = [{ productoId: a.guisado.id, cantidad: 1 }, { productoId: producto.id, cantidad: 1 }];
      assert.equal((await pedir("/pedidos", a.id, registro(a, { productos }))).status, 404);
    }
    assert.equal(await prisma.pedido.count(), 0);
  });

  test("un restaurante no ve pedidos de otro: lista vacía y detalle 404", async () => {
    const { datos } = await pedir("/pedidos", a.id, registro(a));
    const propio = (await pedir("/pedidos", b.id, registro(b, { idRegistro: "reg-b" }))).datos.pedido;

    const lista = (await pedir(`/pedidos?dia=${DIA}`, b.id)).datos.pedidos;
    assert.deepEqual(lista.map((p) => p.id), [propio.id]);

    const ajeno = await pedir(`/pedidos/${datos.pedido.id}`, b.id);
    const inexistente = await pedir("/pedidos/999999", b.id);
    assert.equal(ajeno.status, 404);
    assert.deepEqual(ajeno.datos, inexistente.datos);
  });

  test("409 con un idRegistro usado por otro restaurante, sin mostrar su pedido", async () => {
    await pedir("/pedidos", a.id, registro(a));
    const { status, datos } = await pedir("/pedidos", b.id, registro(b));
    assert.equal(status, 409);
    assert.deepEqual(Object.keys(datos).sort(), ["error", "ok"]);
    assert.equal(await prisma.pedido.count(), 1);
  });

  // --- Consultas ---

  test("GET /pedidos filtra por día; 400 con día o id inválido", async () => {
    await pedir("/pedidos", a.id, registro(a));
    assert.equal((await pedir(`/pedidos?dia=${DIA}`, a.id)).datos.pedidos.length, 1);
    assert.equal((await pedir("/pedidos?dia=2026-12-05", a.id)).datos.pedidos.length, 0);
    for (const ruta of ["/pedidos", "/pedidos?dia=ayer", "/pedidos/abc", "/pedidos/9999999999"]) {
      assert.equal((await pedir(ruta, a.id)).status, 400, ruta);
    }
  });

  test("la clave de entrega solo aparece en el detalle del restaurante dueño", async () => {
    const alta = await pedir("/pedidos", a.id, registro(a));
    const { id } = alta.datos.pedido;
    // Clave distintiva para buscarla en el texto completo de las respuestas.
    await prisma.pedido.update({ where: { id }, data: { claveEntrega: "QZ7K-CLAVE" } });

    assert.equal((await pedir(`/pedidos/${id}`, a.id)).datos.pedido.claveEntrega, "QZ7K-CLAVE");
    const otras = [
      alta,
      await pedir("/pedidos", a.id, registro(a)),
      await pedir(`/pedidos?dia=${DIA}`, a.id),
      await pedir(`/pedidos/${id}`, b.id),
      await pedir("/menu", a.id),
    ];
    for (const r of otras) assert.doesNotMatch(r.texto, /claveEntrega|QZ7K-CLAVE/);
  });
});
