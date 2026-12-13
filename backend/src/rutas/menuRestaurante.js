// Menú que maneja el propio negocio: /api/restaurante/productos. El administrador solo lo consulta.

const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { leerCentavos, leerCambios, auditar, bloquearRestaurante } = require("./admin/comun");
const { guardarImagen, borrarSiHuerfana, urlImagen } = require("../imagenes");

/** Texto opcional: null o "" lo borran. */
function leerOpcional(valor, nombre, maximo) {
  if (valor === null || (typeof valor === "string" && valor.trim() === "")) return null;
  return leerTexto(valor, nombre, maximo);
}

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre del producto", 100) }),
  precioCentavos: (v) => ({ precio: aPesos(leerCentavos(v, "precioCentavos")) }),
  activo: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("activo debe ser verdadero o falso");
    return { activo: v };
  },
  // Lo que ve el cliente en la app.
  descripcion: (v) => ({ descripcion: leerOpcional(v, "la descripción", 300) }),
  seccion: (v) => ({ seccion: leerOpcional(v, "la sección", 40) }),
  orden: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > 9999) throw new ErrorEntrada("orden debe ser un entero de 0 a 9999");
    return { orden: v };
  },
};

/** Campos opcionales que se pueden mandar al crear. */
const OPCIONALES_ALTA = ["descripcion", "seccion", "orden"];

/** Menú completo, con los desactivados al final. */
const ORDEN_MENU = [{ activo: "desc" }, { nombre: "asc" }, { id: "asc" }];

function presentarProducto(p) {
  return {
    id: p.id,
    nombre: p.nombre,
    precioCentavos: aCentavos(p.precio),
    activo: p.activo,
    descripcion: p.descripcion ?? null,
    seccion: p.seccion ?? null,
    orden: p.orden ?? 0,
    imagen: urlImagen(p.imagenId ?? null),
  };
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
    for (const campo of OPCIONALES_ALTA) {
      if (req.body?.[campo] !== undefined) Object.assign(datos, LECTORES[campo](req.body[campo]));
    }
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

  // Foto del producto para la app del cliente. imagen: JPEG en base64; null la quita.
  router.put("/productos/:id/imagen", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const id = leerId(req.params.id, "del producto");
    const base64 = req.body?.imagen;
    if (base64 !== null && typeof base64 !== "string") throw new ErrorEntrada("Falta la imagen");
    const producto = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.productoMenu.findFirst({ where: { id, restauranteId } });
      if (!anterior) throw new ErrorEntrada("Producto no encontrado", 404);
      const imagenId = base64 === null ? null : await guardarImagen(tx, base64, "del producto");
      const editado = await tx.productoMenu.update({ where: { id }, data: { imagenId } });
      await borrarSiHuerfana(tx, anterior.imagenId);
      return presentarProducto(editado);
    });
    res.json({ ok: true, producto });
  });
}

module.exports = { registrarMenu, presentarProducto, ORDEN_MENU };
