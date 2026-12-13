// Lo que el negocio escribe en las opciones de un producto. Funciones puras; las reglas las valida el servidor.

import { centavosAPesos, pesosACentavos } from '../admin/montos.js'
import { nuevoIdRegistro } from './registro.js'

// clave: solo para la pantalla, porque lo nuevo todavía no tiene id.
export const opcionNueva = () => ({ clave: nuevoIdRegistro(), nombre: '', precio: '' })
export const grupoNuevo = () => ({ clave: nuevoIdRegistro(), nombre: '', minimo: '1', maximo: '1', opciones: [opcionNueva(), opcionNueva()] })

/** De lo guardado a lo que se edita. */
export const paraEditar = (grupos) =>
  grupos.map((g) => ({
    clave: nuevoIdRegistro(),
    id: g.id,
    nombre: g.nombre,
    minimo: String(g.minimo),
    maximo: String(g.maximo),
    opciones: g.opciones.map((o) => ({
      clave: nuevoIdRegistro(),
      id: o.id,
      nombre: o.nombre,
      precio: o.precioExtraCentavos === 0 ? '' : centavosAPesos(o.precioExtraCentavos),
    })),
  }))

const conId = (id) => (id === undefined ? {} : { id })

/**
 * De lo escrito a lo que espera el servidor. Los renglones de opción vacíos se ignoran y sin precio no hay cargo extra.
 * @throws {Error} con el primer dato que falta, en español
 */
export function prepararGrupos(grupos) {
  return grupos.map((g) => {
    const nombre = g.nombre.trim()
    if (nombre === '') throw new Error('Escribe el nombre de cada grupo, por ejemplo Tamaño')
    const opciones = g.opciones
      .filter((o) => o.nombre.trim() !== '' || o.precio.trim() !== '')
      .map((o) => {
        if (o.nombre.trim() === '') throw new Error(`Falta el nombre de una opción de ${nombre}`)
        const precioExtraCentavos = o.precio.trim() === '' ? 0 : pesosACentavos(o.precio, `el precio extra de ${o.nombre.trim()}`)
        return { ...conId(o.id), nombre: o.nombre.trim(), precioExtraCentavos }
      })
    if (opciones.length === 0) throw new Error(`Agrega al menos una opción a ${nombre}`)
    const [minimo, maximo] = [g.minimo, g.maximo].map((texto) => {
      if (!/^\d{1,2}$/.test(texto.trim())) throw new Error(`Escribe cuántas opciones se eligen de ${nombre}`)
      return Number(texto)
    })
    if (maximo < 1 || maximo > opciones.length) throw new Error(`En ${nombre}, el máximo debe ser de 1 a ${opciones.length}`)
    if (minimo > maximo) throw new Error(`En ${nombre}, el mínimo no puede pasar del máximo`)
    return { ...conId(g.id), nombre, minimo, maximo, opciones }
  })
}
