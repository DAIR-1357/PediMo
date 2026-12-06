import process from 'node:process'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // También lo usa npm run preview. Las pruebas de integración lo apuntan a su propio backend.
    proxy: { '/api': process.env.PEDIMO_PROXY_API ?? 'http://localhost:3000' },
  },
})
