// Fotos públicas del catálogo. Dentro de la app la página no está en el mismo origen que el servidor.

import { ORIGEN } from './repartidor/api.js'

/** @param ruta '/api/catalogo/imagenes/…' como la da el servidor, o null */
export const urlCatalogo = (ruta) => (ruta ? ORIGEN + ruta : null)
