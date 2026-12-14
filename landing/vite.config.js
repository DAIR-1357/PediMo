import { defineConfig } from 'vite'
import { CONFIG } from './src/config.js'

/** Las redes sociales piden direcciones completas: solo se agregan cuando ya hay dominio. */
const metaDelSitio = {
  name: 'meta-del-sitio',
  transformIndexHtml() {
    const url = CONFIG.urlSitio.replace(/\/+$/, '')
    if (!url) return []
    return [
      { tag: 'link', attrs: { rel: 'canonical', href: `${url}/` }, injectTo: 'head' },
      { tag: 'meta', attrs: { property: 'og:url', content: `${url}/` }, injectTo: 'head' },
      { tag: 'meta', attrs: { property: 'og:image', content: `${url}/compartir.jpg` }, injectTo: 'head' },
    ]
  },
}

export default defineConfig({
  plugins: [metaDelSitio],
  server: { port: 5180 },
  preview: { port: 5181 },
})
