// Busca fotos con licencia libre en Wikimedia Commons y arma una hoja de contactos.
// node herramientas/buscar-fotos.mjs CARPETA clave "búsqueda" [clave "búsqueda" ...]
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const [carpeta, ...pares] = process.argv.slice(2)
const LIBRES = /^(cc0|public domain|cc by(-sa)? [\d.]+)/i
const sinHtml = (t = '') => t.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim()
const pausa = (ms) => new Promise((r) => setTimeout(r, ms))
const cabeceras = { 'User-Agent': 'photo-search/1.0' }

for (let i = 0; i < pares.length; i += 2) {
  if (i > 0) await pausa(20_000) // la API limita las búsquedas seguidas
  const [clave, texto] = pares.slice(i, i + 2)
  const q = new URLSearchParams({
    action: 'query', format: 'json', generator: 'search', gsrnamespace: 6, gsrlimit: 24, gsrsearch: `${texto} filetype:bitmap`,
    prop: 'imageinfo', iiprop: 'url|size|extmetadata', iiurlwidth: 330,
  })
  const { query } = await (await fetch(`https://commons.wikimedia.org/w/api.php?${q}`, { headers: cabeceras })).json()
  const fotos = Object.values(query?.pages ?? {}).sort((a, b) => a.index - b.index).map((p) => {
    const [f] = p.imageinfo
    const m = f.extmetadata
    return { titulo: p.title, ancho: f.width, alto: f.height, mini: f.thumburl, url: f.url, pagina: f.descriptionurl, autor: sinHtml(m.Artist?.value), licencia: m.LicenseShortName?.value ?? '', urlLicencia: m.LicenseUrl?.value ?? '' }
  }).filter((f) => f.ancho >= 1600 && LIBRES.test(f.licencia)).slice(0, 12)
  const piezas = []
  for (const [n, f] of fotos.entries()) {
    const r = await fetch(f.mini, { headers: cabeceras })
    await pausa(700)
    if (!r.ok) continue
    const input = await sharp(Buffer.from(await r.arrayBuffer())).resize(300, 220, { fit: 'contain', background: '#222' })
      .composite([{ input: Buffer.from(`<svg width="40" height="30"><rect width="40" height="30" fill="#000"/><text x="8" y="22" font-size="20" fill="#fff">${n}</text></svg>`), left: 0, top: 0 }]).png().toBuffer()
    piezas.push({ input, left: (n % 4) * 300, top: Math.floor(n / 4) * 220 })
  }
  writeFileSync(`${carpeta}/${clave}.json`, JSON.stringify(fotos, null, 1))
  await sharp({ create: { width: 1200, height: 660, channels: 3, background: '#222' } }).composite(piezas).jpeg({ quality: 70 }).toFile(`${carpeta}/${clave}.jpg`)
  console.log(clave, fotos.length, piezas.length)
}
