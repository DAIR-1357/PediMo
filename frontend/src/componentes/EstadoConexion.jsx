import { useEffect, useState } from 'react'
import { describirConexion, useEnLinea } from '../conexion.js'
import Icono from './Icono.jsx'

const ICONOS = { 'sin-conexion': 'sinSenal', pendiente: 'alerta', enviando: 'enviando', listo: 'exito' }
const CONFIRMACION_MS = 3000

/**
 * Franja bajo el encabezado. Se oculta cuando todo está al corriente, después de confirmarlo unos segundos.
 * @param alCorriente false si quedó algo por resolver: entonces no se confirma nada
 * @param textoListo confirmación breve
 */
export default function EstadoConexion({ sinConexion, sincronizando, pendientes, alCorriente = true, textoListo }) {
  const enLinea = useEnLinea()
  const [avisando, setAvisando] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const actual = describirConexion({ enLinea, sinConexion, sincronizando, pendientes, avisando })

  if ((actual !== null) !== avisando) {
    setAvisando(actual !== null)
    setConfirmando(actual === null && alCorriente)
  }

  useEffect(() => {
    if (!confirmando) return
    const temporizador = setTimeout(() => setConfirmando(false), CONFIRMACION_MS)
    return () => clearTimeout(temporizador)
  }, [confirmando])

  const aviso = actual ?? (confirmando && alCorriente ? { tipo: 'listo', texto: textoListo } : null)
  return (
    // Siempre está en la página: así los lectores de pantalla anuncian sus cambios.
    <div role="status">
      {aviso && (
        <p className={`conexion conexion-${aviso.tipo}`}>
          <Icono nombre={ICONOS[aviso.tipo]} />
          <span>{aviso.texto}</span>
        </p>
      )}
    </div>
  )
}
