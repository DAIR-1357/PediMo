// Altas, edición y estado de los repartidores. La INE completa no se guarda (ver src/ine.js) ni va a Auditoría.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { leerIne } = require("../../ine");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerCentavos, leerCambios, leerCambioEstado, auditar, bloquearRecurso, bloquearRepartidor } = require("./comun");

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre", 100) }),
  telefono: (v) => ({ telefono: leerTexto(v, "el teléfono", 30) }),
  ine: leerIne,
  capitalMaximoCentavos: (v) => ({ capitalMaximo: aPesos(leerCentavos(v, "capitalMaximoCentavos")) }),
};

/** Datos sin el hash ni ningún dígito de la INE; así van a Auditoría. */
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
  return { ...datosSinIne(r), ineTerminacion: r.ineUltimos4 };
}

async function rechazarIneRepetida(tx, ineHash, exceptoId) {
  const repetido = await tx.repartidor.findFirst({
    where: { ineHash, ...(exceptoId ? { id: { not: exceptoId } } : {}) },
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
      await rechazarIneRepetida(tx, datos.ineHash);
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
      if (cambios.ineHash !== undefined) await rechazarIneRepetida(tx, cambios.ineHash, id);
      const editado = await tx.repartidor.update({ where: { id }, data: cambios });
      await auditar(tx, {
        entidad: "Repartidor",
        entidadId: id,
        accion: "EDICION",
        valorAnterior: datosSinIne(anterior),
        valorNuevo: { ...datosSinIne(editado), ineCambiada: anterior.ineHash !== editado.ineHash },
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
