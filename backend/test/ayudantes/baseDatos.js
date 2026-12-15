// Cliente de Prisma para pruebas sobre pedimo_test, limpieza y datos de ejemplo.

const assert = require("node:assert/strict");
const { PrismaClient } = require("@prisma/client");
const { leerIne } = require("../../src/ine");
const { generarToken, resumirToken } = require("../../src/sesiones");
const { urlBasePrueba, BASE_PRUEBA, POOL_MINIMO } = require("./entornoPrueba");

// Texto distintivo para poder buscarlo en los cuerpos de respuesta.
const CLAVE_PRUEBA = "QZ7K-CLAVE";

// Clave fija de las pruebas, nunca la de .env. El arnés del frontend la pasa a su servidor.
const CLAVE_INE_PRUEBA = "clave-de-prueba-para-la-ine-0123456789";
process.env.PEDIMO_CLAVE_INE = CLAVE_INE_PRUEBA;
const CLAVE_FOTOS_PRUEBA = "clave-de-prueba-para-las-fotos-0123456789";
process.env.PEDIMO_CLAVE_FOTOS = CLAVE_FOTOS_PRUEBA;

const TABLAS = [
  "cambios_sincronizados",
  "auditoria",
  "reclamos",
  "pedido_productos",
  "pedidos",
  "cupones",
  "entregas_efectivo",
  "repartidores",
  "restaurantes",
  "credenciales",
  "verificaciones_telefono",
  "verificaciones_correo",
  "mensajes_contacto",
  "imagenes",
  "datos_deposito",
  "informacion_seguro",
  "clientes",
];

function crearClientePrueba() {
  return new PrismaClient({ datasourceUrl: urlBasePrueba() });
}

/** Segunda verificación, ya conectado: la base real debe ser pedimo_test. */
async function verificarBase(prisma) {
  const [{ base }] = await prisma.$queryRaw`SELECT current_database() AS base`;
  if (base !== BASE_PRUEBA) throw new Error(`Conectado a "${base}", no a "${BASE_PRUEBA}". Se detienen las pruebas.`);
}

/**
 * Falla si el pool no permite dos conexiones simultáneas.
 * Dos consultas en paralelo con pg_sleep deben correr en sesiones distintas.
 */
async function verificarParalelismo(prisma) {
  const filas = await Promise.all(
    Array.from({ length: POOL_MINIMO }, () => prisma.$queryRaw`SELECT pg_backend_pid() AS pid, pg_sleep(0.2)::text AS s`)
  );
  const pids = new Set(filas.map(([f]) => f.pid));
  assert.equal(pids.size, POOL_MINIMO, "El pool de conexiones no permite paralelismo; la prueba de concurrencia no es válida.");
}

/** Como si ya hubiera escrito el código que llegó a ese correo. @returns el token para crear la contraseña */
async function correoVerificado(prisma, correo, { vence = new Date("2100-01-01") } = {}) {
  const registro = generarToken();
  await prisma.verificacionCorreo.create({ data: { correo, codigoHash: "x", creadaEn: new Date(0), venceEn: vence, registroHash: resumirToken(registro), registroVence: vence } });
  return registro;
}

async function limpiarTablas(prisma) {
  await verificarBase(prisma);
  sesiones.clear();
  const lista = TABLAS.map((t) => `"${t}"`).join(", ");
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${lista} RESTART IDENTITY CASCADE`);
}

/** Encabezados por dueño. Guarda la promesa: dos peticiones a la vez comparten la sesión. Se vacía con las tablas. */
const sesiones = new Map();

/**
 * Encabezado Authorization con una sesión creada directo en la base, sin PIN. No vence con el reloj de ninguna prueba.
 * El inicio de sesión real se prueba en rutas/sesion.test.js.
 * @param rol "REPARTIDOR" | "RESTAURANTE" | "ADMINISTRADOR" (sin id)
 */
function autorizar(prisma, rol, id) {
  const llave = `${rol}:${id}`;
  if (!sesiones.has(llave)) sesiones.set(llave, crearSesionDirecta(prisma, rol, id));
  return sesiones.get(llave);
}

async function crearSesionDirecta(prisma, rol, id) {
  const dueno = {
    REPARTIDOR: { repartidorId: id },
    RESTAURANTE: { restauranteId: id },
    ADMINISTRADOR: {},
    CLIENTE: { clienteId: id, ambito: "CLIENTE", telefonoCliente: `9${String(id).padStart(9, "0")}` },
  }[rol];
  const token = generarToken();
  await prisma.credencial.create({
    data: {
      rol,
      ...dueno,
      secretoHash: "sin PIN",
      sesiones: { create: { tokenHash: resumirToken(token), expiraEn: new Date("2100-01-01") } },
    },
  });
  return { Authorization: `Bearer ${token}` };
}

/** Crea restaurante, repartidor disponible y un pedido del ejemplo ($300 a 2 km). */
async function crearPedidoEjemplo(prisma, { estado = "PENDIENTE", asignado = false } = {}) {
  const restaurante = await prisma.restaurante.create({
    data: { nombre: "Fonda Prueba", direccion: "Centro 1", contacto: "555-0001" },
  });
  const repartidor = await prisma.repartidor.create({
    data: { nombre: "Repartidor Prueba", telefono: "555-0002", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000000") },
  });
  const pedido = await crearPedido(prisma, {
    restauranteId: restaurante.id,
    repartidorId: asignado ? repartidor.id : null,
    estado,
  });
  return { restaurante, repartidor, pedido };
}

/** Pedido del ejemplo ($300 a 2 km) para un restaurante y repartidor ya creados. */
async function crearPedido(
  prisma,
  { restauranteId, repartidorId = null, estado = "PENDIENTE", dia = "2026-11-25", claveEntrega = CLAVE_PRUEBA }
) {
  return prisma.pedido.create({
    data: {
      restauranteId,
      repartidorId,
      dia: new Date(dia),
      clienteNombre: "Cliente Prueba",
      clienteTelefono: "7475550003",
      clienteDireccion: "Calle 2",
      claveEntrega,
      montoComida: "300.00",
      distanciaKm: "2.00",
      tarifaCliente: "30.00",
      pagoRepartidor: "27.00",
      comisionEnvio: "3.00",
      comisionRestaurante: "30.00",
      estado,
    },
  });
}

module.exports = {
  correoVerificado,
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  autorizar,
  crearPedidoEjemplo,
  crearPedido,
  CLAVE_PRUEBA,
  CLAVE_INE_PRUEBA,
  CLAVE_FOTOS_PRUEBA,
};
