// Guarda las imágenes fijas de las escenas 3D y la que se comparte en redes. Con `npm run dev` abierto:
// node herramientas/capturar.mjs
import { fileURLToPath } from 'node:url'
import puppeteer from 'puppeteer-core'
import sharp from 'sharp'

const CHROME = process.env.CHROME ?? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
const destino = (n) => fileURLToPath(new URL(`../public/${n}`, import.meta.url))
const navegador = await puppeteer.launch({ executablePath: CHROME, args: ['--enable-unsafe-swiftshader', '--use-angle=d3d11'] })
const pagina = await navegador.newPage()
pagina.on('console', (m) => ['error', 'warn'].includes(m.type()) && console.log(m.text()))
pagina.on('pageerror', (e) => console.log(e.message))

async function tomar(width, height, soloEscena) {
  await pagina.setViewport({ width, height, deviceScaleFactor: 1.5 })
  await pagina.goto('http://localhost:5180/?fija', { waitUntil: 'load' })
  await pagina.waitForSelector('canvas.dibujada', { timeout: 60_000 })
  await pagina.addStyleTag({ content: '.portada{border-radius:0!important}' })
  if (soloEscena) await pagina.addStyleTag({ content: '.barra,.portada-texto,.escena::after{display:none!important}.escena{height:100%!important;position:absolute!important;inset:0!important}.portada{height:100vh;min-height:0!important;border-radius:0!important}' })
  await new Promise((r) => setTimeout(r, 1500))
  return pagina.screenshot()
}
await sharp(await tomar(1600, 900, true)).resize(1600).webp({ quality: 78 }).toFile(destino('escena.webp'))
await sharp(await tomar(800, 780, true)).resize(900).webp({ quality: 76 }).toFile(destino('escena-movil.webp'))
await sharp(await tomar(1200, 630, false)).resize(1200, 630).jpeg({ quality: 82 }).toFile(destino('compartir.jpg'))

// Las demás escenas, ya terminadas y sin fondo. p: en qué momento se ve mejor cada una.
const MOMENTOS = { antojo: 0, maqueta: 0, tienda: 1, armado: 1, candado: 1, simbolo: 1 }
await pagina.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1.5 })
await pagina.goto('http://localhost:5180/?fija', { waitUntil: 'load' })
await pagina.waitForFunction((n) => window.pedimoEscenas?.puestos.filter((p) => p.vista).length === n, { timeout: 60_000 }, Object.keys(MOMENTOS).length)
for (const [nombre, p] of Object.entries(MOMENTOS)) {
  const datos = await pagina.evaluate((n, avance) => {
    const { puestos, dibujar } = window.pedimoEscenas
    const puesto = puestos.find((x) => x.nombre === n)
    puesto.estado.p = avance
    dibujar(puesto, 1)
    return puesto.canvas.toDataURL()
  }, nombre, p)
  await sharp(Buffer.from(datos.split(',')[1], 'base64')).trim().resize({ width: 1100, withoutEnlargement: true }).webp({ quality: 80 }).toFile(destino(`escenas/${nombre}.webp`))
}
await navegador.close()
