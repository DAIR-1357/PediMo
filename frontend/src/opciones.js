// Opciones de un producto ("Tamaño", "Extras"): las que elige el cliente y cómo se muestran. Funciones puras.
// Los precios que se suman aquí son los del menú: lo que se paga lo calcula el servidor.

/** Toca una opción. Si solo se puede una, cambia a la nueva; si ya llegó al máximo, no hace nada. */
export function alternarOpcion(grupo, elegidas, id) {
  const ids = grupo.opciones.map((o) => o.id)
  if (elegidas.includes(id)) return grupo.minimo === 1 && grupo.maximo === 1 ? elegidas : elegidas.filter((e) => e !== id)
  if (grupo.maximo === 1) return [...elegidas.filter((e) => !ids.includes(e)), id]
  return contarElegidas(grupo, elegidas) >= grupo.maximo ? elegidas : [...elegidas, id]
}

export const contarElegidas = (grupo, elegidas) => grupo.opciones.filter((o) => elegidas.includes(o.id)).length

/** Nombre del primer grupo al que le falta elegir, o null si está completo. */
export const grupoIncompleto = (grupos, elegidas) => grupos.find((g) => contarElegidas(g, elegidas) < g.minimo)?.nombre ?? null

/** Lo elegido con grupo y precio, en el orden del negocio, para guardarlo en el carrito. */
export const detallarOpciones = (grupos, elegidas) =>
  grupos.flatMap((g) =>
    g.opciones
      .filter((o) => elegidas.includes(o.id))
      .map(({ id, nombre, precioExtraCentavos }) => ({ id, grupo: g.nombre, nombre, precioExtraCentavos })),
  )

export const sumarExtras = (opciones) => opciones.reduce((total, o) => total + o.precioExtraCentavos, 0)

/** "Elige 1", "Opcional, hasta 3", "Elige de 1 a 2" */
export function textoRegla({ minimo, maximo }) {
  if (minimo === maximo) return `Elige ${minimo}`
  return minimo === 0 ? `Opcional, hasta ${maximo}` : `Elige de ${minimo} a ${maximo}`
}

/** "Tamaño: Grande · Extras: Queso, Piña". '' sin opciones. */
export function textoOpciones(opciones = []) {
  const grupos = new Map()
  for (const { grupo, nombre } of opciones) grupos.set(grupo, [...(grupos.get(grupo) ?? []), nombre])
  return [...grupos].map(([grupo, nombres]) => `${grupo}: ${nombres.join(', ')}`).join(' · ')
}
