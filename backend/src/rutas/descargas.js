// GET /api/descargas/<token>. Pública: el token es el permiso (src/descargas.js).

const express = require("express");

const SIN_ARCHIVO = "Este enlace ya venció. Vuelve a Pedimo y pide el archivo otra vez.";

function crearRutasDescargas(descargas) {
  const router = express.Router();
  router.get("/:token", (req, res) => {
    const archivo = descargas.leer(req.params.token);
    res.set({ "Cache-Control": "no-store", "Referrer-Policy": "no-referrer", "X-Robots-Tag": "noindex", "X-Content-Type-Options": "nosniff" });
    if (!archivo) return res.status(404).type("text/plain; charset=utf-8").send(SIN_ARCHIVO);
    if (archivo.nombre !== null) res.attachment(archivo.nombre);
    res.set({ "Content-Type": archivo.tipo, ...archivo.encabezados }).send(archivo.contenido);
  });
  return router;
}

module.exports = { crearRutasDescargas };
