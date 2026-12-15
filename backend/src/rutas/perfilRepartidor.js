// Perfil del repartidor: GET y POST /api/repartidor/perfil. Lo completa la primera vez que entra, antes de ver pedidos.
// Placas, licencia y seguro los cambia el administrador. Cambiar la foto de su rostro pide aprobación (src/revisiones.js):
// con ella se compara su selfie.

const { ErrorEntrada } = require("../entrada");
const { INCLUIR_FOTOS, abrirFoto, leerFotos } = require("../fotos");
const { leerVehiculo, presentarFecha } = require("../perfiles");
const { bloquearRevisiones, pedirCambioRostro } = require("../revisiones");

const TIPOS = ["ROSTRO", "VEHICULO"];

const presentarPerfil = (r) => ({
  nombre: r.nombre,
  telefono: r.telefono,
  pendiente: r.perfilPendiente,
  tipoVehiculo: r.tipoVehiculo,
  placas: r.placas,
  licenciaVence: presentarFecha(r.licenciaVence),
  seguroVence: presentarFecha(r.seguroVence),
  marca: r.vehiculoMarca,
  modelo: r.vehiculoModelo,
  color: r.vehiculoColor,
  fotos: r.fotos.filter((f) => TIPOS.includes(f.tipo)).map(({ id, tipo }) => ({ id, tipo })),
  cambioRostro: r.revisiones[0] ?? null, // { estado, motivoRechazo } del último que pidió
});

const buscarPerfil = (tx, id) =>
  tx.repartidor.findUnique({
    where: { id },
    include: { ...INCLUIR_FOTOS, revisiones: { where: { tipo: "ROSTRO" }, select: { estado: true, motivoRechazo: true }, orderBy: { id: "desc" }, take: 1 } },
  });

/** Responde 403 mientras el perfil esté incompleto. No se usa en sincronizar: lo ya hecho siempre se recibe. */
function exigirPerfil(req, res, next) {
  if (req.repartidor.perfilPendiente) {
    return res.status(403).json({ ok: false, error: "Completa tu perfil para ver y tomar pedidos" });
  }
  next();
}

function registrarPerfil(router, prisma, { ahora }) {
  router.use("/perfil", (req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });

  router.get("/perfil", async (req, res) => {
    res.json({ ok: true, perfil: presentarPerfil(await buscarPerfil(prisma, req.repartidor.id)) });
  });

  // Una foto que no se manda conserva la anterior. La primera vez son obligatorias, y la del rostro se guarda sin revisión.
  router.post("/perfil", async (req, res) => {
    const repartidorId = req.repartidor.id;
    const cuerpo = req.body ?? {};
    const perfil = await prisma.$transaction(async (tx) => {
      await bloquearRevisiones(tx, repartidorId);
      const anterior = await buscarPerfil(tx, repartidorId);
      const datos = leerVehiculo(cuerpo, anterior.tipoVehiculo);
      const falta = (tipo) => (anterior.fotos.some((f) => f.tipo === tipo) ? 0 : 1);
      const fotos = leerFotos(cuerpo.fotos ?? [], {
        ROSTRO: [falta("ROSTRO"), 1],
        ...(anterior.tipoVehiculo === null ? {} : { VEHICULO: [falta("VEHICULO"), 1] }),
      });
      const rostro = falta("ROSTRO") === 0 ? fotos.find((f) => f.tipo === "ROSTRO") : undefined;
      if (rostro) await pedirCambioRostro(tx, { repartidorId, foto: rostro, ahora: ahora() });
      const directas = fotos.filter((f) => f !== rostro);
      await tx.foto.deleteMany({ where: { repartidorId, tipo: { in: directas.map((f) => f.tipo) } } });
      await tx.foto.createMany({ data: directas.map((f) => ({ ...f, repartidorId })) });
      await tx.repartidor.update({ where: { id: repartidorId }, data: { ...datos, perfilPendiente: false } });
      const { vehiculoMarca, vehiculoModelo, vehiculoColor } = anterior;
      await tx.auditoria.create({
        data: {
          entidad: "Repartidor",
          entidadId: String(repartidorId),
          accion: anterior.perfilPendiente ? "PERFIL COMPLETADO" : "PERFIL EDITADO",
          valorAnterior: { vehiculoMarca, vehiculoModelo, vehiculoColor },
          valorNuevo: { ...datos, fotosNuevas: directas.map((f) => f.tipo), ...(rostro && { rostroPorRevisar: true }) },
          usuario: `repartidor:${repartidorId}`,
        },
      });
      return buscarPerfil(tx, repartidorId);
    });
    res.json({ ok: true, perfil: presentarPerfil(perfil) });
  });

  // Solo las suyas, y no sus documentos.
  router.get("/perfil/fotos/:tipo", async (req, res) => {
    const { tipo } = req.params;
    if (!TIPOS.includes(tipo)) throw new ErrorEntrada("Foto no encontrada", 404);
    const { imagen } = await abrirFoto(prisma, { repartidorId: req.repartidor.id, tipo });
    res.json({ ok: true, imagen });
  });
}

module.exports = { registrarPerfil, exigirPerfil };
