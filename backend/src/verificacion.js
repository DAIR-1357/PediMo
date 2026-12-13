// Cuenta de quien quiere unirse: un código por WhatsApp comprueba su teléfono y después crea su contraseña.
// Pedir el código no revela si el teléfono ya tiene cuenta: solo se entera quien lo recibe y lo escribe.

const crypto = require("node:crypto");
const { bloquearRecurso } = require("./bloqueos");
const { leerContrasena } = require("./contrasenas");
const { bloquearCredencial, conTelefonoUnico } = require("./credenciales");
const { ErrorEntrada, leerTexto } = require("./entrada");
const { hashSecreto, verificarSecreto } = require("./secretos");
const { crearSesion, generarToken, resumirToken } = require("./sesiones");

const MINUTO_MS = 60_000;
const VENTANA_MS = 24 * 60 * MINUTO_MS;
const VIGENCIA_CODIGO_MS = 10 * MINUTO_MS;
const VIGENCIA_REGISTRO_MS = 15 * MINUTO_MS;
const ESPERA_ENVIO_MS = MINUTO_MS;
const MAX_INTENTOS = 5;
const MAX_ENVIOS_TELEFONO = 5;
// Cada código cuesta y gasta del límite diario de Meta, que también usan los mensajes a clientes.
const MAX_ENVIOS_TOTAL = 100;

const errorCuenta = () => new ErrorEntrada("Ese teléfono ya tiene cuenta. Entra con tu contraseña", 409);

/** Revisa los límites y guarda el envío. Se guarda antes de enviar: los que fallan también cuentan. */
async function reservarEnvio(tx, { telefono, codigoHash, ahora }) {
  await bloquearRecurso(tx, "verificaciones");
  const creadaEn = { gt: new Date(ahora.getTime() - VENTANA_MS) };
  const propias = await tx.verificacionTelefono.findMany({ where: { telefono, creadaEn }, orderBy: { id: "desc" }, select: { creadaEn: true } });
  if (propias.length > 0 && ahora - propias[0].creadaEn < ESPERA_ENVIO_MS) {
    throw new ErrorEntrada("Espera un minuto antes de pedir otro código", 429);
  }
  if (propias.length >= MAX_ENVIOS_TELEFONO) throw new ErrorEntrada("Ya pediste muchos códigos. Intenta mañana", 429);
  if ((await tx.verificacionTelefono.count({ where: { creadaEn } })) >= MAX_ENVIOS_TOTAL) {
    throw new ErrorEntrada("Por hoy no podemos enviar más códigos. Intenta mañana", 429);
  }
  await tx.verificacionTelefono.create({
    data: { telefono, codigoHash, creadaEn: ahora, venceEn: new Date(ahora.getTime() + VIGENCIA_CODIGO_MS) },
  });
}

/** @param enviar lo que devuelve crearEnvioCodigo() */
async function enviarCodigo(prisma, telefono, { enviar, ahora }) {
  const codigo = String(crypto.randomInt(1_000_000)).padStart(6, "0");
  const codigoHash = await hashSecreto(codigo);
  await prisma.$transaction((tx) => reservarEnvio(tx, { telefono, codigoHash, ahora }));
  try {
    await enviar({ telefono, codigo });
  } catch (e) {
    console.error(`Código de verificación: ${e.name === "ErrorEnvio" ? e.message : e.name}`); // sin teléfono ni código
    throw new ErrorEntrada("No pudimos enviar el código. Revisa tu número e intenta en un minuto", 503);
  }
}

/**
 * @returns { registro, recuperada }: token para crear la contraseña, y si ya tenía cuenta de solicitante.
 * Lanza 409 si el teléfono ya es de un repartidor, un negocio o el administrador.
 */
async function verificarCodigo(prisma, telefono, codigo, ahora, { paraCliente = false } = {}) {
  const limpio = typeof codigo === "string" ? codigo.replace(/\s/g, "") : "";
  if (!/^\d{6}$/.test(limpio)) throw new ErrorEntrada("El código tiene 6 dígitos");
  const errorCodigo = () => new ErrorEntrada("El código no es correcto o ya venció");
  const ultima = await prisma.verificacionTelefono.findFirst({ where: { telefono }, orderBy: { id: "desc" } });
  if (!ultima || ultima.venceEn <= ahora) throw errorCodigo();
  const { id, codigoHash } = ultima;

  // El intento se cuenta antes de comparar: muchos a la vez no pasan del límite.
  const { count } = await prisma.verificacionTelefono.updateMany({
    where: { id, intentos: { lt: MAX_INTENTOS } },
    data: { intentos: { increment: 1 } },
  });
  if (count === 0) throw new ErrorEntrada("Ese código ya no sirve por tantos intentos. Pide otro", 429);
  if (!(await verificarSecreto(limpio, codigoHash))) throw errorCodigo();

  // La cuenta de cliente va aparte: el dueño de un negocio o un repartidor también puede pedir con su número.
  const cuenta = paraCliente
    ? await prisma.credencial.findUnique({ where: { telefonoCliente: telefono }, select: { rol: true } })
    : await prisma.credencial.findUnique({ where: { telefonoAcceso: telefono }, select: { rol: true } });
  if (!paraCliente && cuenta && cuenta.rol !== "SOLICITANTE") throw errorCuenta();
  const registro = generarToken();
  const guardada = await prisma.verificacionTelefono.updateMany({
    where: { id, venceEn: { gt: ahora } }, // otra petición pudo usarlo mientras se comparaba
    data: { registroHash: resumirToken(registro), registroVence: new Date(ahora.getTime() + VIGENCIA_REGISTRO_MS) },
  });
  if (guardada.count === 0) throw errorCodigo();
  return { registro, recuperada: cuenta !== null };
}

/**
 * Crea la cuenta de solicitante y entra. Si ya existía, cambia su contraseña, cierra sus sesiones y conserva su información.
 * @returns { token, expiraEn, rol, id }, como iniciarSesion
 */
async function crearCuenta(prisma, { registro, contrasena, origen }, ahora) {
  const errorRegistro = () => new ErrorEntrada("Se terminó el tiempo para crear tu contraseña. Pide otro código", 410);
  if (typeof registro !== "string" || registro === "") throw errorRegistro();
  const registroHash = resumirToken(registro);
  const verificacion = await prisma.verificacionTelefono.findUnique({ where: { registroHash } });
  if (!verificacion || verificacion.registroVence <= ahora) throw errorRegistro();
  const { id: verificacionId, telefono: telefonoAcceso } = verificacion;
  const secretoHash = await hashSecreto(leerContrasena(contrasena, telefonoAcceso));

  return conTelefonoUnico(() =>
    prisma.$transaction(async (tx) => {
      // Gasta el token y el código.
      const { count } = await tx.verificacionTelefono.updateMany({
        where: { id: verificacionId, registroHash },
        data: { registroHash: null, registroVence: null, venceEn: ahora },
      });
      if (count === 0) throw errorRegistro();

      const anterior = await tx.credencial.findUnique({ where: { telefonoAcceso }, select: { id: true } });
      let credencial;
      if (anterior) {
        // Pudo aprobarse mientras escribía la contraseña.
        if ((await bloquearCredencial(tx, anterior.id))?.rol !== "SOLICITANTE") throw errorCuenta();
        credencial = await tx.credencial.update({ where: { id: anterior.id }, data: { secretoHash, intentosFallidos: 0, bloqueadaHasta: null } });
        await tx.sesion.deleteMany({ where: { credencialId: anterior.id } });
      } else {
        credencial = await tx.credencial.create({ data: { rol: "SOLICITANTE", telefonoAcceso, secretoHash } });
      }
      const { id, rol } = credencial;
      await tx.auditoria.create({
        data: {
          entidad: "Credencial", entidadId: String(id), accion: anterior ? "CONTRASEÑA CREADA" : "CUENTA CREADA", usuario: `solicitante:${id}`,
        },
      });
      return { ...(await crearSesion(tx, credencial, ahora, origen)), rol, id };
    })
  );
}

/** Gasta el token de /verificar. Lanza 410 si ya no sirve. @returns el teléfono verificado */
async function gastarRegistro(tx, registro, ahora) {
  const errorRegistro = () => new ErrorEntrada("Se terminó el tiempo para crear tu contraseña. Pide otro código", 410);
  if (typeof registro !== "string" || registro === "") throw errorRegistro();
  const registroHash = resumirToken(registro);
  const verificacion = await tx.verificacionTelefono.findUnique({ where: { registroHash } });
  if (!verificacion || verificacion.registroVence <= ahora) throw errorRegistro();
  const { count } = await tx.verificacionTelefono.updateMany({
    where: { id: verificacion.id, registroHash },
    data: { registroHash: null, registroVence: null, venceEn: ahora },
  });
  if (count === 0) throw errorRegistro();
  return verificacion.telefono;
}

/**
 * Crea la cuenta de cliente y entra, sin solicitud ni aprobación. Si ya existía, cambia su contraseña
 * (así recupera el acceso quien la olvidó), cierra sus otras sesiones y conserva sus datos; el nombre solo se usa al crearla.
 * @returns { token, expiraEn, rol, id }, como iniciarSesion
 */
async function crearCuentaCliente(prisma, { registro, contrasena, nombre, origen }, ahora) {
  // El teléfono se lee primero sin gastar el token, para validar la contraseña contra él.
  const previa = typeof registro === "string" && registro !== ""
    ? await prisma.verificacionTelefono.findUnique({ where: { registroHash: resumirToken(registro) }, select: { telefono: true } })
    : null;
  if (!previa) throw new ErrorEntrada("Se terminó el tiempo para crear tu contraseña. Pide otro código", 410);
  const secretoHash = await hashSecreto(leerContrasena(contrasena, previa.telefono));

  return conTelefonoUnico(() =>
    prisma.$transaction(async (tx) => {
      const telefonoCliente = await gastarRegistro(tx, registro, ahora);
      const anterior = await tx.credencial.findUnique({ where: { telefonoCliente }, select: { id: true } });
      let credencial;
      if (anterior) {
        await bloquearCredencial(tx, anterior.id);
        credencial = await tx.credencial.update({ where: { id: anterior.id }, data: { secretoHash, intentosFallidos: 0, bloqueadaHasta: null } });
        await tx.sesion.deleteMany({ where: { credencialId: anterior.id } });
      } else {
        const cliente = await tx.cliente.create({ data: { nombre: leerTexto(nombre, "tu nombre", 80), telefono: telefonoCliente } });
        credencial = await tx.credencial.create({ data: { rol: "CLIENTE", clienteId: cliente.id, telefonoCliente, secretoHash } });
      }
      await tx.auditoria.create({
        data: {
          entidad: "Credencial",
          entidadId: String(credencial.id),
          accion: anterior ? "CONTRASEÑA CREADA" : "CUENTA CREADA",
          usuario: `cliente:${credencial.clienteId}`,
        },
      });
      return { ...(await crearSesion(tx, credencial, ahora, origen)), rol: "CLIENTE", id: credencial.clienteId };
    })
  );
}

module.exports = {
  MAX_ENVIOS_TELEFONO, MAX_ENVIOS_TOTAL, MAX_INTENTOS, VENTANA_MS, enviarCodigo, verificarCodigo, crearCuenta, crearCuentaCliente,
};
