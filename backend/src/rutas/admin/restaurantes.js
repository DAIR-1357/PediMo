// Altas, edición, estado y menú de los restaurantes.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { cargarParametros } = require("../../configuracion");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const {
  leerCentavos,
  leerPorcentaje,
  leerCambios,
  leerCambioEstado,
  auditar,
  bloquearRecurso,
} = require("./comun");

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre", 100) }),
  direccion: (v) => ({ direccion: leerTexto(v, "la dirección", 300) }),
  contacto: (v) => ({ contacto: leerTexto(v, "el contacto", 100) }),
  comisionPorcentaje: (v) => ({ comisionPorcentaje: leerPorcentaje(v, "comisionPorcentaje") }),
};

const LECTORES_PRODUCTO = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre del producto", 100) }),
  precioCentavos: (v) => ({ precio: aPesos(leerCentavos(v, "precioCentavos")) }),
  activo: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("activo debe ser verdadero o falso");
    return { activo: v };
  },
};

function presentarRestaurante(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    direccion: r.direccion,
    contacto: r.contacto,
    comisionPorcentaje: r.comisionPorcentaje.toFixed(2),
    estado: r.estado,
    fechaAlta: r.fechaAlta.toISOString(),
  };
}

function presentarProducto(p) {
  return { id: p.id, nombre: p.nombre, precioCentavos: aCentavos(p.precio), activo: p.activo };
}

/** Bloquea la fila y la devuelve. Lanza 404 si no existe. */
async function bloquearRestaurante(tx, id) {
  await tx.$queryRaw`SELECT id FROM restaurantes WHERE id = ${id} FOR UPDATE`;
  const restaurante = await tx.restaurante.findUnique({ where: { id } });
  if (!restaurante) throw new ErrorEntrada("Restaurante no encontrado", 404);
  return restaurante;
}

/** Compara sin distinguir mayúsculas. */
const igual = (a, b) => a.toLocaleLowerCase("es") === b.toLocaleLowerCase("es");

async function rechazarRestauranteRepetido(tx, { nombre, direccion }, exceptoId) {
  const todos = await tx.restaurante.findMany({ select: { id: true, nombre: true, direccion: true } });
  const repetido = todos.find((r) => r.id !== exceptoId && igual(r.nombre, nombre) && igual(r.direccion, direccion));
  if (repetido) throw new ErrorEntrada(`Ya existe ese restaurante en esa dirección (número ${repetido.id})`, 409);
}

/** Dos productos activos con el mismo nombre no se distinguen al registrar un pedido. */
async function rechazarProductoRepetido(tx, restauranteId, nombre, exceptoId) {
  const activos = await tx.productoMenu.findMany({ where: { restauranteId, activo: true }, select: { id: true, nombre: true } });
  if (activos.some((p) => p.id !== exceptoId && igual(p.nombre, nombre))) {
    throw new ErrorEntrada(`Ya hay un producto activo llamado "${nombre}"`, 409);
  }
}

function registrarRestaurantes(router, prisma) {
  router.get("/restaurantes", async (req, res) => {
    const restaurantes = await prisma.restaurante.findMany({ orderBy: [{ nombre: "asc" }, { id: "asc" }] });
    res.json({ ok: true, restaurantes: restaurantes.map(presentarRestaurante) });
  });

  // Sin comisionPorcentaje se usa el porcentaje general vigente.
  router.post("/restaurantes", async (req, res) => {
    const c = req.body ?? {};
    const datos = {
      ...LECTORES.nombre(c.nombre),
      ...LECTORES.direccion(c.direccion),
      ...LECTORES.contacto(c.contacto),
      ...(c.comisionPorcentaje === undefined
        ? { comisionPorcentaje: (await cargarParametros(prisma)).comisionRestaurantePorcentaje }
        : LECTORES.comisionPorcentaje(c.comisionPorcentaje)),
    };
    const restaurante = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "restaurantes");
      await rechazarRestauranteRepetido(tx, datos);
      const creado = presentarRestaurante(await tx.restaurante.create({ data: datos }));
      await auditar(tx, { entidad: "Restaurante", entidadId: creado.id, accion: "ALTA", valorNuevo: creado });
      return creado;
    });
    res.status(201).json({ ok: true, restaurante });
  });

  // La comisión nueva aplica a los pedidos que se registren después: cada pedido guarda la suya.
  router.patch("/restaurantes/:id", async (req, res) => {
    const id = leerId(req.params.id, "del restaurante");
    const cambios = leerCambios(req.body, LECTORES);
    const restaurante = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "restaurantes");
      const anterior = await bloquearRestaurante(tx, id);
      await rechazarRestauranteRepetido(tx, { ...anterior, ...cambios }, id);
      const editado = presentarRestaurante(await tx.restaurante.update({ where: { id }, data: cambios }));
      await auditar(tx, {
        entidad: "Restaurante",
        entidadId: id,
        accion: "EDICION",
        valorAnterior: presentarRestaurante(anterior),
        valorNuevo: editado,
      });
      return editado;
    });
    res.json({ ok: true, restaurante });
  });

  // Suspendido o de baja ya no puede registrar pedidos; los que están en curso continúan.
  router.post("/restaurantes/:id/estado", async (req, res) => {
    const id = leerId(req.params.id, "del restaurante");
    const { estado, motivo } = leerCambioEstado(req.body);
    const respuesta = await prisma.$transaction(async (tx) => {
      const anterior = await bloquearRestaurante(tx, id);
      const pedidosEnCurso = await tx.pedido.count({
        where: { restauranteId: id, estado: { in: ["PENDIENTE", "ASIGNADO", "RECOGIDO"] } },
      });
      if (anterior.estado === estado) return { restaurante: presentarRestaurante(anterior), pedidosEnCurso };
      const actual = await tx.restaurante.update({ where: { id }, data: { estado } });
      await auditar(tx, {
        entidad: "Restaurante",
        entidadId: id,
        accion: `ESTADO ${anterior.estado} → ${estado}`,
        valorAnterior: { estado: anterior.estado },
        valorNuevo: { estado, motivo },
      });
      return { restaurante: presentarRestaurante(actual), pedidosEnCurso };
    });
    res.json({ ok: true, ...respuesta });
  });

  // --- Menú ---

  router.get("/restaurantes/:id/menu", async (req, res) => {
    const id = leerId(req.params.id, "del restaurante");
    const restaurante = await prisma.restaurante.findUnique({
      where: { id },
      include: { productos: { orderBy: [{ activo: "desc" }, { nombre: "asc" }, { id: "asc" }] } },
    });
    if (!restaurante) throw new ErrorEntrada("Restaurante no encontrado", 404);
    res.json({
      ok: true,
      restaurante: presentarRestaurante(restaurante),
      productos: restaurante.productos.map(presentarProducto),
    });
  });

  router.post("/restaurantes/:id/menu", async (req, res) => {
    const restauranteId = leerId(req.params.id, "del restaurante");
    const datos = {
      ...LECTORES_PRODUCTO.nombre(req.body?.nombre),
      ...LECTORES_PRODUCTO.precioCentavos(req.body?.precioCentavos),
    };
    const producto = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      await rechazarProductoRepetido(tx, restauranteId, datos.nombre);
      const creado = presentarProducto(await tx.productoMenu.create({ data: { ...datos, restauranteId } }));
      await auditar(tx, {
        entidad: "ProductoMenu",
        entidadId: creado.id,
        accion: "ALTA",
        valorNuevo: { ...creado, restauranteId },
      });
      return creado;
    });
    res.status(201).json({ ok: true, producto });
  });

  // Los productos no se borran, se desactivan: los pedidos anteriores los necesitan y guardan su propio precio.
  router.patch("/restaurantes/:id/menu/:productoId", async (req, res) => {
    const restauranteId = leerId(req.params.id, "del restaurante");
    const id = leerId(req.params.productoId, "del producto");
    const cambios = leerCambios(req.body, LECTORES_PRODUCTO);
    const producto = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.productoMenu.findFirst({ where: { id, restauranteId } });
      if (!anterior) throw new ErrorEntrada("Producto no encontrado", 404);
      const { activo, nombre } = { ...anterior, ...cambios };
      if (activo) await rechazarProductoRepetido(tx, restauranteId, nombre, id);
      const editado = presentarProducto(await tx.productoMenu.update({ where: { id }, data: cambios }));
      await auditar(tx, {
        entidad: "ProductoMenu",
        entidadId: id,
        accion: "EDICION",
        valorAnterior: presentarProducto(anterior),
        valorNuevo: editado,
      });
      return editado;
    });
    res.json({ ok: true, producto });
  });
}

module.exports = { registrarRestaurantes };
