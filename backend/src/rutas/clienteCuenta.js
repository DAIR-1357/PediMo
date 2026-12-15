// Cuenta del cliente de la app: /api/cliente/cuenta/... Perfil, direcciones y pedidos.
// No choca con /api/cliente/pedidos/:token (la página sin cuenta del enlace de WhatsApp).
// Un cliente solo ve lo suyo: cada consulta filtra por req.cliente.id.

const express = require("express");
const { ErrorEntrada, leerId, leerTexto } = require("../entrada");
const { formasDeEntrar } = require("../credenciales");
const { registrarEliminacionCliente } = require("../eliminarCuenta");
const { leerUbicacion } = require("../perfiles");
const { identificarCliente } = require("../middleware/identificarCliente");
const { leerSaldo } = require("../saldoCliente");
const { registrarCalificacion } = require("./calificacionCliente");
const { registrarChat } = require("./chat");
const { registrarFavoritos } = require("./favoritosCliente");
const { registrarSoporte } = require("./soporte");

const MAX_DIRECCIONES = 10;

function leerOpcional(valor, nombre, maximo) {
  if (valor === undefined || valor === null || (typeof valor === "string" && valor.trim() === "")) return null;
  return leerTexto(valor, nombre, maximo);
}

function leerDireccion(c, { parcial = false } = {}) {
  const datos = {};
  if (!parcial || c.etiqueta !== undefined) datos.etiqueta = leerTexto(c.etiqueta, "el nombre de la dirección (Casa, Trabajo…)", 30);
  if (!parcial || c.direccion !== undefined) datos.direccion = leerTexto(c.direccion, "la dirección", 200);
  if (!parcial || c.referencias !== undefined) datos.referencias = leerOpcional(c.referencias, "las referencias", 200);
  if (!parcial || c.ubicacion !== undefined) {
    if (c.ubicacion === undefined || c.ubicacion === null) throw new ErrorEntrada("Marca en el mapa dónde entregamos");
    Object.assign(datos, leerUbicacion(c.ubicacion));
  }
  if (c.predeterminada !== undefined) {
    if (typeof c.predeterminada !== "boolean") throw new ErrorEntrada("predeterminada debe ser verdadero o falso");
    datos.predeterminada = c.predeterminada;
  }
  if (Object.keys(datos).length === 0) throw new ErrorEntrada("No hay datos que cambiar");
  return datos;
}

function presentarDireccion(d) {
  return {
    id: d.id,
    etiqueta: d.etiqueta,
    direccion: d.direccion,
    referencias: d.referencias,
    ubicacion: { latitud: Number(d.latitud), longitud: Number(d.longitud) },
    predeterminada: d.predeterminada,
  };
}

const ORDEN_DIRECCIONES = [{ predeterminada: "desc" }, { creadaEn: "asc" }, { id: "asc" }];

/** Solo puede haber una predeterminada: antes de marcar otra, se desmarca la actual. */
async function quitarPredeterminada(tx, clienteId) {
  await tx.direccionCliente.updateMany({ where: { clienteId, predeterminada: true }, data: { predeterminada: false } });
}

/** Bloquea la fila del cliente: dos altas a la vez no pasan del límite ni dejan dos predeterminadas. */
async function bloquearCliente(tx, id) {
  const [cliente] = await tx.$queryRaw`SELECT "eliminadaEn" FROM clientes WHERE id = ${id} FOR UPDATE`;
  if (cliente.eliminadaEn !== null) throw new ErrorEntrada("Esta cuenta se eliminó", 403);
}

function crearRutasClienteCuenta(prisma, { ahora, google = null, registrarPedidos = () => {}, tiempoReal, enviarAviso, avisarCuenta }) {
  const router = express.Router();
  router.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  router.use(identificarCliente(prisma, { ahora }));

  router.get("/perfil", async (req, res) => {
    const { id, nombre, telefono, bloqueadoPorImpago, motivoBloqueo } = req.cliente;
    const saldoCentavos = Math.max(0, await leerSaldo(prisma, id));
    res.json({ ok: true, perfil: { id, nombre, telefono, bloqueadoPorImpago, bloqueado: motivoBloqueo !== null, saldoCentavos, ...(await formasDeEntrar(prisma, { clienteId: id })) } });
  });

  router.patch("/perfil", async (req, res) => {
    const nombre = leerTexto(req.body?.nombre, "tu nombre", 80);
    const editado = await prisma.cliente.update({ where: { id: req.cliente.id }, data: { nombre } });
    res.json({ ok: true, perfil: { id: editado.id, nombre: editado.nombre, telefono: editado.telefono, bloqueadoPorImpago: editado.bloqueadoPorImpago, bloqueado: editado.motivoBloqueo !== null } });
  });

  router.get("/direcciones", async (req, res) => {
    const direcciones = await prisma.direccionCliente.findMany({ where: { clienteId: req.cliente.id }, orderBy: ORDEN_DIRECCIONES });
    res.json({ ok: true, direcciones: direcciones.map(presentarDireccion) });
  });

  router.post("/direcciones", async (req, res) => {
    const clienteId = req.cliente.id;
    const datos = leerDireccion(req.body ?? {});
    const direccion = await prisma.$transaction(async (tx) => {
      await bloquearCliente(tx, clienteId);
      const total = await tx.direccionCliente.count({ where: { clienteId } });
      if (total >= MAX_DIRECCIONES) throw new ErrorEntrada(`Puedes guardar hasta ${MAX_DIRECCIONES} direcciones`, 409);
      // La primera siempre es la predeterminada.
      const predeterminada = total === 0 || datos.predeterminada === true;
      if (predeterminada) await quitarPredeterminada(tx, clienteId);
      return tx.direccionCliente.create({ data: { ...datos, predeterminada, clienteId } });
    });
    res.status(201).json({ ok: true, direccion: presentarDireccion(direccion) });
  });

  router.patch("/direcciones/:id", async (req, res) => {
    const clienteId = req.cliente.id;
    const id = leerId(req.params.id, "de la dirección");
    const datos = leerDireccion(req.body ?? {}, { parcial: true });
    if (datos.predeterminada === false) throw new ErrorEntrada("Para cambiar la predeterminada, marca otra dirección");
    const direccion = await prisma.$transaction(async (tx) => {
      await bloquearCliente(tx, clienteId);
      const anterior = await tx.direccionCliente.findFirst({ where: { id, clienteId } });
      if (!anterior) throw new ErrorEntrada("Dirección no encontrada", 404);
      if (datos.predeterminada) await quitarPredeterminada(tx, clienteId);
      return tx.direccionCliente.update({ where: { id }, data: datos });
    });
    res.json({ ok: true, direccion: presentarDireccion(direccion) });
  });

  // Los pedidos guardan su propia copia de la dirección: borrarla no los cambia.
  router.delete("/direcciones/:id", async (req, res) => {
    const clienteId = req.cliente.id;
    const id = leerId(req.params.id, "de la dirección");
    await prisma.$transaction(async (tx) => {
      await bloquearCliente(tx, clienteId);
      const anterior = await tx.direccionCliente.findFirst({ where: { id, clienteId } });
      if (!anterior) throw new ErrorEntrada("Dirección no encontrada", 404);
      await tx.direccionCliente.delete({ where: { id } });
      if (anterior.predeterminada) {
        const siguiente = await tx.direccionCliente.findFirst({ where: { clienteId }, orderBy: ORDEN_DIRECCIONES });
        if (siguiente) await tx.direccionCliente.update({ where: { id: siguiente.id }, data: { predeterminada: true } });
      }
    });
    res.json({ ok: true });
  });

  registrarEliminacionCliente(router, prisma, { ahora, google });
  registrarFavoritos(router, prisma);
  registrarPedidos(router);
  registrarCalificacion(router, prisma, { ahora });
  registrarChat(router, prisma, { ahora, tiempoReal, enviarAviso, avisarCuenta, autor: "CLIENTE", leerDueno: (req) => ({ clienteId: req.cliente.id }) });
  registrarSoporte(router, prisma, { ahora, leerDueno: (req) => ({ clienteId: req.cliente.id }), deCliente: true });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    next(error);
  });

  return router;
}

module.exports = { crearRutasClienteCuenta, presentarDireccion };
