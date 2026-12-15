// Fotos cifradas en la base (AES-256-GCM con PEDIMO_CLAVE_FOTOS). Un respaldo robado no las muestra sin esa clave.
// Llegan y salen como JPEG en base64. El teléfono ya las redujo y les quitó los metadatos (frontend/src/fotos.js).

const crypto = require("node:crypto");
const { ErrorEntrada } = require("./entrada");
const { leerEntorno } = require("./entorno");

const MAXIMO_BYTES = 500 * 1024;
const BYTES_IV = 12;
const BYTES_SELLO = 16;

const TIPOS_DOCUMENTO = ["INE_FRENTE", "INE_REVERSO", "LICENCIA_FRENTE", "LICENCIA_REVERSO", "POLIZA_SEGURO"];
const NOMBRES = {
  INE_FRENTE: "del frente de la INE",
  INE_REVERSO: "del reverso de la INE",
  LICENCIA_FRENTE: "del frente de la licencia",
  LICENCIA_REVERSO: "del reverso de la licencia",
  POLIZA_SEGURO: "de la póliza del seguro",
  NEGOCIO: "del negocio",
  ROSTRO: "de tu rostro",
  VEHICULO: "de tu vehículo",
  REPORTE: "del problema",
  DEPOSITO: "del comprobante",
  SELFIE: "de tu selfie",
};

/** Para listas: nunca traen el contenido. */
const INCLUIR_FOTOS = { fotos: { select: { id: true, tipo: true }, orderBy: [{ creadaEn: "asc" }, { id: "asc" }] } };

function derivarClave() {
  const { claveFotos } = leerEntorno();
  if (claveFotos === null) throw new Error("Falta PEDIMO_CLAVE_FOTOS");
  return Buffer.from(crypto.hkdfSync("sha256", claveFotos, "", "pedimo:fotos", 32));
}

/** El id y el tipo van sellados: una foto cambiada de fila en la base no se abre. */
const sellar = ({ id, tipo }) => Buffer.from(`${id}:${tipo}`);

function cifrar(foto, jpeg) {
  const iv = crypto.randomBytes(BYTES_IV);
  const cifrador = crypto.createCipheriv("aes-256-gcm", derivarClave(), iv, { authTagLength: BYTES_SELLO }).setAAD(sellar(foto));
  const cuerpo = Buffer.concat([cifrador.update(jpeg), cifrador.final()]);
  return Buffer.concat([iv, cifrador.getAuthTag(), cuerpo]);
}

/** Lanza si el contenido se alteró o la clave es otra. */
function descifrar(foto) {
  const todo = Buffer.from(foto.contenido);
  const descifrador = crypto
    .createDecipheriv("aes-256-gcm", derivarClave(), todo.subarray(0, BYTES_IV), { authTagLength: BYTES_SELLO })
    .setAAD(sellar(foto))
    .setAuthTag(todo.subarray(BYTES_IV, BYTES_IV + BYTES_SELLO));
  return Buffer.concat([descifrador.update(todo.subarray(BYTES_IV + BYTES_SELLO)), descifrador.final()]);
}

function leerJpeg(imagen, nombre) {
  if (typeof imagen !== "string" || imagen === "") throw new ErrorEntrada(`Falta la foto ${nombre}`);
  const jpeg = Buffer.from(imagen, "base64");
  if (jpeg.length > MAXIMO_BYTES) throw new ErrorEntrada(`Pesa demasiado la foto ${nombre}`);
  const esJpeg = jpeg.length > 4 && jpeg.readUIntBE(0, 3) === 0xffd8ff && jpeg.readUInt16BE(jpeg.length - 2) === 0xffd9;
  if (!esJpeg || jpeg.toString("base64") !== imagen) throw new ErrorEntrada(`No se puede leer la foto ${nombre}. Elige otra`);
  return jpeg;
}

/**
 * Valida y cifra las fotos recibidas.
 * @param lista [{ tipo, imagen }] imagen: JPEG en base64
 * @param limites { [tipo]: [mínimo, máximo] }; no se aceptan otros tipos
 * @param guardadas [{ tipo }] fotos que ya están en la base y cuentan para los límites
 * @returns filas para la tabla, sin dueño; solo las recibidas
 */
function leerFotos(lista, limites, guardadas = []) {
  if (!Array.isArray(lista)) throw new ErrorEntrada("Faltan las fotos");
  const todas = [...lista, ...guardadas];
  if (todas.some((f) => !Object.hasOwn(limites, f?.tipo))) throw new ErrorEntrada("Hay una foto que no corresponde");
  for (const [tipo, [minimo, maximo]] of Object.entries(limites)) {
    const cuantas = todas.filter((f) => f.tipo === tipo).length;
    if (cuantas < minimo) throw new ErrorEntrada(`Falta la foto ${NOMBRES[tipo]}`);
    if (cuantas > maximo) throw new ErrorEntrada(`Máximo ${maximo} foto(s) ${NOMBRES[tipo]}`);
  }
  return lista.map(({ tipo, imagen }) => {
    const foto = { id: crypto.randomUUID(), tipo };
    return { ...foto, contenido: cifrar(foto, leerJpeg(imagen, NOMBRES[tipo])) };
  });
}

/** Busca una foto con ese filtro. @returns { foto, imagen }: la fila sin contenido y el JPEG en base64. Lanza 404. */
async function abrirFoto(prisma, where) {
  const encontrada = await prisma.foto.findFirst({ where });
  if (!encontrada) throw new ErrorEntrada("Foto no encontrada", 404);
  const { contenido, ...foto } = encontrada;
  return { foto, imagen: descifrar({ ...foto, contenido }).toString("base64") };
}

/** Borra INE, licencia y póliza de una cuenta que se da de baja. @returns cuántas */
async function borrarDocumentos(tx, dueno) {
  return (await tx.foto.deleteMany({ where: { ...dueno, tipo: { in: TIPOS_DOCUMENTO } } })).count;
}

module.exports = { MAXIMO_BYTES, TIPOS_DOCUMENTO, INCLUIR_FOTOS, cifrar, descifrar, leerJpeg, leerFotos, abrirFoto, borrarDocumentos };
