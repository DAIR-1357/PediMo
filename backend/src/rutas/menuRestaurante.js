// Menú que maneja el propio negocio: /api/restaurante/productos. El administrador solo lo consulta.

const { Prisma } = require("@prisma/client");
const { ErrorEntrada, ID_MAXIMO, leerId, leerTexto } = require("../entrada");
const { aCentavos, aPesos } = require("../calculos/dinero");
const { leerCentavos, leerCambios, auditar, bloquearRestaurante } = require("./admin/comun");
const { INCLUIR_GRUPOS, presentarGrupos } = require("../opciones");
const { guardarImagen, borrarSiHuerfana, urlImagen } = require("../imagenes");
const { leerVigentes } = require("../configuracion");
const { leerHorario } = require("../horario");
const { motivoNoVisible } = require("../productosApp");

const MAX_GRUPOS = 10;
const MAX_OPCIONES = 30; // por grupo
const MAX_EXISTENCIAS = 9999;
const MAX_EXTRA_CENTAVOS = 1_000_000; // $10,000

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
  esAlcohol: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("esAlcohol debe ser verdadero o falso");
    return { esAlcohol: v };
  },
  // Cuántos quedan para la app. null: sin límite.
  existencias: (v) => {
    if (v !== null && (!Number.isInteger(v) || v < 0 || v > MAX_EXISTENCIAS)) throw new ErrorEntrada(`Cuántos quedan debe ser un entero de 0 a ${MAX_EXISTENCIAS}`);
    return { existencias: v };
  },
  // Cuándo se vende en la app. null: siempre que el negocio esté abierto.
  horario: (v) => ({ horario: leerHorario(v) ?? Prisma.DbNull }),
  // Lo que ve el cliente en la app.
  descripcion: (v) => ({ descripcion: leerOpcional(v, "la descripción", 300) }),
  seccion: (v) => ({ seccion: leerOpcional(v, "la sección", 40) }),
  orden: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > 9999) throw new ErrorEntrada("orden debe ser un entero de 0 a 9999");
    return { orden: v };
  },
};

function rechazarRepetidos(lista, donde) {
  const nombres = lista.map((x) => x.nombre.toLocaleLowerCase("es"));
  if (new Set(nombres).size !== nombres.length) throw new ErrorEntrada(`Hay nombres repetidos en ${donde}`);
  const ids = lista.map((x) => x.id).filter((id) => id !== null);
  if (new Set(ids).size !== ids.length) throw new ErrorEntrada("Las opciones no son válidas");
}

/** Id de un grupo u opción que ya existe; sin él es nuevo. */
function leerIdOpcional(id = null) {
  if (id !== null && (!Number.isInteger(id) || id <= 0 || id > ID_MAXIMO)) throw new ErrorEntrada("Las opciones no son válidas");
  return id;
}

function leerGrupo(g) {
  const nombre = leerTexto(g?.nombre, "el nombre del grupo de opciones", 40);
  const { minimo, maximo, opciones } = g;
  if (!Array.isArray(opciones) || opciones.length === 0) throw new ErrorEntrada(`Agrega al menos una opción a ${nombre}`);
  if (opciones.length > MAX_OPCIONES) throw new ErrorEntrada(`${nombre} puede tener hasta ${MAX_OPCIONES} opciones`);
  if (!Number.isInteger(maximo) || maximo < 1 || maximo > opciones.length) {
    throw new ErrorEntrada(`En ${nombre}, el máximo a elegir debe ser de 1 a ${opciones.length}`);
  }
  if (!Number.isInteger(minimo) || minimo < 0 || minimo > maximo) throw new ErrorEntrada(`En ${nombre}, el mínimo a elegir debe ser de 0 a ${maximo}`);
  const leidas = opciones.map((o) => {
    const extra = o?.precioExtraCentavos;
    const opcion = { id: leerIdOpcional(o?.id), nombre: leerTexto(o?.nombre, `el nombre de cada opción de ${nombre}`, 60) };
    if (!Number.isInteger(extra) || extra < 0 || extra > MAX_EXTRA_CENTAVOS) throw new ErrorEntrada(`El precio extra de ${opcion.nombre} debe ser de $0 a $10,000`);
    return { ...opcion, precioExtra: aPesos(extra) };
  });
  rechazarRepetidos(leidas, nombre);
  return { id: leerIdOpcional(g.id), nombre, minimo, maximo, opciones: leidas };
}

function leerGrupos(lista) {
  if (!Array.isArray(lista)) throw new ErrorEntrada("Faltan las opciones del producto");
  if (lista.length > MAX_GRUPOS) throw new ErrorEntrada(`Un producto puede tener hasta ${MAX_GRUPOS} grupos de opciones`);
  const grupos = lista.map(leerGrupo);
  rechazarRepetidos(grupos, "los grupos");
  return grupos;
}

/**
 * Deja el producto con estos grupos, en este orden. Lo que tiene id se edita, lo que no se crea y lo que falta se desactiva.
 * @param actuales grupos activos del producto, con sus opciones activas
 */
async function guardarGrupos(tx, productoId, grupos, actuales) {
  const anteriores = new Map(actuales.map((g) => [g.id, g]));
  for (const g of grupos) {
    const propias = new Set(anteriores.get(g.id)?.opciones.map((o) => o.id));
    if ((g.id !== null && !anteriores.has(g.id)) || g.opciones.some((o) => o.id !== null && !propias.has(o.id))) {
      throw new ErrorEntrada("Las opciones cambiaron en otra pantalla. Vuelve a abrir el producto", 409);
    }
  }
  await tx.grupoOpciones.updateMany({ where: { productoId }, data: { activo: false } });
  for (const [orden, { id, opciones, ...datos }] of grupos.entries()) {
    const grupo = id === null
      ? await tx.grupoOpciones.create({ data: { ...datos, orden, productoId } })
      : await tx.grupoOpciones.update({ where: { id }, data: { ...datos, orden, activo: true } });
    await tx.opcionProducto.updateMany({ where: { grupoId: grupo.id }, data: { activo: false } });
    for (const [lugar, { id: opcionId, ...opcion }] of opciones.entries()) {
      const data = { ...opcion, orden: lugar, activo: true };
      if (opcionId === null) await tx.opcionProducto.create({ data: { ...data, grupoId: grupo.id } });
      else await tx.opcionProducto.update({ where: { id: opcionId }, data });
    }
  }
}

/** Campos opcionales que se pueden mandar al crear. */
const OPCIONALES_ALTA = ["descripcion", "seccion", "orden", "esAlcohol", "existencias", "horario"];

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
    esAlcohol: p.esAlcohol === true,
    ocultoMotivo: p.ocultoMotivo ?? null, // lo quitó el administrador de la app
    existencias: p.existencias ?? null,
    horario: p.horario ?? null,
    ...(p.grupos ? { grupos: presentarGrupos(p) } : {}), // solo si se consultaron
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
function registrarMenu(router, prisma, { ahora }) {
  router.get("/productos", async (req, res) => {
    const [productos, parametros, restaurante] = await Promise.all([
      prisma.productoMenu.findMany({ where: { restauranteId: req.restaurante.id }, orderBy: ORDEN_MENU, include: INCLUIR_GRUPOS }),
      leerVigentes(prisma, ahora()),
      prisma.restaurante.findUnique({ where: { id: req.restaurante.id }, select: { alcoholAutorizado: true } }),
    ]);
    const conAlcohol = parametros?.ventaAlcohol === true && restaurante.alcoholAutorizado;
    res.json({ ok: true, productos: productos.map((p) => ({ ...presentarProducto(p), noVisible: motivoNoVisible(p, conAlcohol) })) });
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
        usuario: req.usuario,
      });
      return editado;
    });
    res.json({ ok: true, producto });
  });

  // Lo que el cliente elige en la app (tamaño, extras). Se manda la lista completa.
  router.put("/productos/:id/opciones", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const id = leerId(req.params.id, "del producto");
    const grupos = leerGrupos(req.body?.grupos);
    const producto = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const buscar = () => tx.productoMenu.findFirst({ where: { id, restauranteId }, include: INCLUIR_GRUPOS });
      const anterior = await buscar();
      if (!anterior) throw new ErrorEntrada("Producto no encontrado", 404);
      await guardarGrupos(tx, id, grupos, anterior.grupos);
      const editado = await buscar();
      await auditar(tx, {
        entidad: "ProductoMenu",
        entidadId: id,
        accion: "OPCIONES",
        valorAnterior: presentarGrupos(anterior),
        valorNuevo: presentarGrupos(editado),
        usuario: `restaurante:${restauranteId}`,
      });
      return presentarProducto(editado);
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
