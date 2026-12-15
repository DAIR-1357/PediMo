// Cuentas nuevas y contraseñas olvidadas con un código por correo, y el teléfono de la cuenta con uno por WhatsApp.
// El teléfono no sirve para entrar: el cliente lo verifica antes de su primer pedido, y quien quiere unirse, antes de su solicitud.

const { deCorreo, deTelefono, emitirRegistro, gastarRegistro, leerRegistro } = require("./codigos");
const { leerContrasena } = require("./contrasenas");
const { abrirSesion, bloquearCredencial, conCuentaUnica } = require("./credenciales");
const { heredarBloqueo } = require("./eliminarCuenta");
const { ErrorEntrada, leerTexto } = require("./entrada");
const { hashSecreto } = require("./secretos");

const errorAdministrador = () => new ErrorEntrada("La contraseña del administrador se cambia desde el servidor", 409);

/**
 * @param ambito "CLIENTE" o "TRABAJO"
 * @returns { registro, recuperada }: token para crear la contraseña, y si ya tenía cuenta de ese ámbito
 */
async function verificarCorreo(prisma, correo, codigo, ambito, ahora) {
  const id = await deCorreo.revisar(prisma, correo, codigo, ahora);
  const cuenta = await prisma.credencial.findUnique({ where: { ambito_correo: { ambito, correo } }, select: { rol: true } });
  if (cuenta?.rol === "ADMINISTRADOR") throw errorAdministrador();
  return { registro: await emitirRegistro(prisma, id, ahora), recuperada: cuenta !== null };
}

/**
 * Crea la cuenta y entra. Si ya existía una de ese ámbito, de cualquier rol menos el administrador, cambia su contraseña,
 * cierra sus sesiones y conserva su información: así recupera el acceso quien la olvidó.
 * @param datos.nombre solo se usa al crear la cuenta de un cliente
 * @returns como iniciarSesion
 */
async function crearCuenta(prisma, { registro, contrasena, nombre, origen }, ambito, ahora) {
  const verificacion = await leerRegistro(prisma, registro, ahora);
  const { correo } = verificacion;
  const secretoHash = await hashSecreto(leerContrasena(contrasena, { correo }));

  return conCuentaUnica(() =>
    prisma.$transaction(async (tx) => {
      await gastarRegistro(tx, verificacion, ahora);
      const anterior = await tx.credencial.findUnique({ where: { ambito_correo: { ambito, correo } }, select: { id: true } });
      let credencial;
      if (anterior) {
        const { id } = anterior;
        if ((await bloquearCredencial(tx, id))?.rol === "ADMINISTRADOR") throw errorAdministrador();
        await tx.credencial.update({ where: { id }, data: { secretoHash, intentosFallidos: 0, bloqueadaHasta: null } });
        await tx.sesion.deleteMany({ where: { credencialId: id } });
        credencial = await bloquearCredencial(tx, id);
      } else {
        credencial = await crearCredencial(tx, ambito, { correo, secretoHash }, () => leerTexto(nombre, "tu nombre", 80));
      }
      await auditarCuenta(tx, credencial, anterior ? "CONTRASEÑA CREADA" : "CUENTA CREADA");
      return abrirSesion(tx, credencial, ahora, origen);
    })
  );
}

/** Cuenta nueva de cliente o de solicitante. @param leerNombre solo se llama para el cliente @returns la credencial con su dueño */
async function crearCredencial(tx, ambito, acceso, leerNombre) {
  const dueno = ambito === "CLIENTE" ? { rol: "CLIENTE", clienteId: (await tx.cliente.create({ data: { nombre: leerNombre() } })).id } : { rol: "SOLICITANTE" };
  const { id } = await tx.credencial.create({ data: { ambito, ...dueno, ...acceso } });
  return bloquearCredencial(tx, id);
}

function auditarCuenta(tx, { id, rol, clienteId }, accion) {
  const usuario = rol === "CLIENTE" ? `cliente:${clienteId}` : `${rol.toLowerCase()}:${id}`;
  return tx.auditoria.create({ data: { entidad: "Credencial", entidadId: String(id), accion, usuario } });
}

// --- Google ---

const sinCuenta = () => new ErrorEntrada("No hay una cuenta con ese Google. Si quieres unirte a Pedimo, crea tu cuenta primero", 404);
const otraCuenta = () => new ErrorEntrada("Elige la misma cuenta de Google con la que entraste antes", 409);

/** La credencial de esa cuenta de Google, bloqueada, o null. Si coincide por un correo del que Google responde, la une. */
async function buscarConGoogle(tx, ambito, quien) {
  const propia = await tx.credencial.findUnique({ where: { ambito_googleSub: { ambito, googleSub: quien.sub } }, select: { id: true } });
  if (propia) return bloquearCredencial(tx, propia.id);

  const correo = quien.correo ?? quien.correoSinConfirmar;
  const mismoCorreo = correo && (await tx.credencial.findUnique({ where: { ambito_correo: { ambito, correo } }, select: { id: true } }));
  if (!mismoCorreo) return null;
  const { id, rol, googleSub } = await bloquearCredencial(tx, mismoCorreo.id);
  if (quien.correo === null || rol === "ADMINISTRADOR") throw new ErrorEntrada("Ya hay una cuenta con ese correo. Entra con tu correo y contraseña", 409);
  if (googleSub !== null) throw new ErrorEntrada("La cuenta con ese correo entra con otra cuenta de Google", 409);
  await tx.credencial.update({ where: { id }, data: { googleSub: quien.sub } });
  const unida = await bloquearCredencial(tx, id);
  await auditarCuenta(tx, unida, "GOOGLE AGREGADO");
  return unida;
}

/**
 * Entra con Google. El cliente sin cuenta la crea ahí mismo; en TRABAJO solo con crear, para que equivocarse de cuenta no abra otra.
 * @param dueno { rol, repartidorId... } de la sesión que se renueva: debe ser esa misma cuenta
 * @returns como iniciarSesion
 */
async function entrarConGoogle(prisma, google, { credencial: credencialGoogle, ambito, dueno = null, crear = false, origen }, ahora) {
  const quien = await google.verificar(credencialGoogle);
  return conCuentaUnica(() =>
    prisma.$transaction(async (tx) => {
      let credencial = await buscarConGoogle(tx, ambito, quien);
      if (dueno !== null && (!credencial || Object.entries(dueno).some(([campo, valor]) => credencial[campo] !== valor))) throw otraCuenta();
      if (!credencial) {
        if (ambito === "TRABAJO" && !crear) throw sinCuenta();
        credencial = await crearCredencial(tx, ambito, { correo: quien.correo, googleSub: quien.sub }, () => quien.nombre || "Cliente");
        await auditarCuenta(tx, credencial, "CUENTA CREADA");
      }
      return abrirSesion(tx, credencial, ahora, origen);
    })
  );
}

// --- Teléfono de la cuenta ---

/**
 * Comprueba el código y guarda el teléfono en la cuenta de un cliente o un solicitante. Repetirlo con el mismo no es un error.
 * Lanza 409 si ya es de otra cuenta del mismo ámbito: solo lo sabe quien recibió el código.
 */
async function verificarTelefono(prisma, credencialId, telefono, codigo, ahora) {
  const verificacionId = await deTelefono.revisar(prisma, telefono, codigo, ahora);
  await conCuentaUnica(() =>
    prisma.$transaction(async (tx) => {
      await deTelefono.gastar(tx, verificacionId, ahora);
      const credencial = await bloquearCredencial(tx, credencialId);
      if (!["CLIENTE", "SOLICITANTE"].includes(credencial?.rol)) throw new ErrorEntrada("Tu cuenta cambió. Vuelve a entrar", 409);
      const { rol, clienteId } = credencial;
      const campo = rol === "CLIENTE" ? "telefonoCliente" : "telefonoAcceso";
      if (credencial[campo] === telefono) return;
      if (credencial[campo] !== null) throw new ErrorEntrada("Tu cuenta ya tiene otro teléfono verificado. Para cambiarlo, escríbenos a soporte", 409);
      await tx.credencial.update({ where: { id: credencialId }, data: { [campo]: telefono } });
      if (rol === "CLIENTE") {
        await tx.$queryRaw`SELECT id FROM clientes WHERE id = ${clienteId} FOR UPDATE`; // la misma fila que bloquea hacer un pedido
        await tx.cliente.update({ where: { id: clienteId }, data: { telefono, ...(await heredarBloqueo(tx, telefono)) } });
      }
      await auditarCuenta(tx, credencial, "TELÉFONO VERIFICADO");
    })
  );
}

module.exports = { verificarCorreo, crearCuenta, entrarConGoogle, verificarTelefono };
