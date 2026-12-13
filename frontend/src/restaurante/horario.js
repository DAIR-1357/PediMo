// Horario de la tienda: { "0": [["08:00", "16:00"]], … } con 0 = domingo. Un día sin rangos está cerrado.
// Funciones puras. Las reglas finales las valida el servidor (backend/src/horario.js).

/** [clave, nombre], de lunes a domingo. */
export const DIAS = [
  ['1', 'Lunes'], ['2', 'Martes'], ['3', 'Miércoles'], ['4', 'Jueves'], ['5', 'Viernes'], ['6', 'Sábado'], ['0', 'Domingo'],
]
export const MAX_RANGOS = 3
const RANGO_INICIAL = ['09:00', '18:00']

export const rangosDe = (horario, dia) => horario[dia] ?? []

export const agregarRango = (horario, dia) => ({ ...horario, [dia]: [...rangosDe(horario, dia), RANGO_INICIAL] })

export const quitarRango = (horario, dia, i) => ({ ...horario, [dia]: rangosDe(horario, dia).filter((_, j) => j !== i) })

/** @param extremo 0 = abre, 1 = cierra */
export const cambiarHora = (horario, dia, i, extremo, hora) => ({
  ...horario,
  [dia]: rangosDe(horario, dia).map((r, j) => (j === i ? r.map((h, e) => (e === extremo ? hora : h)) : r)),
})

export const copiarATodos = (horario, dia) => Object.fromEntries(DIAS.map(([d]) => [d, rangosDe(horario, dia)]))

/** Todos los días con el mismo horario: un punto de partida para corregir. */
export const horarioInicial = () => copiarATodos({ 1: [RANGO_INICIAL] }, '1')

/** @throws {Error} con el primer dato que falta */
export function prepararHorario(horario) {
  for (const [dia, nombre] of DIAS) {
    for (const [abre, cierra] of rangosDe(horario, dia)) {
      if (!abre || !cierra) throw new Error(`${nombre}: escribe a qué hora abre y cierra`)
      if (abre === cierra) throw new Error(`${nombre}: la hora de abrir y la de cerrar son iguales`)
    }
  }
  if (DIAS.every(([dia]) => rangosDe(horario, dia).length === 0)) throw new Error('Agrega el horario de al menos un día')
  return Object.fromEntries(DIAS.map(([dia]) => [dia, rangosDe(horario, dia)]))
}

/** Agrega o cambia una fecha. @param horario ['09:00', '14:00'], o null: ese día no abre. @throws {Error} con el dato que falta */
export function agregarFecha(fechas, dia, horario) {
  if (!dia) throw new Error('Elige la fecha')
  if (horario === null) return { ...fechas, [dia]: [] }
  const [abre, cierra] = horario
  if (!abre || !cierra) throw new Error('Escribe a qué hora abres y cierras ese día')
  if (abre === cierra) throw new Error('La hora de abrir y la de cerrar son iguales')
  return { ...fechas, [dia]: [[abre, cierra]] }
}

/** null cuando ya no queda ninguna: así lo espera el servidor. */
export function quitarFecha(fechas, dia) {
  const resto = Object.fromEntries(Object.entries(fechas).filter(([d]) => d !== dia))
  return Object.keys(resto).length > 0 ? resto : null
}

/** "Cerrado" o "De 09:00 a 14:00" */
export const textoRangos = (rangos) => (rangos.length === 0 ? 'Cerrado' : rangos.map(([a, c]) => `De ${a} a ${c}`).join(' y '))

/** "Abre hoy a las 08:00" o "Abre el lunes a las 08:00". null si no se sabe. @param abre { dia, hora, hoy } del servidor */
export function textoApertura(abre) {
  if (!abre) return null
  return abre.hoy ? `Abre hoy a las ${abre.hora}` : `Abre el ${abre.dia} a las ${abre.hora}`
}
