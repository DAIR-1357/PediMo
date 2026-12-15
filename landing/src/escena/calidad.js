const CUADROS_POR_REVISION = 45
const LENTO_MS = 26

/** Mide los cuadros y avisa cuando el promedio sale lento. @param bajar se llama una vez por cada promedio lento */
export function crearVigia(bajar) {
  let suma = 0
  let n = 0
  return (ms) => {
    if (ms > 250) return // la pestaña estuvo detenida: no cuenta
    suma += ms
    if (++n < CUADROS_POR_REVISION) return
    const lento = suma / n > LENTO_MS
    suma = n = 0
    if (lento) bajar()
  }
}
