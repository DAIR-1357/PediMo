// Menú que maneja el propio negocio: /api/restaurante/productos. El administrador solo lo consulta.

const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { leerCentavos, leerCambios, auditar, bloquearRestaurante } = require("./admin/comun");

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre del producto", 100) }),
  precioCentavos: (v) => ({ precio: aPesos(leerCentavos(v, "precioCentavos")) }),
  activo: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("activo debe ser verdadero o falso");
    return { activo: v };
  },
};

/** Menú completo, con los desactivados al final. */
const ORDEN_MENU = [{ activo: "desc" }, { nombre: "asc" }, { id: "asc" }];

function presentarProducto(p) {
  return { id: p.id, nombre: p.nombre, precioCentavos: aCentavos(p.precio), activo: p.activo };
}

/** Dos productos activos con el mismo nombre no se distinguen al registrar un pedido. */
async function rechazarProductoRepetido(tx, restauranteId, nombre, exceptoId) {
  const activos = await tx.productoMenu.findMany({ where: { restauranteId, activo: true }, select: { id: true, nombre: true } });
  const buscado = nombre.toLocaleLowerCase("es");
  if (activos.some((p) => p.id !== exceptoId && p.nombre.toLocaleLowerCase("es") === buscado)) {
    throw new ErrorEntrada(`Ya hay un producto activo llamado "${nombre}"`, 409);
  }
}

/** El router ya debe tener identificarRestaurante: el negocio siempre es req.restaurante. */
function registrarMenu(router, prisma) {
  router.get("/productos", async (req, res) => {
    const productos = await prisma.productoMenu.findMany({ where: { restauranteId: req.restaurante.id }, orderBy: ORDEN_MENU });
    res.json({ ok: true, productos: productos.map(presentarProducto) });
  });

  router.post("/productos", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const datos = { ...LECTORES.nombre(req.body?.nombre), ...LECTORES.precioCentavos(req.body?.precioCentavos) };
    const producto = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      await rechazarProductoRepetido(tx, restauranteId, datos.nombre);
      const creado = presentarProducto(await tx.productoMenu.create({ data: { ...datos, restauranteId } }));
      await auditar(tx, {
        entidad: "ProductoMenu",
        entidadId: creado.id,
        accion: "ALTA",
        valorNuevo: { ...creado, restauranteId },
        usuario: `restaurante:${restauranteId}`,
      });
      return creado;
    });
    res.status(201).json({ ok: true, producto });
  });

  // Los productos no se borran, se desactivan: los pedidos anteriores los necesitan y guardan su propio precio.
  router.patch("/productos/:id", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const id = leerId(req.params.id, "del producto");
    const cambios = leerCambios(req.body, LECTORES);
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
        usuario: `restaurante:${restauranteId}`,
      });
      return editado;
    });
    res.json({ ok: true, producto });
  });
}

module.exports = { registrarMenu, presentarProducto, ORDEN_MENU };
