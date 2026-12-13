// Cupones que paga Pedimo: crear, editar sus límites y pausar. No se borran ni se les cambia el código, el tipo o el monto:
// para eso se crea otro.

const { TIPOS_CUPON, costoMaximoCupon, estadoCupon } = require("../../calculos/cupon");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { cargarParametros } = require("../../configuracion");
const { GASTA_USO, paraCalculo } = require("../../cupones");
const { ErrorEntrada, fechaISO, leerDia, leerId } = require("../../entrada");
const { diaMexico, sumarDias } = require("../../semana");
const { auditar, leerCambios } = require("./comun");

const MAX_MONTO_CENTAVOS = 50_000; // $500
const MAX_MINIMO_CENTAVOS = 1_000_000;
const MAX_USOS = 10_000;
const MAX_POR_CLIENTE = 100;
const MAX_DIAS = 366;
const MAX_LISTA = 200;

const entero = (campo, minimo, maximo, mensaje) => (v) => {
  if (!Number.isInteger(v) || v < minimo || v > maximo) throw new ErrorEntrada(mensaje);
  return { [campo]: v };
};

const EDITABLES = {
  minimoCentavos: (v) => {
    entero("minimo", 0, MAX_MINIMO_CENTAVOS, "El mínimo en productos debe ser de $0 a $10,000")(v);
    return { minimoProductos: aPesos(v) };
  },
  fin: (v) => ({ fin: leerDia(v) }),
  usosTotales: entero("usosTotales", 1, MAX_USOS, "Los usos en total deben ser de 1 a 10,000"),
  usosPorCliente: entero("usosPorCliente", 1, MAX_POR_CLIENTE, "Los usos por cliente deben ser de 1 a 100"),
  activo: (v) => {
    if (typeof v !== "boolean") throw new ErrorEntrada("activo debe ser verdadero o falso");
    return { activo: v };
  },
};

function leerNuevo(c) {
  const codigo = typeof c.codigo === "string" ? c.codigo.trim().toUpperCase() : "";
  if (!/^[A-Z0-9]{4,20}$/.test(codigo)) throw new ErrorEntrada("El código debe tener de 4 a 20 letras y números, sin espacios ni acentos");
  if (!TIPOS_CUPON.includes(c.tipo)) throw new ErrorEntrada("Elige si el cupón descuenta una cantidad o el envío");
  if (c.tipo === "MONTO") entero("monto", 1, MAX_MONTO_CENTAVOS, "El descuento debe ser mayor que $0 y de hasta $500")(c.montoCentavos);
  else if ((c.montoCentavos ?? null) !== null) throw new ErrorEntrada("El cupón de envío gratis no lleva cantidad");
  return {
    codigo,
    tipo: c.tipo,
    monto: c.tipo === "MONTO" ? aPesos(c.montoCentavos) : null,
    inicio: leerDia(c.inicio),
    ...EDITABLES.minimoCentavos(c.minimoCentavos ?? 0),
    ...EDITABLES.fin(c.fin),
    ...EDITABLES.usosTotales(c.usosTotales), // sin límite no se sabría cuánto puede costar
    ...EDITABLES.usosPorCliente(c.usosPorCliente ?? 1),
  };
}

function validar({ inicio, fin, usosTotales, usosPorCliente }) {
  if (fin < inicio) throw new ErrorEntrada("El cupón no puede terminar antes de empezar");
  if (fin >= sumarDias(inicio, MAX_DIAS)) throw new ErrorEntrada(`El cupón puede durar hasta ${MAX_DIAS} días`);
  if (usosPorCliente > usosTotales) throw new ErrorEntrada("Los usos por cliente no pueden ser más que los usos en total");
}

/** @param uso { usados, gastadoCentavos } */
function presentar(c, { usados, gastadoCentavos }, { hoy, tarifaMayorCentavos }) {
  const cupon = paraCalculo(c);
  return {
    id: c.id,
    codigo: c.codigo,
    ...cupon,
    inicio: fechaISO(c.inicio),
    fin: fechaISO(c.fin),
    estado: estadoCupon(cupon, { hoy, usados }),
    usados,
    gastadoCentavos,
    costoMaximoCentavos: costoMaximoCupon({ ...cupon, tarifaMayorCentavos }),
  };
}

async function leerUsos(cliente, ids) {
  const grupos = await cliente.pedido.groupBy({ by: ["cuponId"], where: { cuponId: { in: ids }, ...GASTA_USO }, _count: true, _sum: { descuentoCupon: true } });
  const usos = new Map(grupos.map((g) => [g.cuponId, { usados: g._count, gastadoCentavos: aCentavos(g._sum.descuentoCupon) }]));
  return (id) => usos.get(id) ?? { usados: 0, gastadoCentavos: 0 };
}

function registrarCupones(router, prisma, { ahora }) {
  async function leerContexto() {
    const instante = ahora();
    const { tramos } = await cargarParametros(prisma, instante);
    return { hoy: diaMexico(instante), tarifaMayorCentavos: Math.max(...tramos.map((t) => aCentavos(t.tarifaCliente))) };
  }

  router.get("/cupones", async (req, res) => {
    const contexto = await leerContexto();
    const cupones = await prisma.cupon.findMany({ orderBy: { id: "desc" }, take: MAX_LISTA });
    const usosDe = await leerUsos(prisma, cupones.map((c) => c.id));
    res.json({ ok: true, cupones: cupones.map((c) => presentar(c, usosDe(c.id), contexto)) });
  });

  router.post("/cupones", async (req, res) => {
    const datos = leerNuevo(req.body ?? {});
    validar(datos);
    const contexto = await leerContexto();
    if (datos.fin < contexto.hoy) throw new ErrorEntrada("La fecha en que termina ya pasó");
    try {
      const cupon = await prisma.$transaction(async (tx) => {
        const creado = await tx.cupon.create({ data: datos });
        const presentado = presentar(creado, { usados: 0, gastadoCentavos: 0 }, contexto);
        await auditar(tx, { entidad: "Cupon", entidadId: creado.id, accion: "ALTA", valorNuevo: presentado });
        return presentado;
      });
      res.status(201).json({ ok: true, cupon });
    } catch (error) {
      if (error.code === "P2002") throw new ErrorEntrada("Ya existe un cupón con ese código", 409);
      throw error;
    }
  });

  router.patch("/cupones/:id", async (req, res) => {
    const id = leerId(req.params.id, "del cupón");
    const cambios = leerCambios(req.body, EDITABLES);
    const contexto = await leerContexto();
    const cupon = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM cupones WHERE id = ${id} FOR UPDATE`; // misma fila que bloquea un pedido que lo usa
      const anterior = await tx.cupon.findUnique({ where: { id } });
      if (!anterior) throw new ErrorEntrada("Cupón no encontrado", 404);
      validar({ ...anterior, ...cambios });
      const uso = (await leerUsos(tx, [id]))(id);
      const presentado = presentar(await tx.cupon.update({ where: { id }, data: cambios }), uso, contexto);
      await auditar(tx, { entidad: "Cupon", entidadId: id, accion: "EDICION", valorAnterior: presentar(anterior, uso, contexto), valorNuevo: presentado });
      return presentado;
    });
    res.json({ ok: true, cupon });
  });
}

module.exports = { registrarCupones };
