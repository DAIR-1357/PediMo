// Opciones por producto: el negocio las crea, el catálogo las muestra y el pedido las cobra.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

describe("opciones por producto en pedimo_test", () => {
  let prisma, servidor, base, negocio, pizza, agua, ana, casa;
  const ahora = new Date("2026-12-14T18:00:00Z"); // lunes 12:00 en México

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    await limpiarTablas(prisma);
    const punto = { latitud: "17.666000", longitud: "-99.380000" };
    negocio = await prisma.restaurante.create({ data: { nombre: "Pizzería", direccion: "Centro 1", contacto: "Rosa", recibePedidosApp: true, abierto: true, ...punto } });
    pizza = await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: "Pizza", precio: "100.00" } });
    agua = await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: "Agua", precio: "20.00" } });
    ana = await prisma.cliente.create({ data: { nombre: "Ana", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", latitud: "17.676000", longitud: "-99.380000" } });
  });

  async function llamar(ruta, { rol, id, cuerpo, metodo } = {}) {
    const r = await fetch(base + ruta, {
      method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
      headers: { ...(rol ? await autorizar(prisma, rol, id) : {}), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const comoNegocio = (ruta, opciones = {}) => llamar(`/restaurante${ruta}`, { rol: "RESTAURANTE", id: negocio.id, ...opciones });
  const comoAna = (ruta, cuerpo) => llamar(`/cliente/cuenta${ruta}`, { rol: "CLIENTE", id: ana.id, cuerpo });
  const guardar = (grupos, id = pizza.id) => comoNegocio(`/productos/${id}/opciones`, { metodo: "PUT", cuerpo: { grupos } });
  const opcion = (nombre, precioExtraCentavos = 0) => ({ nombre, precioExtraCentavos });
  const GRUPOS = [
    { nombre: "Tamaño", minimo: 1, maximo: 1, opciones: [opcion("Chica"), opcion("Grande", 4000)] },
    { nombre: "Extras", minimo: 0, maximo: 2, opciones: [opcion("Queso", 1000), opcion("Piña", 500)] },
  ];
  /** Guarda GRUPOS. @returns { grupos, chica, grande, queso } ids de las opciones */
  async function conOpciones() {
    const { status, datos } = await guardar(GRUPOS);
    assert.equal(status, 200, JSON.stringify(datos));
    const [tamano, extras] = datos.producto.grupos;
    return { grupos: datos.producto.grupos, chica: tamano.opciones[0].id, grande: tamano.opciones[1].id, queso: extras.opciones[0].id };
  }
  const solicitud = (productos) => ({ restauranteId: negocio.id, direccionId: casa.id, productos });

  test("el negocio las guarda y el catálogo las muestra; editar conserva los ids y quitar desactiva", async () => {
    const { grupos } = await conOpciones();
    const { datos } = await llamar(`/catalogo/negocios/${negocio.id}`);
    const productos = datos.negocio.secciones[0].productos;
    assert.deepEqual(productos.find((p) => p.id === pizza.id).grupos, grupos);
    assert.deepEqual(productos.find((p) => p.id === agua.id).grupos, []);

    const [tamano] = grupos;
    const editado = await guardar([{ ...tamano, nombre: "Medida", opciones: [{ ...tamano.opciones[1], precioExtraCentavos: 5000 }, opcion("Familiar", 9000)] }]);
    const [medida, ...otros] = editado.datos.producto.grupos;
    assert.deepEqual([medida.id, medida.nombre, otros.length], [tamano.id, "Medida", 0]);
    assert.deepEqual(medida.opciones.map((o) => [o.nombre, o.precioExtraCentavos]), [["Grande", 5000], ["Familiar", 9000]]);
    assert.equal(medida.opciones[0].id, tamano.opciones[1].id);
    assert.equal(await prisma.grupoOpciones.count(), 2, "el que se quitó sigue en la base");
    assert.deepEqual((await guardar([])).datos.producto.grupos, []);
  });

  test("rechaza grupos mal hechos, ids ajenos y productos de otro negocio", async () => {
    const { grupos } = await conOpciones();
    const [g] = GRUPOS;
    for (const malo of [
      undefined, [{ ...g, opciones: [] }], [{ ...g, maximo: 3 }], [{ ...g, minimo: 2 }], [{ ...g, nombre: " " }], [g, { ...g, nombre: "tamaño" }], [null],
      [{ ...g, opciones: [opcion("Chica"), opcion("chica")] }], [{ ...g, opciones: [opcion("Chica", -1)] , maximo: 1 }], [{ ...g, opciones: [opcion("Chica", 1.5)] }],
    ]) assert.equal((await guardar(malo)).status, 400, JSON.stringify(malo));
    assert.equal((await guardar(grupos, agua.id)).status, 409, "son de la pizza");
    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "X", contacto: "Y" } });
    assert.equal((await llamar(`/restaurante/productos/${pizza.id}/opciones`, { rol: "RESTAURANTE", id: otro.id, metodo: "PUT", cuerpo: { grupos: [] } })).status, 404);
    assert.equal((await comoNegocio("/productos")).datos.productos.find((p) => p.id === pizza.id).grupos.length, 2);
  });

  test("cobra los extras y guarda lo elegido; el mismo producto va en dos renglones", async () => {
    const { grupos, chica, grande, queso } = await conOpciones();
    await prisma.promocion.create({ data: { restauranteId: negocio.id, nombre: "Lunes", porcentaje: 20, inicio: new Date("2026-12-14"), fin: new Date("2026-12-14"), todoElMenu: true } });
    const productos = [
      { productoId: pizza.id, cantidad: 2, opciones: [queso, grande] }, // ($80 + $50) × 2
      { productoId: pizza.id, cantidad: 1, opciones: [chica] }, // $80
    ];
    const { datos: { cotizacion } } = await comoAna("/cotizar", solicitud(productos));
    assert.equal(cotizacion.montoComidaCentavos, 34000);
    assert.equal(cotizacion.descuentoCentavos, 6000, "20% de $100, tres veces: los extras no bajan");

    // Más del tope de cliente nuevo: se le quita para esta prueba.
    await prisma.pedido.createMany({ data: [1, 2].map(() => ({
      restauranteId: negocio.id, dia: new Date("2026-12-01"), clienteNombre: "Ana", clienteTelefono: "7471112233", clienteDireccion: "x", claveEntrega: "1", montoComida: 1, distanciaKm: 1,
      tarifaCliente: 20, pagoRepartidor: 18, comisionEnvio: 2, comisionRestaurante: 0, estado: "ENTREGADO", origen: "APP", clienteId: ana.id, destinoLatitud: 17, destinoLongitud: -99,
    })) });
    const creado = await comoAna("/pedidos", { idRegistro: "op-1", ...solicitud(productos) });
    assert.equal(creado.status, 201, JSON.stringify(creado.datos));
    const { pedido } = creado.datos;
    assert.deepEqual(pedido.productos.map((p) => [p.precioUnitarioCentavos, p.precioListaCentavos, p.opciones.map((o) => o.nombre)]), [[13000, 15000, ["Grande", "Queso"]], [8000, 10000, ["Chica"]]]);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).comisionRestaurante.toFixed(2), "34.00");

    // El pedido conserva lo que se vio al pedir aunque el negocio lo cambie.
    await guardar([{ ...grupos[0], opciones: [{ id: grande, nombre: "XL", precioExtraCentavos: 9900 }] }]);
    const delNegocio = (await comoNegocio(`/pedidos/${pedido.id}`)).datos.pedido.productos[0];
    assert.deepEqual(delNegocio.opciones.map((o) => [o.grupo, o.nombre, o.precioExtraCentavos]), [["Tamaño", "Grande", 4000], ["Extras", "Queso", 1000]]);
  });

  test("no cotiza si falta lo obligatorio, hay de más, ya no existe o el renglón se repite", async () => {
    const { grupos, chica, grande } = await conOpciones();
    const cotizar = (...productos) => comoAna("/cotizar", solicitud(productos.map((p) => ({ productoId: pizza.id, cantidad: 1, ...p }))));
    const sinTamano = await cotizar({});
    assert.deepEqual([sinTamano.status, sinTamano.datos.productoId], [409, pizza.id]);
    assert.match(sinTamano.datos.error, /Elige una opción de Tamaño/);
    assert.equal((await cotizar({ opciones: [chica, grande] })).status, 409);
    assert.equal((await cotizar({ productoId: agua.id, opciones: [chica] })).status, 409, "la opción es de otro producto");
    assert.equal((await cotizar({ opciones: [chica] }, { opciones: [chica] })).status, 400);
    for (const opciones of ["x", [chica, chica], [1.5], [null]]) assert.equal((await cotizar({ opciones })).status, 400);
    await guardar([{ ...grupos[0], opciones: [grupos[0].opciones[0]] }]);
    const quitada = await cotizar({ opciones: [grande] });
    assert.equal(quitada.status, 409);
    assert.equal((await cotizar({ opciones: [chica] })).status, 200);
  });
});
