const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { LIMITES_IP } = require("../../src/limiteIp");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar } = require("../ayudantes/baseDatos");

// Lo mínimo que src/fotos.js acepta como JPEG: empieza con FFD8FF y termina con FFD9.
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0xff, 0xd9]).toString("base64");

describe("catálogo de la app del cliente en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let comida;
  let farmacia;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    servidor = crearApp(prisma, { ahora: () => ahora }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
    comida = await prisma.categoria.findUnique({ where: { nombre: "Comida" } });
    farmacia = await prisma.categoria.findUnique({ where: { nombre: "Farmacia" } });
  });

  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z"); // lunes 12:00 en México
    await limpiarTablas(prisma);
  });

  const UBICACION = { latitud: "17.666000", longitud: "-99.380000" };

  async function crearNegocio(nombre, datos = {}) {
    return prisma.restaurante.create({
      data: {
        nombre,
        direccion: "Centro 1",
        contacto: "Persona Privada 7470000000",
        recibePedidosApp: true,
        abierto: true,
        categoriaId: comida.id,
        ...UBICACION,
        ...datos,
      },
    });
  }

  async function pedir(ruta, { restauranteId, cuerpo, metodo } = {}) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo ?? (cuerpo === undefined ? "GET" : "POST"),
      headers: {
        ...(restauranteId !== undefined ? await autorizar(prisma, "RESTAURANTE", restauranteId) : {}),
        ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, datos: JSON.parse(texto), texto };
  }

  test("lista solo negocios activos, visibles en la app y con ubicación; abiertos primero", async () => {
    await crearNegocio("Zacatecana");
    await crearNegocio("Antojitos Cerrado", { abierto: false });
    await crearNegocio("Sin App", { recibePedidosApp: false });
    await crearNegocio("Sin Mapa", { latitud: null, longitud: null });
    await crearNegocio("Suspendido", { estado: "SUSPENDIDO" });

    const { status, datos, texto } = await pedir("/catalogo/negocios");
    assert.equal(status, 200);
    assert.deepEqual(datos.negocios.map((n) => [n.nombre, n.abierto]), [["Zacatecana", true], ["Antojitos Cerrado", false]]);
    const [primero] = datos.negocios;
    assert.equal(primero.envioDesdeCentavos, 2000, "tarifa del primer tramo del seed");
    assert.deepEqual(primero.categoria, { id: comida.id, nombre: "Comida" });
    assert.ok(!texto.includes("Persona Privada"), "nunca expone el contacto");
    assert.ok(!texto.includes("comision"), "nunca expone la comisión");
  });

  test("filtra por categoría y por texto; las categorías vacías no se listan", async () => {
    await crearNegocio("Tacos Don Beto");
    await crearNegocio("Farmacia Atliaca", { categoriaId: farmacia.id });

    const porCategoria = await pedir(`/catalogo/negocios?categoria=${farmacia.id}`);
    assert.deepEqual(porCategoria.datos.negocios.map((n) => n.nombre), ["Farmacia Atliaca"]);
    const porTexto = await pedir("/catalogo/negocios?q=tacos");
    assert.deepEqual(porTexto.datos.negocios.map((n) => n.nombre), ["Tacos Don Beto"]);

    const { datos } = await pedir("/catalogo/categorias");
    assert.deepEqual(datos.categorias.map((c) => c.nombre), ["Comida", "Farmacia"]);

    assert.equal((await pedir("/catalogo/negocios?categoria=abc")).status, 400);
  });

  test("negocio con menú activo agrupado por sección y en el orden del negocio", async () => {
    const r = await crearNegocio("Fonda");
    await prisma.productoMenu.createMany({
      data: [
        { restauranteId: r.id, nombre: "Agua", precio: "20.00", seccion: "Bebidas", orden: 2 },
        { restauranteId: r.id, nombre: "Taco", precio: "15.50", seccion: "Tacos", orden: 1, descripcion: "De pastor" },
        { restauranteId: r.id, nombre: "Pan", precio: "8.00", orden: 3 },
        { restauranteId: r.id, nombre: "Viejo", precio: "1.00", activo: false },
      ],
    });
    const { status, datos } = await pedir(`/catalogo/negocios/${r.id}`);
    assert.equal(status, 200);
    assert.deepEqual(
      datos.negocio.secciones.map((s) => [s.nombre, s.productos.map((p) => p.nombre)]),
      [["Tacos", ["Taco"]], ["Bebidas", ["Agua"]], ["Menú", ["Pan"]]]
    );
    const taco = datos.negocio.secciones[0].productos[0];
    assert.deepEqual(taco, { id: taco.id, nombre: "Taco", descripcion: "De pastor", precioCentavos: 1550, precioListaCentavos: null, descuentoPorcentaje: null, imagen: null, esAlcohol: false, quedan: null, fueraDeHorario: null, grupos: [] });

    assert.equal((await pedir(`/catalogo/negocios/${r.id + 1000}`)).status, 404);
    await prisma.restaurante.update({ where: { id: r.id }, data: { recibePedidosApp: false } });
    assert.equal((await pedir(`/catalogo/negocios/${r.id}`)).status, 404, "un negocio fuera de la app no se puede abrir");
  });

  test("fuera de horario aparece cerrado con la siguiente apertura", async () => {
    await crearNegocio("Cenaduría", { horario: { 1: [["18:00", "23:00"]] } });
    const { datos } = await pedir("/catalogo/negocios");
    assert.equal(datos.negocios[0].abierto, false);
    assert.deepEqual(datos.negocios[0].abre, { dia: "lunes", hora: "18:00", hoy: true });
  });

  test("buscar encuentra negocios y productos; vacío devuelve listas vacías", async () => {
    const r = await crearNegocio("Pizzería");
    await crearNegocio("Tortas");
    await prisma.productoMenu.create({ data: { restauranteId: r.id, nombre: "Torta de pizza", precio: "50.00" } });
    const { datos } = await pedir("/catalogo/buscar?q=TORTA");
    assert.deepEqual(datos.negocios.map((n) => n.nombre), ["Tortas"]);
    assert.deepEqual(datos.productos.map((p) => [p.nombre, p.negocio.nombre]), [["Torta de pizza", "Pizzería"]]);
    assert.deepEqual((await pedir("/catalogo/buscar?q=")).datos, { ok: true, negocios: [], productos: [] });
    assert.equal((await pedir(`/catalogo/buscar?q=${"x".repeat(61)}`)).status, 400);
  });

  test("buscar perdona acentos y errores, y encuentra negocios por su categoría", async () => {
    const farmacia = await prisma.categoria.upsert({ where: { nombre: "Farmacia" }, update: {}, create: { nombre: "Farmacia", icono: "tienda" } });
    const cafe = await crearNegocio("Café Olé");
    await crearNegocio("San José", { categoriaId: farmacia.id });
    await prisma.productoMenu.create({ data: { restauranteId: cafe.id, nombre: "Hamburguesa", precio: "50.00" } });
    await prisma.productoMenu.create({ data: { restauranteId: cafe.id, nombre: "Hamburguesa vieja", precio: "50.00", activo: false } });
    const buscar = async (q) => {
      const { datos } = await pedir(`/catalogo/buscar?q=${encodeURIComponent(q)}`);
      return [datos.negocios.map((n) => n.nombre), datos.productos.map((p) => p.nombre)];
    };
    assert.deepEqual(await buscar("cafe ole"), [["Café Olé"], []]);
    assert.deepEqual(await buscar("hamburgesa"), [[], ["Hamburguesa"]]);
    assert.deepEqual(await buscar("farmasia"), [["San José"], []]);
    assert.deepEqual((await pedir("/catalogo/negocios?q=cafe")).datos.negocios.map((n) => n.nombre), ["Café Olé"]);
  });

  test("la búsqueda tiene un máximo por minuto y por conexión; ver la lista no", async () => {
    const otro = crearApp(prisma, { ahora: () => ahora, limitesIp: { busqueda: { ...LIMITES_IP.busqueda, maximo: 2 } } }).listen(0);
    try {
      await new Promise((r) => otro.once("listening", r));
      const ver = async (ruta) => (await fetch(`http://127.0.0.1:${otro.address().port}/api/catalogo${ruta}`)).status;
      assert.deepEqual([await ver("/buscar?q=taco"), await ver("/negocios?q=taco"), await ver("/buscar?q=taco"), await ver("/negocios?q=taco")], [200, 200, 429, 429]);
      assert.deepEqual([await ver("/negocios"), await ver("/buscar?q=")], [200, 200]);
      ahora = new Date(ahora.getTime() + 60_000);
      assert.equal(await ver("/buscar?q=taco"), 200);
    } finally {
      await new Promise((r) => otro.close(r));
    }
  });

  test("las respuestas no dicen con qué está hecho el servidor ni dejan adivinar el tipo de archivo", async () => {
    for (const ruta of ["/app", "/catalogo/negocios", "/no-existe"]) {
      const { headers } = await fetch(base + ruta);
      assert.deepEqual([headers.get("x-powered-by"), headers.get("x-content-type-options")], [null, "nosniff"], ruta);
    }
  });

  test("el negocio configura su tienda, sube portada y foto de producto, y el catálogo las sirve", async () => {
    const r = await crearNegocio("Fonda", { recibePedidosApp: false, abierto: false });
    const producto = await prisma.productoMenu.create({ data: { restauranteId: r.id, nombre: "Pozole", precio: "90.00" } });

    const tienda = await pedir("/restaurante/tienda", {
      restauranteId: r.id,
      metodo: "PATCH",
      cuerpo: { abierto: true, recibePedidosApp: true, aceptaReglasMenu: true, horario: { 1: [["08:00", "20:00"]] }, tiempoPreparacionMin: 30 },
    });
    assert.equal(tienda.status, 200, tienda.texto);
    assert.equal(tienda.datos.tienda.abiertoAhora, true);
    assert.equal(tienda.datos.tienda.tiempoPreparacionMin, 30);

    const portada = await pedir("/restaurante/imagenes/portada", { restauranteId: r.id, metodo: "PUT", cuerpo: { imagen: JPEG } });
    assert.equal(portada.status, 200, portada.texto);
    const url = portada.datos.tienda.portada;
    assert.match(url, /^\/api\/catalogo\/imagenes\/[0-9a-f-]{36}$/);

    const foto = await pedir(`/restaurante/productos/${producto.id}/imagen`, { restauranteId: r.id, metodo: "PUT", cuerpo: { imagen: JPEG } });
    assert.equal(foto.status, 200, foto.texto);

    const imagen = await fetch(`${base}${url.slice(4)}`);
    assert.equal(imagen.status, 200);
    assert.equal(imagen.headers.get("content-type"), "image/jpeg");
    assert.deepEqual(Buffer.from(await imagen.arrayBuffer()), Buffer.from(JPEG, "base64"));

    // Reemplazar borra la anterior si ya nadie la usa.
    const otra = await pedir("/restaurante/imagenes/portada", { restauranteId: r.id, metodo: "PUT", cuerpo: { imagen: JPEG } });
    assert.notEqual(otra.datos.tienda.portada, url);
    assert.equal((await fetch(`${base}${url.slice(4)}`)).status, 404);

    const { datos } = await pedir(`/catalogo/negocios/${r.id}`);
    assert.equal(datos.negocio.portada, otra.datos.tienda.portada);
    assert.equal(datos.negocio.secciones[0].productos[0].imagen, foto.datos.producto.imagen);
  });

  test("la tienda rechaza datos inválidos y aparecer en la app sin ubicación", async () => {
    const r = await crearNegocio("Fonda", { recibePedidosApp: false, latitud: null, longitud: null });
    const sinMapa = await pedir("/restaurante/tienda", { restauranteId: r.id, metodo: "PATCH", cuerpo: { recibePedidosApp: true } });
    assert.equal(sinMapa.status, 409);
    assert.match(sinMapa.datos.error, /ubicación/);
    const malHorario = await pedir("/restaurante/tienda", { restauranteId: r.id, metodo: "PATCH", cuerpo: { horario: { 1: [["9", "10"]] } } });
    assert.equal(malHorario.status, 400);
    const malTiempo = await pedir("/restaurante/tienda", { restauranteId: r.id, metodo: "PATCH", cuerpo: { tiempoPreparacionMin: 500 } });
    assert.equal(malTiempo.status, 400);
    const malaImagen = await pedir("/restaurante/imagenes/portada", { restauranteId: r.id, metodo: "PUT", cuerpo: { imagen: "aG9sYQ==" } });
    assert.equal(malaImagen.status, 400);
    const otroTipo = await pedir("/restaurante/imagenes/fondo", { restauranteId: r.id, metodo: "PUT", cuerpo: { imagen: JPEG } });
    assert.equal(otroTipo.status, 404);
    const sinSesion = await pedir("/restaurante/tienda", { metodo: "PATCH", cuerpo: { abierto: true } });
    assert.equal(sinSesion.status, 401);
  });

  test("el producto acepta descripción, sección y orden al crearlo y editarlo", async () => {
    const r = await crearNegocio("Fonda");
    const alta = await pedir("/restaurante/productos", {
      restauranteId: r.id,
      cuerpo: { nombre: "Tamal", precioCentavos: 1800, descripcion: "De rajas", seccion: "Desayunos", orden: 4 },
    });
    assert.equal(alta.status, 201, alta.texto);
    assert.deepEqual(
      { d: alta.datos.producto.descripcion, s: alta.datos.producto.seccion, o: alta.datos.producto.orden },
      { d: "De rajas", s: "Desayunos", o: 4 }
    );
    const edicion = await pedir(`/restaurante/productos/${alta.datos.producto.id}`, {
      restauranteId: r.id,
      metodo: "PATCH",
      cuerpo: { descripcion: "", seccion: null },
    });
    assert.equal(edicion.datos.producto.descripcion, null);
    assert.equal(edicion.datos.producto.seccion, null);
    const mal = await pedir(`/restaurante/productos/${alta.datos.producto.id}`, { restauranteId: r.id, metodo: "PATCH", cuerpo: { orden: -1 } });
    assert.equal(mal.status, 400);
  });
});
