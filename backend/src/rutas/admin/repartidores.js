// Altas, edición y estado de los repartidores. La INE se guarda, pero nunca sale completa ni va a Auditoría.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerCentavos, leerCambios, leerCambioEstado, auditar, bloquearRecurso } = require("./comun");

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre", 100) }),
  telefono: (v) => ({ telefono: leerTexto(v, "el teléfono", 30) }),
  ine: (v) => {
    const ine = leerTexto(v, "la INE", 30).toUpperCase();
    if (!/^[A-Z0-9]{10,30}$/.test(ine)) throw new ErrorEntrada("La INE debe tener de 10 a 30 letras y números, sin espacios");
    return { ine };
  },
  capitalMaximoCentavos: (v) => ({ capitalMaximo: aPesos(leerCentavos(v, "capitalMaximoCentavos")) }),
};

/** Datos sin ningún dígito de la INE; así van a Auditoría. */
function datosSinIne(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    telefono: r.telefono,
    capitalMaximoCentavos: aCentavos(r.capitalMaximo),
    estado: r.estado,
    fechaAlta: r.fechaAlta.toISOString(),
  };
}

function presentarRepartidor(r) {
  return { ...datosSinIne(r), ineTerminacion: r.ine.slice(-4) };
}

async function bloquearRepartidor(tx, id) {
  // Misma fila que bloquea "tomar pedido".
  await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${id} FOR UPDATE`;
  const repartidor = await tx.repartidor.findUnique({ where: { id } });
  if (!repartidor) throw new ErrorEntrada("Repartidor no encontrado", 404);
  return repartidor;
}

async function rechazarIneRepetida(tx, ine, exceptoId) {
  const repetido = await tx.repartidor.findFirst({
    where: { ine, ...(exceptoId ? { id: { not: exceptoId } } : {}) },
    select: { id: true },
  });
  if (repetido) throw new ErrorEntrada(`Esa INE ya es del repartidor número ${repetido.id}`, 409);
}

function registrarRepartidores(router, prisma) {
  router.get("/repartidores", async (req, res) => {
    const repartidores = await prisma.repartidor.findMany({ orderBy: [{ nombre: "asc" }, { id: "asc" }] });
    res.json({ ok: true, repartidores: repartidores.map(presentarRepartidor) });
  });

  // Sin capitalMaximoCentavos se usa el valor por defecto del esquema.
  router.post("/repartidores", async (req, res) => {
    const c = req.body ?? {};
    const datos = {
      ...LECTORES.nombre(c.nombre),
      ...LECTORES.telefono(c.telefono),
      ...LECTORES.ine(c.ine),
      ...(c.capitalMaximoCentavos === undefined ? {} : LECTORES.capitalMaximoCentavos(c.capitalMaximoCentavos)),
    };
    const repartidor = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "repartidores");
      await rechazarIneRepetida(tx, datos.ine);
      const creado = await tx.repartidor.create({ data: datos });
      await auditar(tx, { entidad: "Repartidor", entidadId: creado.id, accion: "ALTA", valorNuevo: datosSinIne(creado) });
      return creado;
    });
    res.status(201).json({ ok: true, repartidor: presentarRepartidor(repartidor) });
  });

  router.patch("/repartidores/:id", async (req, res) => {
    const id = leerId(req.params.id, "del repartidor");
    const cambios = leerCambios(req.body, LECTORES);
    const repartidor = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "repartidores");
      const anterior = await bloquearRepartidor(tx, id);
      if (cambios.ine !== undefined) await rechazarIneRepetida(tx, cambios.ine, id);
      const editado = await tx.repartidor.update({ where: { id }, data: cambios });
      await auditar(tx, {
        entidad: "Repartidor",
        entidadId: id,
        accion: "EDICION",
        valorAnterior: datosSinIne(anterior),
        valorNuevo: { ...datosSinIne(editado), ineCambiada: anterior.ine !== editado.ine },
      });
      return editado;
    });
    res.json({ ok: true, repartidor: presentarRepartidor(repartidor) });
  });

  // Un repartidor suspendido no puede sincronizar: con pedidos activos se quedarían sin enviar sus entregas.
  router.post("/repartidores/:id/estado", async (req, res) => {
    const id = leerId(req.params.id, "del repartidor");
    const { estado, motivo } = leerCambioEstado(req.body);
    const repartidor = await prisma.$transaction(async (tx) => {
      const anterior = await bloquearRepartidor(tx, id);
      if (anterior.estado === estado) return anterior;
      if (estado !== "ACTIVO") {
        const activos = await tx.pedido.count({ where: { repartidorId: id, estado: { in: ["ASIGNADO", "RECOGIDO"] } } });
        if (activos > 0) {
          throw new ErrorEntrada(`Tiene ${activos} pedido(s) sin terminar; espera a que los entregue o cancele`, 409);
        }
      }
      const actual = await tx.repartidor.update({ where: { id }, data: { estado } });
      await auditar(tx, {
        entidad: "Repartidor",
        entidadId: id,
        accion: `ESTADO ${anterior.estado} → ${estado}`,
        valorAnterior: { estado: anterior.estado },
        valorNuevo: { estado, motivo },
      });
      return actual;
    });
    res.json({ ok: true, repartidor: presentarRepartidor(repartidor) });
  });
}

module.exports = { registrarRepartidores };
