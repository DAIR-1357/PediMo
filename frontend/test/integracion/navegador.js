// Controla Edge (o Chrome) sin ventana con el protocolo de depuración y el WebSocket de Node, sin dependencias.

import { spawn } from 'node:child_process'
import { once } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import process from 'node:process'
import { setTimeout as pausa } from 'node:timers/promises'

const RUTAS = [
  process.env.PEDIMO_NAVEGADOR, // otra ubicación
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
]
const ESPERA_MS = Number(process.env.PEDIMO_ESPERA_MS) || 10_000 // en un equipo lento, la primera carga de Vite puede tardar más

async function puertoDepuracion(perfil) {
  const limite = Date.now() + ESPERA_MS
  while (Date.now() < limite) {
    try {
      const [puerto] = fs.readFileSync(path.join(perfil, 'DevToolsActivePort'), 'utf8').split('\n')
      if (puerto) return puerto
    } catch {
      // El navegador todavía no lo escribe.
    }
    await pausa(100)
  }
  throw new Error('El navegador no arrancó')
}

export async function abrirNavegador() {
  const ejecutable = RUTAS.find((r) => r && fs.existsSync(r))
  if (!ejecutable) throw new Error('No se encontró Edge ni Chrome. Indica la ruta en PEDIMO_NAVEGADOR.')
  const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'pedimo-navegador-'))
  const proceso = spawn(ejecutable, [
    // Una página anterior congelada puede dejar a medias el borrado de IndexedDB entre un caso y otro.
    '--disable-features=BackForwardCache',
    '--headless=new', '--no-first-run', '--disable-gpu', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, 'about:blank',
  ], { stdio: 'ignore' })
  process.once('exit', () => proceso.kill())

  let ws
  const errores = []
  const esperando = new Map()
  let consecutivo = 0

  function comando(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++consecutivo
      esperando.set(id, (r) => (r.error ? reject(new Error(`${method}: ${r.error.message}`)) : resolve(r.result)))
      ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async function cerrar() {
    // Edge puede seguir en otro proceso aunque el que se arrancó ya haya terminado: se cierra por su conexión.
    const salida = proceso.exitCode === null ? once(proceso, 'exit') : null
    if (ws?.readyState === WebSocket.OPEN) {
      const cierre = once(ws, 'close')
      ws.send(JSON.stringify({ id: ++consecutivo, method: 'Browser.close' }))
      await Promise.race([cierre, pausa(5000)])
    } else {
      proceso.kill()
    }
    if (salida) await Promise.race([salida, pausa(5000).then(() => proceso.kill())])
    fs.rmSync(perfil, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 })
  }

  try {
    const puerto = await puertoDepuracion(perfil)
    const pestanas = await (await fetch(`http://127.0.0.1:${puerto}/json`)).json()
    ws = new WebSocket(pestanas.find((p) => p.type === 'page').webSocketDebuggerUrl)
    await once(ws, 'open')
    ws.addEventListener('message', ({ data }) => {
      const m = JSON.parse(data)
      if (m.id) {
        esperando.get(m.id)?.(m)
        esperando.delete(m.id)
      } else if (m.method === 'Runtime.exceptionThrown') {
        errores.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
      }
    })
    for (const dominio of ['Page', 'Runtime', 'Network']) await comando(`${dominio}.enable`)
    await comando('Emulation.setDeviceMetricsOverride', { width: 390, height: 780, deviceScaleFactor: 1, mobile: true })
  } catch (error) {
    await cerrar()
    throw error
  }

  /** Evalúa una función en la página con argumentos serializables. */
  async function evaluar(fn, ...args) {
    const expression = `(${fn})(...${JSON.stringify(args)})`
    const r = await comando('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true })
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
    return r.result.value
  }

  /** Espera a que el texto visible cumpla la expresión (o deje de cumplirla, con esperado = false). */
  async function esperarTexto(patron, esperado = true, esperaMs = ESPERA_MS) {
    const limite = Date.now() + esperaMs
    let texto = ''
    while (Date.now() < limite) {
      texto = await evaluar('() => document.body?.innerText ?? ""').catch(() => null)
      if (texto !== null && texto !== '' && patron.test(texto) === esperado) return texto
      await pausa(50)
    }
    throw new Error(`${esperado ? 'No apareció' : 'No desapareció'} ${patron}. Texto en pantalla:\n${texto}`)
  }

  return {
    comando,
    evaluar,
    esperarTexto,
    errores,
    cerrar,
    /** Clic en el botón o enlace cuyo texto empieza así. Espera a que exista y esté habilitado, como una persona. */
    async clic(texto) {
      const limite = Date.now() + ESPERA_MS
      while (Date.now() < limite) {
        const listo = await evaluar(`(texto) => {
          const e = [...document.querySelectorAll('button:not(:disabled), a')].find((x) => x.innerText.trim().startsWith(texto))
          e?.click()
          return Boolean(e)
        }`, texto)
        if (listo) return
        await pausa(50)
      }
      throw new Error(`No hay botón habilitado: ${texto}`)
    },
    /** Escribe como el teclado en el campo indicado. */
    async escribir(selector, texto) {
      await evaluar('(s) => { const e = document.querySelector(s); e.focus(); e.select() }', selector)
      await comando('Input.insertText', { text: texto })
    },
    /** Cambia el valor de un campo que no se llena tecleando, como una fecha. */
    fijarValor: (selector, valor) =>
      evaluar(`(s, v) => {
        const e = document.querySelector(s)
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(e, v)
        e.dispatchEvent(new Event('input', { bubbles: true }))
      }`, selector, valor),
    sinSenal: (offline) =>
      comando('Network.emulateNetworkConditions', { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
    async captura(archivo) {
      const { data } = await comando('Page.captureScreenshot', { format: 'png' })
      fs.writeFileSync(archivo, data, 'base64')
    },
  }
}
