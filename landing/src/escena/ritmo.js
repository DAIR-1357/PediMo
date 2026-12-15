// Curvas de movimiento. Todas reciben y devuelven de 0 a 1.

export const limitar = (x) => Math.min(1, Math.max(0, x))
export const suave = (x) => x * x * (3 - 2 * x)
export const frena = (x) => 1 - (1 - x) ** 3
/** Llega, se pasa un poco y regresa. */
export const rebote = (x) => 1 + 2.4 * (x - 1) ** 3 + 1.4 * (x - 1) ** 2
export const mezclar = (a, b, x) => a + (b - a) * x

/** Qué tanto va una parte de la escena que ocurre entre los avances a y b. */
export const fase = (p, a, b, curva = suave) => curva(limitar((p - a) / (b - a)))
