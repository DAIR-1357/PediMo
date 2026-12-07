// Crea al administrador: npm run crear-admin
// Para cambiar su teléfono y su contraseña (cierra sus sesiones): npm run crear-admin -- --cambiar
// La contraseña se pide en la terminal sin mostrarla; nunca va como argumento ni a Auditoría.

const { rechazarTelefonoRepetido } = require("../src/credenciales");
const { leerTelefono } = require("../src/entrada");
const { hashSecreto } = require("../src/secretos");
const { auditar, bloquearRecurso } = require("../src/rutas/admin/comun");

const LARGO_MINIMO = 12;
const LARGO_MAXIMO = 200;
const BANDERA_CAMBIAR = "--cambiar";

function validarContrasena(contrasena) {
  if (contrasena.trim().length < LARGO_MINIMO) throw new Error(`La contraseña debe tener al menos ${LARGO_MINIMO} caracteres`);
  if (contrasena.length > LARGO_MAXIMO) throw new Error(`La contraseña debe tener máximo ${LARGO_MAXIMO} caracteres`);
}

/** @returns "creado" | "cambiado" */
async function guardarAdministrador(prisma, { telefono, contrasena }, { cambiar = false } = {}) {
  const telefonoAcceso = leerTelefono(telefono);
  validarContrasena(contrasena);
  const secretoHash = await hashSecreto(contrasena);
  return prisma.$transaction(async (tx) => {
    await bloquearRecurso(tx, "administrador"); // solo puede haber uno
    const actual = await tx.credencial.findFirst({ where: { rol: "ADMINISTRADOR" }, select: { id: true } });
    if (actual && !cambiar) throw new Error(`Ya existe el administrador. Para cambiar su teléfono y contraseña usa ${BANDERA_CAMBIAR}`);
    if (!actual && cambiar) throw new Error(`Todavía no hay administrador. Créalo sin ${BANDERA_CAMBIAR}`);

    await rechazarTelefonoRepetido(tx, telefonoAcceso, {});

    const { id } = actual
      ? await tx.credencial.update({ where: { id: actual.id }, data: { telefonoAcceso, secretoHash, intentosFallidos: 0, bloqueadaHasta: null } })
      : await tx.credencial.create({ data: { rol: "ADMINISTRADOR", telefonoAcceso, secretoHash } });
    await tx.sesion.deleteMany({ where: { credencialId: id } });
    await auditar(tx, { entidad: "Credencial", entidadId: id, accion: actual ? "CAMBIO DE CONTRASEÑA" : "ALTA" });
    return actual ? "cambiado" : "creado";
  });
}

/** Pide el teléfono, y la contraseña dos veces sin mostrarla. */
async function pedirDatos() {
  if (!process.stdin.isTTY) throw new Error("Ejecuta este script directamente en una terminal");
  const { Writable } = require("node:stream");
  const readline = require("node:readline/promises");
  let visible = false;
  const salida = new Writable({
    write(trozo, codificacion, listo) {
      if (visible) process.stdout.write(trozo);
      listo();
    },
  });
  const rl = readline.createInterface({ input: process.stdin, output: salida, terminal: true, historySize: 0 });
  rl.on("SIGINT", () => process.exit(130));
  const preguntar = async (texto) => {
    process.stdout.write(texto);
    const respuesta = await rl.question("");
    process.stdout.write("\n");
    return respuesta;
  };
  try {
    visible = true;
    const telefono = leerTelefono(await rl.question("Teléfono para entrar (10 dígitos): "));
    visible = false;
    const contrasena = await preguntar(`Contraseña (mínimo ${LARGO_MINIMO} caracteres, no se muestra): `);
    validarContrasena(contrasena);
    if ((await preguntar("Repite la contraseña: ")) !== contrasena) throw new Error("Las contraseñas no coinciden");
    return { telefono, contrasena };
  } finally {
    rl.close();
  }
}

async function main() {
  require("dotenv").config({ quiet: true });
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const [{ base }] = await prisma.$queryRaw`SELECT current_database() AS base`;
    console.log(`Base de datos: ${base}`);
    const datos = await pedirDatos();
    const resultado = await guardarAdministrador(prisma, datos, { cambiar: process.argv.includes(BANDERA_CAMBIAR) });
    console.log(resultado === "creado" ? "Administrador creado." : "Teléfono y contraseña guardados. Se cerraron sus sesiones.");
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("No se guardó el administrador:", error.message);
    process.exit(1);
  });
}

module.exports = { guardarAdministrador, validarContrasena };
