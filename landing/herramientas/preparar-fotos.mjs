// Descarga las fotos elegidas, las recorta a WebP y escribe CREDITOS.md y public/creditos.html.
// node herramientas/preparar-fotos.mjs CARPETA   (la que llenó buscar-fotos.mjs)
import { readFileSync, writeFileSync } from 'node:fs'
import sharp from 'sharp'

// nombre del archivo: [búsqueda, número en la hoja, posición del recorte]
const ELEGIDAS = {
  tacos: ['tacos', 9, 'centre'], enchiladas: ['enchiladas', 0, 'centre'], hamburguesa: ['burger', 11, 'centre'], pizza: ['pizza', 9, 'centre'],
  pan: ['pan2', 5, 'centre'], abarrotes: ['abarrotes', 1, 'centre'], mercado: ['mercado', 2, 'centre'], flores: ['flores', 10, 'centre'], farmacia: ['farmacia', 0, 'centre'],
}
const raiz = new URL('..', import.meta.url)
const escapar = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const creditos = []
for (const [nombre, [clave, n, position]] of Object.entries(ELEGIDAS)) {
  const f = JSON.parse(readFileSync(`${process.argv[2]}/${clave}.json`))[n]
  const r = await fetch(f.mini.replace('/330px-', '/1280px-'), { headers: { 'User-Agent': 'photo-search/1.0' } })
  if (!r.ok) throw new Error(`${nombre}: ${r.status}`)
  const original = Buffer.from(await r.arrayBuffer())
  for (const ancho of [480, 960]) {
    await sharp(original).resize(ancho, Math.round(ancho * 1.25), { fit: 'cover', position }).modulate({ saturation: 1.08 }).webp({ quality: 74 })
      .toFile(new URL(`public/fotos/${nombre}-${ancho}.webp`, raiz).pathname.slice(1))
  }
  creditos.push({ nombre, ...f, titulo: f.titulo.replace(/^File:|\.\w+$/g, '') })
  await new Promise((s) => setTimeout(s, 1500))
}
const CAMBIOS = 'Se recortaron, se redujeron y se ajustó el color. Las versiones de fotos CC BY-SA conservan esa misma licencia.'
writeFileSync(new URL('CREDITOS.md', raiz), `# Créditos de las fotografías\n\nVienen de Wikimedia Commons. ${CAMBIOS}\n\n${creditos.map((c) => `- **${c.nombre}**: [${c.titulo}](${c.pagina}), ${c.autor}, ${c.urlLicencia ? `[${c.licencia}](${c.urlLicencia})` : c.licencia}`).join('\n')}\n`)
writeFileSync(new URL('public/creditos.html', raiz), `<!doctype html>
<html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>Créditos de las fotografías | Pedimo</title>
<style>body{font:17px/1.6 system-ui,sans-serif;color:#071f50;max-width:720px;margin:0 auto;padding:40px 20px}a{color:#0559ad}li{margin-bottom:12px;overflow-wrap:anywhere}</style></head>
<body><p><a href="/">Volver a Pedimo</a></p><h1>Créditos de las fotografías</h1><p>Son ilustrativas y vienen de Wikimedia Commons. ${CAMBIOS}</p><ul>
${creditos.map((c) => `<li><a href="${escapar(c.pagina)}">${escapar(c.titulo)}</a>, ${escapar(c.autor)}. ${c.urlLicencia ? `<a href="${escapar(c.urlLicencia)}">${escapar(c.licencia)}</a>` : escapar(c.licencia)}</li>`).join('\n')}
</ul></body></html>\n`)
