// Pone correo a una cuenta que entraba con teléfono y conserva su contraseña: npm run asignar-correo -- 7471234567 persona@correo.com
// Si con ese teléfono hay cuenta de trabajo y de cliente, se pone en las dos. No comprueba el correo: úsalo solo si sabes que es suyo.

const { conCuentaUnica } = require("../src/credenciales");
const { leerCorreo, leerTelefono } = require("../src/entrada");
const { auditar } = require("../src/rutas/admin/comun");

/** @returns los roles de las cuentas que cambiaron */
async function asignarCorreo(prisma, telefonoEscrito, correoEscrito) {
  const telefono = leerTelefono(telefonoEscrito);
  const correo = leerCorreo(correoEscrito);
  return conCuentaUnica(() =>
    prisma.$transaction(async (tx) => {
      const cuentas = await tx.credencial.findMany({ where: { OR: [{ telefonoAcceso: telefono }, { telefonoCliente: telefono }] } });
      if (cuentas.length === 0) throw new Error("No hay ninguna cuenta con ese teléfono");
      for (const { id } of cuentas) {
        await tx.credencial.update({ where: { id }, data: { correo } });
        await tx.sesion.deleteMany({ where: { credencialId: id } });
        await auditar(tx, { entidad: "Credencial", entidadId: id, accion: "CORREO ASIGNADO" });
      }
      return cuentas.map((c) => c.rol);
    })
  );
}

async function main() {
  require("dotenv").config({ quiet: true });
  const { PrismaClient } = require("@prisma/client");
  const prisma = new PrismaClient();
  try {
    const roles = await asignarCorreo(prisma, process.argv[2], process.argv[3]);
    console.log(`Listo: ${roles.join(" y ")}. Ya puede entrar con ese correo y su contraseña de siempre.`);
  } finally {
    await prisma.$disconnect();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error("No se asignó el correo:", error.message);
    process.exit(1);
  });
}

module.exports = { asignarCorreo };
