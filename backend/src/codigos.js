// Códigos de 6 dígitos que comprueban un correo o un teléfono. Las mismas reglas para los dos: vencen en 10 minutos,
// admiten 5 intentos y hay límites de envío. Pedir uno no revela si ya hay una cuenta: solo se entera quien lo recibe y lo escribe.

const crypto = require("node:crypto");
const { bloquearRecurso } = require("./bloqueos");
const { ErrorEntrada } = require("./entrada");
const { hashSecreto, verificarSecreto } = require("./secretos");
const { generarToken, resumirToken } = require("./sesiones");

const MINUTO_MS = 60_000;
const VENTANA_MS = 24 * 60 * MINUTO_MS;
const VIGENCIA_CODIGO_MS = 10 * MINUTO_MS;
const VIGENCIA_REGISTRO_MS = 15 * MINUTO_MS;
const ESPERA_ENVIO_MS = MINUTO_MS;
const MAX_INTENTOS = 5;
const MAX_ENVIOS = 5; // al día, a cada teléfono o correo

const errorCodigo = () => new ErrorEntrada("El código no es correcto o ya venció");

/**
 * @param modelo tabla de Prisma donde se guarda cada envío. campo: "telefono" o "correo"
 * @param maximoTotal envíos al día entre todos
 */
function crearCodigos({ modelo, campo, recurso, maximoTotal, falla }) {
  /** Revisa los límites y guarda el envío. Se guarda antes de enviar: los que fallan también cuentan. */
  async function reservarEnvio(tx, { destino, codigoHash, ahora }) {
    await bloquearRecurso(tx, recurso);
    const creadaEn = { gt: new Date(ahora.getTime() - VENTANA_MS) };
    const propias = await tx[modelo].findMany({ where: { [campo]: destino, creadaEn }, orderBy: { id: "desc" }, select: { creadaEn: true } });
    if (propias.length > 0 && ahora - propias[0].creadaEn < ESPERA_ENVIO_MS) {
      throw new ErrorEntrada("Espera un minuto antes de pedir otro código", 429);
    }
    if (propias.length >= MAX_ENVIOS) throw new ErrorEntrada("Ya pediste muchos códigos. Intenta mañana", 429);
    if ((await tx[modelo].count({ where: { creadaEn } })) >= maximoTotal) {
      throw new ErrorEntrada("Por hoy no podemos enviar más códigos. Intenta mañana", 429);
    }
    await tx[modelo].create({
      data: { [campo]: destino, codigoHash, creadaEn: ahora, venceEn: new Date(ahora.getTime() + VIGENCIA_CODIGO_MS) },
    });
  }

  return {
    maximoTotal,

    /** @param enviar ({ [campo], codigo }) => Promise */
    async enviar(prisma, destino, { enviar, ahora }) {
      const codigo = String(crypto.randomInt(1_000_000)).padStart(6, "0");
      const codigoHash = await hashSecreto(codigo);
      await prisma.$transaction((tx) => reservarEnvio(tx, { destino, codigoHash, ahora }));
      try {
        await enviar({ [campo]: destino, codigo });
      } catch (e) {
        console.error(`Código de verificación: ${e.name === "ErrorEnvio" ? e.message : e.name}`); // sin destino ni código
        throw new ErrorEntrada(falla, 503);
      }
    },

    /** Comprueba el código sin gastarlo. @returns el id del envío, para gastarlo con gastar() */
    async revisar(prisma, destino, codigo, ahora) {
      const limpio = typeof codigo === "string" ? codigo.replace(/\s/g, "") : "";
      if (!/^\d{6}$/.test(limpio)) throw new ErrorEntrada("El código tiene 6 dígitos");
      const ultima = await prisma[modelo].findFirst({ where: { [campo]: destino }, orderBy: { id: "desc" } });
      if (!ultima || ultima.venceEn <= ahora) throw errorCodigo();
      const { id, codigoHash } = ultima;
      // El intento se cuenta antes de comparar: muchos a la vez no pasan del límite.
      const { count } = await prisma[modelo].updateMany({ where: { id, intentos: { lt: MAX_INTENTOS } }, data: { intentos: { increment: 1 } } });
      if (count === 0) throw new ErrorEntrada("Ese código ya no sirve por tantos intentos. Pide otro", 429);
      if (!(await verificarSecreto(limpio, codigoHash))) throw errorCodigo();
      return id;
    },

    /** Otra petición pudo usarlo mientras se comparaba: solo la primera lo gasta. */
    async gastar(tx, id, ahora) {
      const { count } = await tx[modelo].updateMany({ where: { id, venceEn: { gt: ahora } }, data: { venceEn: ahora } });
      if (count === 0) throw errorCodigo();
    },
  };
}

const deTelefono = crearCodigos({
  modelo: "verificacionTelefono",
  campo: "telefono",
  recurso: "verificaciones",
  // Cada código cuesta y gasta del límite diario de Meta, que también usan los mensajes a clientes.
  maximoTotal: 100,
  falla: "No pudimos enviar el código. Revisa tu número e intenta en un minuto",
});

const deCorreo = crearCodigos({
  modelo: "verificacionCorreo",
  campo: "correo",
  recurso: "verificaciones-correo",
  maximoTotal: 300, // un correo normal permite cerca de 500 al día
  falla: "No pudimos enviar el código. Revisa tu correo e intenta en un minuto",
});

// --- El correo verificado se cambia por un token, que después crea la cuenta o la contraseña ---

const errorRegistro = () => new ErrorEntrada("Se terminó el tiempo para crear tu contraseña. Pide otro código", 410);

/** @returns el token; única vez que sale en claro */
async function emitirRegistro(prisma, id, ahora) {
  const registro = generarToken();
  const { count } = await prisma.verificacionCorreo.updateMany({
    where: { id, venceEn: { gt: ahora } },
    data: { registroHash: resumirToken(registro), registroVence: new Date(ahora.getTime() + VIGENCIA_REGISTRO_MS) },
  });
  if (count === 0) throw errorCodigo();
  return registro;
}

/** Lanza 410 si el token no sirve. No lo gasta. @returns { id, correo, registroHash } */
async function leerRegistro(cliente, registro, ahora) {
  if (typeof registro !== "string" || registro === "") throw errorRegistro();
  const verificacion = await cliente.verificacionCorreo.findUnique({ where: { registroHash: resumirToken(registro) } });
  if (!verificacion || verificacion.registroVence <= ahora) throw errorRegistro();
  return verificacion;
}

/** Gasta el token y el código. @param verificacion lo que devuelve leerRegistro() */
async function gastarRegistro(tx, { id, registroHash }, ahora) {
  const { count } = await tx.verificacionCorreo.updateMany({
    where: { id, registroHash },
    data: { registroHash: null, registroVence: null, venceEn: ahora },
  });
  if (count === 0) throw errorRegistro();
}

module.exports = { MAX_ENVIOS, MAX_INTENTOS, VENTANA_MS, deTelefono, deCorreo, emitirRegistro, leerRegistro, gastarRegistro };
