// Formulario de la página pública (landing/): POST /api/contacto. Sin cuenta. Lo lee el administrador (admin/contacto.js).

const express = require("express");
const { ErrorEntrada, leerCorreo, leerTelefono, leerTexto } = require("../entrada");
const { crearLimiteCodigos } = require("../limiteIp");

const MOTIVOS = ["DUDA", "NEGOCIO", "REPARTIDOR", "OTRO"];

const escrito = (valor) => valor !== undefined && valor !== null && valor !== "";

/** Lanza ErrorEntrada. Su dato `campo` dice junto a cuál mostrar el error. */
function leerMensaje(cuerpo) {
  const leer = (campo, lector) => {
    try {
      return lector(cuerpo?.[campo]);
    } catch (error) {
      if (error instanceof ErrorEntrada) error.datos = { campo };
      throw error;
    }
  };
  const datos = {
    nombre: leer("nombre", (v) => leerTexto(v, "tu nombre", 80)),
    telefono: leer("telefono", (v) => (escrito(v) ? leerTelefono(v) : null)),
    correo: leer("correo", (v) => (escrito(v) ? leerCorreo(v) : null)),
    motivo: leer("motivo", (v) => {
      if (!MOTIVOS.includes(v)) throw new ErrorEntrada("Elige el motivo");
      return v;
    }),
    mensaje: leer("mensaje", (v) => leerTexto(v, "tu mensaje", 1000)),
  };
  if (datos.telefono === null && datos.correo === null) {
    throw new ErrorEntrada("Escribe tu teléfono o tu correo, para poder responderte", 400, { campo: "telefono" });
  }
  return datos;
}

/** @param limite mensajes por IP en una hora. limiteDia: en 24 horas */
function crearRutasContacto(prisma, { ahora, limite, limiteDia }) {
  const router = express.Router();
  const contar = crearLimiteCodigos(limite, limiteDia, ahora);

  router.post("/", async (req, res) => {
    // Campo invisible: solo lo llena un programa. Se le responde igual, para que no lo note.
    if (!escrito(req.body?.sitio)) {
      const datos = leerMensaje(req.body);
      contar(req.ip);
      await prisma.mensajeContacto.create({ data: { ...datos, creadoEn: ahora() } });
    }
    res.status(201).json({ ok: true });
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message, ...error.datos });
    next(error);
  });

  return router;
}

module.exports = { crearRutasContacto };
