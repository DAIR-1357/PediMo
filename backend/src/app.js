// Construye la app de Express con el cliente de Prisma que se le pase (desarrollo o pruebas).

const express = require("express");
const cors = require("cors");
const { APLICACION_INICIAL } = require("./aplicacion");
const { crearRutasAdmin } = require("./rutas/admin");
const { crearRutasCatalogo } = require("./rutas/catalogo");
const { crearRutasCliente } = require("./rutas/cliente");
const { crearRutasClienteCuenta } = require("./rutas/clienteCuenta");
const { crearRutasDescargas } = require("./rutas/descargas");
const { crearRutasRegistro } = require("./rutas/registro");
const { crearRutasRepartidor } = require("./rutas/repartidor");
const { crearRutasRestaurante } = require("./rutas/restaurante");
const { crearRutasSesion } = require("./rutas/sesion");
const { crearRutasSolicitudes } = require("./rutas/solicitudes");
const { crearWebhookWhatsapp } = require("./rutas/webhookWhatsapp");
const { MENSAJES_APAGADOS } = require("./mensajes/configuracion");
const { crearDescargas } = require("./descargas");
const { crearReparto } = require("./repartir");
const { crearTiempoReal } = require("./tiempoReal");
const { crearUbicaciones } = require("./ubicaciones");
const { crearRutas } = require("./rutasMapa");
const { avisarCuenta } = require("./avisos/avisarCuenta");
const { CUENTA_REPARTIDOR, pedidoNegocio } = require("./avisos/destinos");
const { aPesos } = require("./calculos/dinero");
const { registrarPedidosCliente } = require("./rutas/pedidosCliente");
const { crearRutasPagos } = require("./rutas/pagos");

/**
 * ahora: reloj del servidor; las pruebas pasan uno fijo.
 * mensajes: lo que devuelve leerMensajes(). La app solo los guarda; los envía la cola que inicia index.js.
 * aplicacion: lo que devuelve leerAplicacion().
 * enviarAviso: lo que devuelve crearEnvioAvisos(); null: sin avisos de pedido nuevo.
 * enviarCodigo: lo que devuelve crearEnvioCodigo(); null: nadie puede registrarse.
 * tiempoReal: las pruebas pasan el suyo para ver sus conexiones.
 * ubicaciones: última ubicación de los repartidores (src/ubicaciones.js); las pruebas pasan la suya.
 * rutas: lo que devuelve crearRutas() (src/rutasMapa); por omisión, línea recta.
 * pagos: procesador de tarjeta (src/pagos); null: la app solo acepta efectivo.
 */
function crearApp(
  prisma,
  {
    ahora = () => new Date(),
    mensajes = MENSAJES_APAGADOS,
    aplicacion = APLICACION_INICIAL,
    enviarAviso = null,
    enviarCodigo = null,
    tiempoReal = crearTiempoReal(),
    ubicaciones = null,
    rutas = crearRutas(),
    pagos = null,
  } = {}
) {
  const app = express();
  ubicaciones ??= crearUbicaciones({ ahora });
  const descargas = crearDescargas({ ahora });
  const reparto = crearReparto(prisma, { tiempoReal, enviarAviso, avisarCuenta });

  app.use(cors());
  if (mensajes.modo === "meta") app.use("/api/whatsapp/webhook", crearWebhookWhatsapp(prisma, mensajes));
  // Estas rutas reciben fotos: hasta 5 de 500 KB en base64. Las demás conservan el límite normal.
  app.use(["/api/solicitudes", "/api/repartidor/perfil", "/api/cliente/cuenta/soporte"], express.json({ limit: "4mb" }));
  // Comprobante de pago del repartidor: una foto.
  app.use("/api/repartidor/depositos", express.json({ limit: "1mb" }));
  // Factura que sube el administrador: PDF y XML de hasta 1 MB cada uno, en base64.
  app.use("/api/admin/facturas", express.json({ limit: "3mb" }));
  // Imágenes del catálogo: una de 500 KB por petición.
  app.use(["/api/restaurante/imagenes", "/api/restaurante/productos"], express.json({ limit: "1mb" }));
  app.use(express.json());

  app.get("/api/health", async (req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.json({ ok: true, db: "conectada" });
    } catch (error) {
      res.status(500).json({ ok: false, error: "No se pudo conectar a la base de datos" });
    }
  });

  // Pública: la web sabe si oculta los pedidos nuevos, la app si debe actualizarse, y ambas si hay registro.
  app.get("/api/app", (req, res) => {
    const { soloApp, versionMinima } = aplicacion;
    res.set("Cache-Control", "no-store").json({ ok: true, soloApp, versionMinima, registroAbierto: enviarCodigo !== null });
  });

  app.use("/api/sesion", crearRutasSesion(prisma, { ahora }));
  app.use("/api/registro", crearRutasRegistro(prisma, { ahora, enviar: enviarCodigo }));
  app.use("/api/solicitudes", crearRutasSolicitudes(prisma, { ahora }));
  app.use("/api/repartidor", crearRutasRepartidor(prisma, { ahora, reparto, mensajes, soloApp: aplicacion.soloApp, tiempoReal, ubicaciones, enviarAviso, avisarCuenta, pagos }));
  app.use("/api/restaurante", crearRutasRestaurante(prisma, { ahora, reparto, mensajes, enviarAviso, tiempoReal, ubicaciones, pagos, avisarCuenta, descargas }));
  app.use("/api/descargas", crearRutasDescargas(descargas));
  const registrarPedidos = (router) =>
    registrarPedidosCliente(router, prisma, { ahora, rutas, pagos, tiempoReal, ubicaciones, enviarAviso, avisarCuenta });
  app.use("/api/cliente/cuenta", crearRutasClienteCuenta(prisma, { ahora, registrarPedidos, tiempoReal, enviarAviso, avisarCuenta }));
  app.use("/api/cliente", crearRutasCliente(prisma, { ahora, tiempoReal, ubicaciones }));
  app.use("/api/catalogo", crearRutasCatalogo(prisma, { ahora, conTarjeta: pagos !== null }));
  if (pagos) {
    const alAprobar = (pedido) => {
      tiempoReal.avisarPedido(pedido);
      avisarCuenta(prisma, enviarAviso, { restauranteId: pedido.restauranteId }, { titulo: "Pedido por aceptar", texto: `Pedido ${pedido.id} pagado con tarjeta`, ...pedidoNegocio(pedido.id) }, { ahora: ahora() });
    };
    const alPagarDeuda = ({ repartidorId, montoCentavos }) =>
      avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo: "Recibimos tu pago", texto: `Ya contamos $${aPesos(montoCentavos)} en tu cuenta`, ...CUENTA_REPARTIDOR }, { ahora: ahora() });
    app.use("/api/pagos", crearRutasPagos(pagos, { ahora, alAprobar, alPagarDeuda }));
  }
  app.use("/api/admin", crearRutasAdmin(prisma, { ahora, tiempoReal, pagos, enviarAviso, avisarCuenta }));

  // JSON mal formado y errores no atendidos por las rutas.
  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error && error.type === "entity.parse.failed") return res.status(400).json({ ok: false, error: "JSON inválido" });
    if (error && error.type === "entity.too.large") return res.status(413).json({ ok: false, error: "Lo que enviaste pesa demasiado" });
    console.error(error && error.name ? `${error.name}: ${error.message}` : error);
    res.status(500).json({ ok: false, error: "Error interno del servidor" });
  });

  return app;
}

module.exports = { crearApp };
