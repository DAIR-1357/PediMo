require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");
const { crearApp } = require("./src/app");
const { leerAplicacion } = require("./src/aplicacion");
const { leerAvisos } = require("./src/avisos/configuracion");
const { crearEnvioAvisos } = require("./src/avisos/firebase");
const { leerEntorno } = require("./src/entorno");
const { iniciarLimpieza } = require("./src/limpieza");
const { iniciarCola } = require("./src/mensajes/cola");
const { leerMensajes } = require("./src/mensajes/configuracion");
const { crearEnvio, crearEnvioCodigo } = require("./src/mensajes/whatsapp");
const { leerRutas, crearRutas } = require("./src/rutasMapa");
const { crearTiempoReal } = require("./src/tiempoReal");
const { iniciarVencimientos, MOTIVO_SIN_RESPUESTA } = require("./src/vencimientos");
const { avisarCuenta } = require("./src/avisos/avisarCuenta");
const { leerPagos } = require("./src/pagos/configuracion");
const { crearPagos } = require("./src/pagos");

const prisma = new PrismaClient();
const mensajes = leerMensajes();
const aplicacion = leerAplicacion();
const avisos = leerAvisos();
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
  for (const { problema } of [mensajes, aplicacion, avisos, configRutas, configPagos]) {
    if (problema === null) continue;
    console.error(`${problema} (ver .env.example). El servidor no arranca.`);
    process.exit(1);
  }
  const PORT = process.env.PORT || 3000;
  app.listen(PORT, () => {
    console.log(
      `API en http://localhost:${PORT}. Mensajes de WhatsApp: ${mensajes.modo}. Avisos a repartidores: ${avisos.modo}. ` +
        `Rutas: ${configRutas.modo}. Pagos con tarjeta: ${configPagos.modo}`
    );
    iniciarLimpieza(prisma);
    iniciarVencimientos(prisma, {
      pagos,
      tiempoReal,
      alRechazar: (p) =>
        avisarCuenta(prisma, enviarAviso, { clienteId: p.clienteId }, { titulo: "Tu pedido no se confirmó", texto: MOTIVO_SIN_RESPUESTA }, { ahora: new Date() }),
    });
    if (mensajes.modo !== "apagado") iniciarCola(prisma, { enviar: crearEnvio(mensajes) });
  });
}

module.exports = { app, prisma };
