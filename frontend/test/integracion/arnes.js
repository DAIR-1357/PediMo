// Arnés de integración: arranca el backend real (3100) sobre pedimo_test y Vite (5174), y los detiene al terminar.
// No correr al mismo tiempo que npm test del backend: ambos limpian las tablas de pedimo_test.

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { createRequire } from 'node:module'
import net from 'node:net'
import process from 'node:process'
import { setTimeout as pausa } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const FRONTEND = fileURLToPath(new URL('../../', import.meta.url))
const BACKEND = fileURLToPath(new URL('../../../backend/', import.meta.url))
const PUERTO_API = 3100
const PUERTO_VITE = 5174
export const URL_API = `http://127.0.0.1:${PUERTO_API}`
export const URL_VITE = `http://127.0.0.1:${PUERTO_VITE}`
const ESPERA_MS = 15_000
export const PIN = '048213'
export const CONTRASENA_ADMIN = 'una contraseña de prueba'
export const TEXTO_INTENTOS = 'Después de 5 intentos fallidos, espera 15 minutos antes de volver a intentar.'

/** Correo de prueba de la cuenta de ese teléfono. */
export const correoDe = (telefono) => `c${telefono.replace(/\D/g, '')}@prueba.test`
export const CORREO_ADMIN = 'admin@prueba.test'
/** Teléfono de prueba, distinto para cada cuenta aunque un repartidor y un restaurante tengan el mismo número. */
export const telefonoDe = (rol, id) => `747${rol === 'repartidor' ? 1 : 2}${String(id).padStart(6, '0')}`

/** Da el teléfono, el correo y el PIN de prueba a un repartidor o restaurante: { repartidorId } o { restauranteId }. */
export async function darPin(prisma, dueno) {
  const { hashSecreto } = require('../../../backend/src/secretos.js')
  const rol = dueno.repartidorId ? 'REPARTIDOR' : 'RESTAURANTE'
  const telefonoAcceso = telefonoDe(rol.toLowerCase(), dueno.repartidorId ?? dueno.restauranteId)
  await prisma.credencial.create({ data: { rol, ...dueno, telefonoAcceso, correo: correoDe(telefonoAcceso), secretoHash: await hashSecreto(PIN) } })
}

/** Da a un cliente su cuenta, con el teléfono ya verificado. */
export async function darCliente(prisma, { id, telefono }, contrasena) {
  const { hashSecreto } = require('../../../backend/src/secretos.js')
  await prisma.credencial.create({
    data: { rol: 'CLIENTE', ambito: 'CLIENTE', clienteId: id, telefonoCliente: telefono, correo: correoDe(telefono), secretoHash: await hashSecreto(contrasena) },
  })
}

/** Cuenta de solicitante con sesión, sin pasar por el código. Devuelve su token. Si ya existe, abre otra sesión. */
export async function darSolicitante(prisma, telefono, contrasena) {
  const { hashSecreto } = require('../../../backend/src/secretos.js')
  const { crearSesion } = require('../../../backend/src/sesiones.js')
  const credencial = await prisma.credencial.upsert({
    where: { telefonoAcceso: telefono },
    create: { rol: 'SOLICITANTE', telefonoAcceso: telefono, correo: correoDe(telefono), secretoHash: await hashSecreto(contrasena) },
    update: {},
  })
  return (await crearSesion(prisma, credencial)).token
}

export const crearAdministrador = (prisma) =>
  require('../../../backend/scripts/crearAdministrador.js').guardarAdministrador(prisma, {
    correo: CORREO_ADMIN, contrasena: CONTRASENA_ADMIN,
  })

/** Llena la pantalla de acceso de repartidores, negocios y administrador, como una persona. Desde el catálogo, primero va a ella. */
export async function entrarEn(nav, correo, secreto) {
  if (/Soy repartidor o negocio/.test(await nav.esperarTexto(/Quiero unirme|Soy repartidor o negocio/))) await nav.clic('Soy repartidor o negocio')
  await nav.esperarTexto(/Quiero unirme/)
  await nav.escribir('#correo', correo)
  await nav.escribir('#secreto', secreto)
  await nav.clic('Entrar')
}

export const entrarConPin = (nav, rol, id, pin = PIN) => entrarEn(nav, correoDe(telefonoDe(rol, id)), pin)

function responde(puerto, host) {
  return new Promise((resolve) => {
    const s = net.connect({ port: puerto, host, timeout: 1000 })
    const fin = (valor) => { s.destroy(); resolve(valor) }
    s.once('connect', () => fin(true)).once('error', () => fin(false)).once('timeout', () => fin(false))
  })
}

async function puertosOcupados() {
  const ocupados = []
  for (const puerto of [PUERTO_API, PUERTO_VITE]) {
    if ((await responde(puerto, '127.0.0.1')) || (await responde(puerto, '::1'))) ocupados.push(puerto)
  }
  return ocupados
}

/** Arranca node directamente, sin npm ni shell, para que kill() detenga al servidor y no a un intermediario. */
function arrancar(nombre, args, cwd, env) {
  const hijo = spawn(process.execPath, args, { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] })
  const proceso = { nombre, hijo, log: '', terminado: false }
  hijo.stdout.on('data', (d) => { proceso.log += d })
  hijo.stderr.on('data', (d) => { proceso.log += d })
  hijo.once('error', (e) => { proceso.log += e.message; proceso.terminado = true })
  hijo.once('exit', () => { proceso.terminado = true })
  process.once('exit', () => hijo.kill()) // por si la prueba se interrumpe
  return proceso
}

async function esperar(proceso, url, listo) {
  const limite = Date.now() + ESPERA_MS
  while (Date.now() < limite && !proceso.terminado) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(2000) })
      if (await listo(r)) return
    } catch {
      // Todavía no acepta conexiones.
    }
    await pausa(150)
  }
  // El log nunca debe mostrar la cadena de conexión.
  const log = proceso.log.replace(/postgres(ql)?:\/\/\S+/g, '[URL oculta]')
  throw new Error(`${proceso.nombre} no respondió en ${url}. Log:\n${log || '(vacío)'}`)
}

async function detener({ hijo, terminado }) {
  if (terminado) return
  const salida = once(hijo, 'exit')
  hijo.kill()
  await salida
}

/**
 * Ejecuta flujo(prisma, ayudantes, servidores) con los dos servidores arriba. Siempre los detiene y limpia las tablas.
 * Con produccion = true sirve el build (vite build y vite preview) en lugar del servidor de desarrollo.
 * soloApp: los pedidos nuevos no se ven ni se toman desde la web.
 * mensajes y pagos: 'apagado' o 'simulado'; nunca envían ni cobran de verdad.
 * correos: 'simulado' o 'apagado'; con Google siempre apagado, sin correos el registro queda cerrado.
 * servidores.leerCodigo(destino): último código que el backend simuló enviar a ese correo o teléfono.
 * servidores.apagar() y servidores.encender() permiten cortar la red de verdad a media prueba.
 */
export async function conServidores(t, flujo, { produccion = false, mensajes = 'apagado', correos = 'simulado', pagos = 'apagado', soloApp = false } = {}) {
  // Carga .env.test y lanza si no apunta a pedimo_test. Va antes de arrancar cualquier cosa.
  const { urlBasePrueba } = require('../../../backend/test/ayudantes/entornoPrueba.js')
  const DATABASE_URL = urlBasePrueba()
  // Si ya hubiera un servidor en el puerto, la prueba hablaría con él y no con el suyo.
  assert.deepEqual(await puertosOcupados(), [], 'Puertos ocupados antes de empezar')

  const ayudantes = require('../../../backend/test/ayudantes/baseDatos.js')
  const { restaurarReglas } = require('../../../backend/test/ayudantes/reglas.js')
  const prisma = ayudantes.crearClientePrueba()
  let procesos = []
  const problemas = []
  let fallo = null
  try {
    await ayudantes.limpiarTablas(prisma)
    await restaurarReglas(prisma)

    // El proxy de Vite apunta a este backend y no al de desarrollo (3000).
    const envVite = { ...process.env, PEDIMO_PROXY_API: URL_API }
    // El build queda en dist/: ahí no debe ir un teléfono de prueba.
    if (!produccion) Object.assign(envVite, { VITE_SOPORTE_TELEFONO: '7479999999', VITE_SOPORTE_HORARIO: 'De 9 a 21 h' })
    for (const variable of ['DATABASE_URL', 'NODE_ENV', 'VITE_API_URL']) delete envVite[variable]
    const VITE = 'node_modules/vite/bin/vite.js'

    if (produccion) {
      const build = arrancar('Build', [VITE, 'build'], FRONTEND, envVite)
      const [codigo] = await once(build.hijo, 'exit')
      assert.equal(codigo, 0, `Falló vite build:\n${build.log}`)
    }

    const encender = async () => {
      const env = {
        ...process.env,
        DATABASE_URL,
        PORT: String(PUERTO_API),
        NODE_ENV: 'test',
        PEDIMO_CLAVE_INE: ayudantes.CLAVE_INE_PRUEBA,
        PEDIMO_CLAVE_FOTOS: ayudantes.CLAVE_FOTOS_PRUEBA,
        // Definidas aquí para no tomar las de backend/.env
        PEDIMO_WHATSAPP: mensajes,
        PEDIMO_CORREO: correos,
        PEDIMO_GOOGLE_CLIENTE_ID: '',
        PEDIMO_SOLO_APP: soloApp ? 'si' : 'no',
        PEDIMO_APP_VERSION_MINIMA: '1',
        PEDIMO_FIREBASE_CLAVE: '',
        PEDIMO_PAGOS: pagos,
        PEDIMO_RUTAS: 'linea',
        PEDIMO_URL_APP: URL_VITE,
      }
      const backend = arrancar('Backend', ['index.js'], BACKEND, env)
      procesos.push(backend)
      await esperar(backend, `${URL_API}/api/health`, async (r) => r.ok && (await r.json()).ok === true)

      const puerto = ['--host', '127.0.0.1', '--port', String(PUERTO_VITE), '--strictPort']
      const vite = arrancar('Vite', [VITE, ...(produccion ? ['preview'] : []), ...puerto], FRONTEND, envVite)
      procesos.push(vite)
      await esperar(vite, `${URL_VITE}/`, (r) => r.status === 200)
    }
    const apagar = async () => {
      for (const proceso of procesos) await detener(proceso)
      procesos = []
      assert.deepEqual(await puertosOcupados(), [], 'Los servidores siguen respondiendo')
    }

    await encender()
    t.diagnostic(`Servidores arriba: backend ${PUERTO_API}, Vite ${PUERTO_VITE}${produccion ? ' (build)' : ''}`)
    const leerCodigo = (destino) => {
      const log = procesos.find((p) => p.nombre === 'Backend').log
      return [...log.matchAll(new RegExp(`Código para ${destino.replaceAll('.', '\\.')}: (\\d{6})`, 'g'))].at(-1)?.[1]
    }
    await flujo(prisma, ayudantes, { encender, apagar, leerCodigo })
  } catch (error) {
    fallo = error
  } finally {
    // Cada paso se intenta aunque falle el anterior, y sin tapar el error original.
    const intentar = (paso) => paso().catch((e) => problemas.push(e.message))
    for (const proceso of procesos) await intentar(() => detener(proceso))
    await intentar(async () => assert.deepEqual(await puertosOcupados(), [], 'Puertos ocupados al terminar'))
    await intentar(() => ayudantes.limpiarTablas(prisma))
    await intentar(() => ayudantes.verificarBase(prisma).then(() => restaurarReglas(prisma))) // otra prueba no debe heredar las que cambió esta
    await intentar(() => prisma.$disconnect())
  }
  for (const p of problemas) t.diagnostic(`Limpieza: ${p}`)
  if (fallo) throw fallo
  assert.deepEqual(problemas, [])
  t.diagnostic(`Servidores detenidos y puertos ${PUERTO_API} y ${PUERTO_VITE} libres`)
}
