// Altas, edición y estado de los restaurantes, y consulta de su menú.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { cargarParametros } = require("../../configuracion");
const { INCLUIR_FOTOS, borrarDocumentos } = require("../../fotos");
const { leerGiro, leerUbicacion, presentarNegocio } = require("../../perfiles");
const { presentarProducto, ORDEN_MENU } = require("../menuRestaurante");
const { MENU } = require("../../avisos/destinos");
const {
  leerPorcentaje,
  leerCambios,
  leerCambioEstado,
  auditar,
  INCLUIR_ACCESO,
  leerAcceso,
  exigirNoEliminada,
  bloquearRecurso,
  bloquearRestaurante,
} = require("./comun");

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre", 100) }),
  direccion: (v) => ({ direccion: leerTexto(v, "la dirección", 300) }),
  contacto: (v) => ({ contacto: leerTexto(v, "el contacto", 100) }),
  comisionPorcentaje: (v) => ({ comisionPorcentaje: leerPorcentaje(v, "comisionPorcentaje") }),
  giro: (v) => ({ giro: leerGiro(v) }),
  ubicacion: leerUbicacion,
  preciosConIva: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("preciosConIva debe ser verdadero o falso");
    return { preciosConIva: v };
  },
  // Después de revisar su permiso. También debe estar encendido en Reglas.
  alcoholAutorizado: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("alcoholAutorizado debe ser verdadero o falso");
    return { alcoholAutorizado: v };
  },
};

function presentarRestaurante(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    direccion: r.direccion,
    contacto: r.contacto,
    ...presentarNegocio(r),
    comisionPorcentaje: r.comisionPorcentaje.toFixed(2),
    preciosConIva: r.preciosConIva, // cambia la base de sus retenciones
    alcoholAutorizado: r.alcoholAutorizado,
    estado: r.estado,
    fechaAlta: r.fechaAlta.toISOString(),
  };
}

/** Compara sin distinguir mayúsculas. */
const igual = (a, b) => a.toLocaleLowerCase("es") === b.toLocaleLowerCase("es");

async function rechazarRestauranteRepetido(tx, { nombre, direccion }, exceptoId) {
  const todos = await tx.restaurante.findMany({ select: { id: true, nombre: true, direccion: true } });
  const repetido = todos.find((r) => r.id !== exceptoId && igual(r.nombre, nombre) && igual(r.direccion, direccion));
  if (repetido) throw new ErrorEntrada(`Ya existe ese negocio en esa dirección (número ${repetido.id})`, 409);
}

/** Sin comisionPorcentaje se usa el porcentaje general vigente. */
async function leerAltaRestaurante(prisma, cuerpo) {
  const c = cuerpo ?? {};
  return {
    ...LECTORES.nombre(c.nombre),
    ...LECTORES.direccion(c.direccion),
    ...LECTORES.contacto(c.contacto),
    ...(c.giro === undefined ? {} : LECTORES.giro(c.giro)),
    ...(c.comisionPorcentaje === undefined
      ? { comisionPorcentaje: (await cargarParametros(prisma)).comisionRestaurantePorcentaje }
      : LECTORES.comisionPorcentaje(c.comisionPorcentaje)),
  };
}

async function crearRestaurante(tx, datos) {
  await bloquearRecurso(tx, "restaurantes");
  await rechazarRestauranteRepetido(tx, datos);
  const creado = presentarRestaurante(await tx.restaurante.create({ data: datos }));
  await auditar(tx, { entidad: "Restaurante", entidadId: creado.id, accion: "ALTA", valorNuevo: creado });
  return creado;
}

function registrarRestaurantes(router, prisma, { ahora, enviarAviso, avisarCuenta }) {
  router.get("/restaurantes", async (req, res) => {
    const restaurantes = await prisma.restaurante.findMany({ orderBy: [{ nombre: "asc" }, { id: "asc" }] });
    res.json({ ok: true, restaurantes: restaurantes.map(presentarRestaurante) });
  });

  router.post("/restaurantes", async (req, res) => {
    const datos = await leerAltaRestaurante(prisma, req.body);
    const restaurante = await prisma.$transaction((tx) => crearRestaurante(tx, datos));
    res.status(201).json({ ok: true, restaurante });
  });

  // La comisión nueva aplica a los pedidos que se registren después: cada pedido guarda la suya.
  router.patch("/restaurantes/:id", async (req, res) => {
    const id = leerId(req.params.id, "del negocio");
    const cambios = leerCambios(req.body, LECTORES);
    const restaurante = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "restaurantes");
      const anterior = await bloquearRestaurante(tx, id);
      exigirNoEliminada(anterior);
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
  // Al darlo de baja se borran las fotos de la INE; no se recuperan si se reactiva.
  router.post("/restaurantes/:id/estado", async (req, res) => {
    const id = leerId(req.params.id, "del negocio");
    const { estado, motivo } = leerCambioEstado(req.body);
    const respuesta = await prisma.$transaction(async (tx) => {
      const anterior = await bloquearRestaurante(tx, id);
      exigirNoEliminada(anterior);
      const pedidosEnCurso = await tx.pedido.count({
        where: { restauranteId: id, estado: { in: ["PENDIENTE", "ASIGNADO", "RECOGIDO"] } },
      });
      if (anterior.estado === estado) return { restaurante: presentarRestaurante(anterior), pedidosEnCurso };
      const actual = await tx.restaurante.update({ where: { id }, data: { estado } });
      const documentosBorrados = estado === "BAJA" ? { documentosBorrados: await borrarDocumentos(tx, { restauranteId: id }) } : {};
      await auditar(tx, {
        entidad: "Restaurante",
        entidadId: id,
        accion: `ESTADO ${anterior.estado} → ${estado}`,
        valorAnterior: { estado: anterior.estado },
        valorNuevo: { estado, motivo, ...documentosBorrados },
      });
      return { restaurante: presentarRestaurante(actual), pedidosEnCurso };
    });
    res.json({ ok: true, ...respuesta });
  });

  // --- Menú: lo maneja el negocio. Aquí solo se consulta y se quita de la app lo que no se puede vender ---

  router.get("/restaurantes/:id/menu", async (req, res) => {
    const id = leerId(req.params.id, "del negocio");
    const restaurante = await prisma.restaurante.findUnique({
      where: { id },
      include: { ...INCLUIR_ACCESO, ...INCLUIR_FOTOS, productos: { orderBy: ORDEN_MENU } },
    });
    if (!restaurante) throw new ErrorEntrada("Negocio no encontrado", 404);
    res.json({
      ok: true,
      restaurante: { ...presentarRestaurante(restaurante), ...leerAcceso(restaurante), fotos: restaurante.fotos },
      productos: restaurante.productos.map(presentarProducto),
    });
  });

  // motivo: por qué se quita (medicamento con receta, por ejemplo); null lo vuelve a mostrar. Lo lee el negocio.
  router.put("/restaurantes/:id/productos/:productoId/oculto", async (req, res) => {
    const restauranteId = leerId(req.params.id, "del negocio");
    const id = leerId(req.params.productoId, "del producto");
    const ocultoMotivo = req.body?.motivo === null ? null : leerTexto(req.body?.motivo, "el motivo", 200);
    const { producto, cambio } = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.productoMenu.findFirst({ where: { id, restauranteId } });
      if (!anterior) throw new ErrorEntrada("Producto no encontrado", 404);
      if (anterior.ocultoMotivo === ocultoMotivo) return { producto: anterior, cambio: false };
      const actual = await tx.productoMenu.update({ where: { id }, data: { ocultoMotivo } });
      await auditar(tx, {
        entidad: "ProductoMenu", entidadId: id, accion: ocultoMotivo === null ? "MOSTRADO EN LA APP" : "QUITADO DE LA APP",
        valorAnterior: { ocultoMotivo: anterior.ocultoMotivo }, valorNuevo: { ocultoMotivo },
      });
      return { producto: actual, cambio: true };
    });
    res.json({ ok: true, producto: presentarProducto(producto) });
    if (!cambio) return;
    const aviso = ocultoMotivo === null
      ? { titulo: `${producto.nombre} ya se ve en la app`, texto: "Los clientes lo pueden pedir otra vez" }
      : { titulo: `Quitamos ${producto.nombre} de la app`, texto: ocultoMotivo };
    avisarCuenta(prisma, enviarAviso, { restauranteId }, { ...aviso, ...MENU }, { ahora: ahora() });
  });
}

module.exports = { registrarRestaurantes, leerAltaRestaurante, crearRestaurante };
