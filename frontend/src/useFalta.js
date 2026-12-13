import { useEffect, useState } from 'react'

/** Milisegundos que faltan, según el reloj del teléfono; nunca negativo. Se actualiza cada segundo hasta llegar a 0. */
export function useFalta(hasta) {
  const limite = hasta === null ? null : Date.parse(hasta)
  const [ahora, setAhora] = useState(() => Date.now())
  const falta = limite === null ? null : Math.max(0, limite - ahora)
  const corre = falta !== null && falta > 0
  useEffect(() => {
    if (!corre) return undefined
    const id = setInterval(() => setAhora(Date.now()), 1000)
    return () => clearInterval(id)
  }, [corre])
  return falta
}

/** 65000 → "1:05" */
export function textoFalta(ms) {
  const segundos = Math.ceil(ms / 1000)
  return `${Math.floor(segundos / 60)}:${String(segundos % 60).padStart(2, '0')}`
}
