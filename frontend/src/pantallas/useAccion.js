import { useState } from 'react'

/** Ejecuta una acción a la vez y guarda su mensaje de error. ejecutar() devuelve true si salió bien. */
export function useAccion() {
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState(null)

  async function ejecutar(accion) {
    setOcupado(true)
    setError(null)
    try {
      await accion()
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setOcupado(false)
    }
  }

  return { ocupado, error, ejecutar }
}
