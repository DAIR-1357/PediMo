require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { crearApp } = require("./src/app");
const { leerAplicacion } = require("./src/aplicacion");
const { leerAvisos } = require("./src/avisos/configuracion");
const { crearEnvioAvisos } = require("./src/avisos/firebase");
const { leerCorreos } = require("./src/correo/configuracion");
const { crearEnvioCorreo } = require("./src/correo/smtp");
const { leerEntorno } = require("./src/entorno");
const { crearGoogle, leerGoogle } = require("./src/google");
const { iniciarLimpieza } = require("./src/limpieza");
const { iniciarCola } = require("./src/mensajes/cola");
const { leerMensajes } = require("./src/mensajes/configuracion");
const { crearEnvio, crearEnvioCodigo } = require("./src/mensajes/whatsapp");
const { leerRutas, crearRutas } = require("./src/rutasMapa");
const { crearTiempoReal } = require("./src/tiempoReal");
const { iniciarVencimientos } = require("./src/vencimientos");
const { leerPagos } = require("./src/pagos/configuracion");
const { crearPagos } = require("./src/pagos");

const prisma = new PrismaClient();
const mensajes = leerMensajes();
const aplicacion = leerAplicacion();
const avisos = leerAvisos();
const correos = leerCorreos();
const configGoogle = leerGoogle();
const configRutas = leerRutas();
const configPagos = leerPagos();
const pagos = crearPagos(configPagos, prisma);
const tiempoReal = crearTiempoReal();
const enviarAviso = crearEnvioAvisos(avisos);
const app = crearApp(prisma, {
  mensajes,
  aplicacion,
  enviarAviso,
  enviarCodigo: crearEnvioCodigo(mensajes),
  enviarCorreo: correos.problema === null ? crearEnvioCorreo(correos) : null,
  google: crearGoogle(configGoogle),
  tiempoReal,
  rutas: crearRutas(configRutas),
  pagos,
});

// El servidor solo escucha si este archivo se ejecuta directamente (node index.js).
if (require.main === module) {
  const { claveIne, claveFotos } = leerEntorno();
  for (const [nombre, clave] of [["PEDIMO_CLAVE_INE", claveIne], ["PEDIMO_CLAVE_FOTOS", claveFotos]]) {
    if (clave !== null) continue;
    console.error(`Falta ${nombre} o tiene menos de 32 caracteres (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  for (const { problema } of [mensajes, correos, configGoogle, aplicacion, avisos, configRutas, configPagos]) {
    if (problema === null) continue;
    console.error(`${problema} (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(
      `API en http://localhost:${PORT}. Mensajes de WhatsApp: ${mensajes.modo}. Avisos a repartidores: ${avisos.modo}. ` +
        `Rutas: ${configRutas.modo}. Pagos con tarjeta: ${configPagos.modo}. Correos: ${correos.modo}. ` +
        `Entrar con Google: ${configGoogle.clienteId === null ? "apagado" : "encendido"}`
    );
    iniciarLimpieza(prisma, { enviarAviso });
    iniciarVencimientos(prisma, { pagos, tiempoReal, enviarAviso });
    if (mensajes.modo !== "apagado") iniciarCola(prisma, { enviar: crearEnvio(mensajes) });
  });
}

module.exports = { app, prisma };
