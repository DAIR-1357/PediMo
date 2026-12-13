// Imágenes públicas del catálogo de la app del cliente: portada y logo del negocio, foto de producto.
// A diferencia de src/fotos.js no se cifran: cualquiera las ve en la app. Llegan como JPEG en base64,
// ya reducido en el teléfono (mismo límite que las fotos de documentos).

const crypto = require("node:crypto");
const { leerJpeg } = require("./fotos");

/**
 * Guarda una imagen nueva. Quien la usa, después de apuntar a ella, llama borrarSiHuerfana con la anterior.
 * @param tx cliente de Prisma dentro de una transacción
 * @param {string} base64 JPEG en base64
 * @returns {Promise<string>} id de la imagen nueva
 */
async function guardarImagen(tx, base64, nombre = "") {
  const contenido = leerJpeg(base64, nombre);
  const id = crypto.randomUUID();
  await tx.imagen.create({ data: { id, contenido, tipoMime: "image/jpeg" } });
  return id;
}

/** Borra una imagen que ya nadie usa. null no hace nada. */
async function borrarSiHuerfana(tx, id) {
  if (!id) return;
  const uso = await tx.imagen.findUnique({
    where: { id },
    select: { _count: { select: { portadas: true, logos: true, productos: true } } },
  });
  if (uso && uso._count.portadas + uso._count.logos + uso._count.productos === 0) {
    await tx.imagen.delete({ where: { id } });
  }
}

/** Ruta pública de una imagen, para que el frontend la ponga en un <img>. */
function urlImagen(id) {
  return id ? `/api/catalogo/imagenes/${id}` : null;
}

module.exports = { guardarImagen, borrarSiHuerfana, urlImagen };
