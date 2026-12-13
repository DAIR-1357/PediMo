import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

/** Dentro de la app no hay "mismo origen": sin estas direcciones compilaría bien y no funcionaría. */
function exigirDirecciones(env) {
  for (const variable of ['VITE_API_URL', 'VITE_URL_WEB']) {
    // http solo para probar en este equipo (docs/app-android.md).
    if (!/^(https:\/\/[^/]+|http:\/\/localhost(:\d+)?)$/.test(env[variable] ?? '')) {
      throw new Error(`${variable} debe ser https://DOMINIO, sin diagonal al final. Va en .env.app.local (ver .env.example)`)
    }
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const app = mode === 'app'
  if (app) exigirDirecciones(loadEnv(mode, import.meta.dirname))
  return {
    plugins: [react()],
    // Aparte de dist/, para no publicar en la web el build de la app.
    build: { outDir: app ? 'dist-app' : 'dist' },
    server: {
      // También lo usa npm run preview. Las pruebas de integración lo apuntan a su propio backend.
      proxy: { '/api': process.env.PEDIMO_PROXY_API ?? 'http://localhost:3000' },
    },
  }
})
