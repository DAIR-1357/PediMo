// Promociones del negocio en la app: /api/restaurante/promociones.
// No se borran: se pausan. Los pedidos guardan su propio precio, así que cambiarlas no afecta a los anteriores.

const { ErrorEntrada, ID_MAXIMO, fechaISO, leerDia, leerId, leerTexto } = require("../entrada");
const { PORCENTAJE_MINIMO, PORCENTAJE_MAXIMO } = require("../calculos/promocion");
const { diaMexico, sumarDias } = require("../semana");
const { auditar, bloquearRestaurante, leerCambios } = require("./admin/comun");

const MAX_DIAS = 366;
const MAX_ACTIVAS = 20;
const INCLUIR_PRODUCTOS = { productos: { select: { id: true, nombre: true }, orderBy: { nombre: "asc" } } };

const booleano = (campo) => (v) => {
  if (typeof v !== "boolean") throw new ErrorEntrada(`${campo} debe ser verdadero o falso`);
  return { [campo]: v };
};

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre de la promoción", 60) }),
  porcentaje: (v) => {
    if (!Number.isInteger(v) || v < PORCENTAJE_MINIMO || v > PORCENTAJE_MAXIMO) {
      throw new ErrorEntrada(`El descuento debe ser un número entero de ${PORCENTAJE_MINIMO} a ${PORCENTAJE_MAXIMO}`);
    }
    return { porcentaje: v };
  },
  inicio: (v) => ({ inicio: leerDia(v) }),
  fin: (v) => ({ fin: leerDia(v) }),
  activa: booleano("activa"),
  todoElMenu: booleano("todoElMenu"),
  productoIds: (v) => {
    if (!Array.isArray(v) || !v.every((id) => Number.isInteger(id) && id > 0 && id <= ID_MAXIMO)) throw new ErrorEntrada("Los productos no son válidos");
    return { productoIds: [...new Set(v)] };
  },
};
const OBLIGATORIOS = ["nombre", "porcentaje", "inicio", "fin"];

function estadoPromocion({ activa, inicio, fin }, hoy) {
  if (fin < hoy) return "TERMINADA";
  if (!activa) return "PAUSADA";
  return inicio > hoy ? "PROGRAMADA" : "VIGENTE";
}

const presentar = (p, hoy) => ({
  id: p.id,
  nombre: p.nombre,
  porcentaje: p.porcentaje,
  inicio: fechaISO(p.inicio),
  fin: fechaISO(p.fin),
  activa: p.activa,
  estado: estadoPromocion(p, hoy),
  todoElMenu: p.todoElMenu,
  productos: p.productos,
});

/** Revisa la promoción completa, ya con los cambios. @returns los ids de sus productos */
async function validar(tx, restauranteId, { id, inicio, fin, activa, todoElMenu, productoIds }, hoy) {
  if (fin < inicio) throw new ErrorEntrada("La promoción no puede terminar antes de empezar");
  if (fin >= sumarDias(inicio, MAX_DIAS)) throw new ErrorEntrada(`La promoción puede durar hasta ${MAX_DIAS} días`);
  if (activa && fin < hoy) throw new ErrorEntrada("La promoción ya terminó. Cambia la fecha en que termina", 409);
  if (activa) {
    const otras = await tx.promocion.count({ where: { restauranteId, activa: true, fin: { gte: hoy }, id: { not: id } } });
    if (otras >= MAX_ACTIVAS) throw new ErrorEntrada(`Puedes tener hasta ${MAX_ACTIVAS} promociones activas. Pausa alguna`, 409);
  }
  if (todoElMenu) return [];
  if (productoIds.length === 0) throw new ErrorEntrada("Elige al menos un producto o aplica el descuento a todo el menú");
  const propios = await tx.productoMenu.count({ where: { id: { in: productoIds }, restauranteId } });
  if (propios !== productoIds.length) throw new ErrorEntrada("Uno de los productos no está en tu menú", 404);
  return productoIds;
}

/** El router ya debe tener identificarRestaurante: el negocio siempre es req.restaurante. */
function registrarPromociones(router, prisma, { ahora }) {
  router.get("/promociones", async (req, res) => {
    const promociones = await prisma.promocion.findMany({
      where: { restauranteId: req.restaurante.id },
      include: INCLUIR_PRODUCTOS,
      orderBy: [{ fin: "desc" }, { id: "desc" }],
      take: 100,
    });
    const hoy = diaMexico(ahora());
    res.json({ ok: true, promociones: promociones.map((p) => presentar(p, hoy)) });
  });

  router.post("/promociones", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const cuerpo = req.body ?? {};
    // Los obligatorios que falten los rechaza su propio lector, con su mensaje.
    const { productoIds, ...datos } = {
      activa: true,
      todoElMenu: false,
      productoIds: [],
      ...Object.assign({}, ...OBLIGATORIOS.map((campo) => LECTORES[campo](cuerpo[campo]))),
      ...leerCambios(cuerpo, LECTORES),
    };
    const hoy = diaMexico(ahora());
    const promocion = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const ids = await validar(tx, restauranteId, { ...datos, productoIds }, hoy);
      const creada = await tx.promocion.create({
        data: { ...datos, restauranteId, productos: { connect: ids.map((id) => ({ id })) } },
        include: INCLUIR_PRODUCTOS,
      });
      const presentada = presentar(creada, hoy);
      await auditar(tx, { entidad: "Promocion", entidadId: creada.id, accion: "ALTA", valorNuevo: presentada, usuario: `restaurante:${restauranteId}` });
      return presentada;
    });
    res.status(201).json({ ok: true, promocion });
  });

  router.patch("/promociones/:id", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const id = leerId(req.params.id, "de la promoción");
    const cambios = leerCambios(req.body, LECTORES);
    const hoy = diaMexico(ahora());
    const promocion = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.promocion.findFirst({ where: { id, restauranteId }, include: INCLUIR_PRODUCTOS });
      if (!anterior) throw new ErrorEntrada("Promoción no encontrada", 404);
      const ids = await validar(tx, restauranteId, { productoIds: anterior.productos.map((p) => p.id), ...anterior, ...cambios }, hoy);
      const { productoIds: _, ...datos } = cambios;
      const editada = await tx.promocion.update({
        where: { id },
        data: { ...datos, productos: { set: ids.map((productoId) => ({ id: productoId })) } },
        include: INCLUIR_PRODUCTOS,
      });
      const presentada = presentar(editada, hoy);
      await auditar(tx, {
        entidad: "Promocion",
        entidadId: id,
        accion: "EDICION",
        valorAnterior: presentar(anterior, hoy),
        valorNuevo: presentada,
        usuario: `restaurante:${restauranteId}`,
      });
      return presentada;
    });
    res.json({ ok: true, promocion });
  });
}

module.exports = { registrarPromociones };
