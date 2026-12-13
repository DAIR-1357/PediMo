import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import AvisoActualizar from './componentes/AvisoActualizar.jsx'
import { atenderAvisos } from './avisos.js'
import { atenderAtras, esApp } from './plataforma.js'
import { registrarServiceWorker } from './registroServiceWorker.js'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {esApp() && <AvisoActualizar />}
    <App />
  </StrictMode>,
)

// La app instalada ya trae sus archivos: no necesita guardarlos.
if (esApp()) {
  atenderAtras()
  atenderAvisos()
} else registrarServiceWorker({ produccion: import.meta.env.PROD, contenedor: navigator.serviceWorker })
