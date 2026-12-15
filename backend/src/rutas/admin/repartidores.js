// Altas, edición y estado de los repartidores. La INE completa no se guarda (ver src/ine.js) ni va a Auditoría.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { INCLUIR_FOTOS, borrarDocumentos } = require("../../fotos");
const { leerIne } = require("../../ine");
const { leerFecha, leerPlacas, presentarDatosRepartidor, presentarFecha } = require("../../perfiles");
const { diaMexico } = require("../../semana");
const { estaDisponible } = require("../disponibilidadRepartidor");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const {
  MAX_TOPE_CENTAVOS,
  leerCentavos,
  leerCambios,
  leerCambioEstado,
  auditar,
  INCLUIR_ACCESO,
  leerAcceso,
  exigirNoEliminada,
  bloquearRecurso,
  bloquearRepartidor,
} = require("./comun");

/** Su propio límite, o null para usar el general. En 0 no tiene límite. */
function leerTope(v) {
  if (v === null) return { topeDeuda: null };
  if (!Number.isInteger(v) || v < 0 || v > MAX_TOPE_CENTAVOS) throw new ErrorEntrada("El límite de deuda debe ser de $0 a $10,000");
  return { topeDeuda: aPesos(v) };
}

const LECTORES = {
  nombre: (v) => ({ nombre: leerTexto(v, "el nombre", 100) }),
  telefono: (v) => ({ telefono: leerTexto(v, "el teléfono", 30) }),
  ine: leerIne,
  capitalMaximoCentavos: (v) => ({ capitalMaximo: aPesos(leerCentavos(v, "capitalMaximoCentavos")) }),
  topeDeudaCentavos: leerTope,
};

// Solo si reparte en motocicleta.
const LECTORES_MOTOCICLETA = {
  placas: (v) => ({ placas: leerPlacas(v) }),
  licenciaVence: (v) => ({ licenciaVence: leerFecha(v, "cuándo vence la licencia") }),
  seguroVence: (v) => ({ seguroVence: leerFecha(v, "cuándo vence el seguro") }),
};

/** Datos sin el hash ni ningún dígito de la INE; así van a Auditoría. */
function datosSinIne(r) {
  return {
    id: r.id,
    nombre: r.nombre,
    telefono: r.telefono,
    capitalMaximoCentavos: aCentavos(r.capitalMaximo),
    topeDeudaCentavos: r.topeDeuda === null ? null : aCentavos(r.topeDeuda), // null: el general
    placas: r.placas,
    licenciaVence: presentarFecha(r.licenciaVence),
    seguroVence: presentarFecha(r.seguroVence),
    estado: r.estado,
    fechaAlta: r.fechaAlta.toISOString(),
  };
}

/** Para la lista y el detalle, con las fotos incluidas en la consulta. */
function presentarConPerfil(r, momento) {
  return {
    ...presentarRepartidor(r),
    ...leerAcceso(r),
    ...presentarDatosRepartidor(r, diaMexico(momento)),
    vehiculoMarca: r.vehiculoMarca,
    vehiculoModelo: r.vehiculoModelo,
    vehiculoColor: r.vehiculoColor,
    perfilPendiente: r.perfilPendiente,
    disponible: r.estado === "ACTIVO" && estaDisponible(r, momento),
    fotos: r.fotos,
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

/** Sin capitalMaximoCentavos se usa el valor por defecto del esquema. */
function leerAltaRepartidor(cuerpo) {
  const c = cuerpo ?? {};
  return {
    ...LECTORES.nombre(c.nombre),
    ...LECTORES.telefono(c.telefono),
    ...LECTORES.ine(c.ine),
    ...(c.capitalMaximoCentavos === undefined ? {} : LECTORES.capitalMaximoCentavos(c.capitalMaximoCentavos)),
  };
}

async function crearRepartidor(tx, datos) {
  await bloquearRecurso(tx, "repartidores");
  await rechazarIneRepetida(tx, datos.ineHash);
  const creado = await tx.repartidor.create({ data: datos });
  await auditar(tx, { entidad: "Repartidor", entidadId: creado.id, accion: "ALTA", valorNuevo: datosSinIne(creado) });
  return creado;
}

function registrarRepartidores(router, prisma, { ahora }) {
  router.get("/repartidores", async (req, res) => {
    const repartidores = await prisma.repartidor.findMany({
      orderBy: [{ nombre: "asc" }, { id: "asc" }],
      include: { ...INCLUIR_ACCESO, ...INCLUIR_FOTOS },
    });
    const momento = ahora();
    res.json({ ok: true, repartidores: repartidores.map((r) => presentarConPerfil(r, momento)) });
  });

  router.post("/repartidores", async (req, res) => {
    const datos = leerAltaRepartidor(req.body);
    const repartidor = await prisma.$transaction((tx) => crearRepartidor(tx, datos));
    res.status(201).json({ ok: true, repartidor: presentarRepartidor(repartidor) });
  });

  router.patch("/repartidores/:id", async (req, res) => {
    const id = leerId(req.params.id, "del repartidor");
    const cambios = leerCambios(req.body, { ...LECTORES, ...LECTORES_MOTOCICLETA });
    const repartidor = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "repartidores");
      const anterior = await bloquearRepartidor(tx, id);
      exigirNoEliminada(anterior);
      if (anterior.tipoVehiculo !== "MOTOCICLETA" && Object.keys(LECTORES_MOTOCICLETA).some((campo) => campo in cambios)) {
        throw new ErrorEntrada("Placas, licencia y seguro son solo de quien reparte en motocicleta");
      }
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

  // Todo cambio de estado lo deja no disponible: al reactivarlo, se activa él mismo.
  // Al darlo de baja se borran sus fotos de INE, licencia y póliza; no se recuperan si se reactiva.
  // Un repartidor suspendido no puede sincronizar: con pedidos activos se quedarían sin enviar sus entregas.
  router.post("/repartidores/:id/estado", async (req, res) => {
    const id = leerId(req.params.id, "del repartidor");
    const { estado, motivo } = leerCambioEstado(req.body);
    const repartidor = await prisma.$transaction(async (tx) => {
      const anterior = await bloquearRepartidor(tx, id);
      exigirNoEliminada(anterior);
      if (anterior.estado === estado) return anterior;
      if (estado !== "ACTIVO") {
        const activos = await tx.pedido.count({ where: { repartidorId: id, estado: { in: ["ASIGNADO", "RECOGIDO"] } } });
        if (activos > 0) {
          throw new ErrorEntrada(`Tiene ${activos} pedido(s) sin terminar; espera a que los entregue o cancele`, 409);
        }
      }
      const actual = await tx.repartidor.update({ where: { id }, data: { estado, disponibleHasta: null } });
      const documentosBorrados = estado === "BAJA" ? { documentosBorrados: await borrarDocumentos(tx, { repartidorId: id }) } : {};
      await auditar(tx, {
        entidad: "Repartidor",
        entidadId: id,
        accion: `ESTADO ${anterior.estado} → ${estado}`,
        valorAnterior: { estado: anterior.estado },
        valorNuevo: { estado, motivo, ...documentosBorrados },
      });
      return actual;
    });
    res.json({ ok: true, repartidor: presentarRepartidor(repartidor) });
  });
}

module.exports = { registrarRepartidores, leerAltaRepartidor, crearRepartidor };
