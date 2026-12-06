// Datos del repartidor guardados en el teléfono (IndexedDB con Dexie).
// Cada fila lleva repartidorId: un cambio siempre se envía con la identidad de quien lo hizo.

import Dexie from 'dexie'
import { construirVista, ErrorCambio, prepararCambio, sinClave, validarMotivo } from './reglas.js'

function nuevoIdCambio() {
  // crypto.randomUUID no existe en http fuera de localhost (pruebas desde el teléfono en la red local).
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
}

export function crearAlmacen(nombre = 'pedimo-repartidor') {
  const db = new Dexie(nombre)
  // No editar versiones ya publicadas: cada cambio de esquema es una versión nueva.
  db.version(1).stores({
    pedidos: 'id, repartidorId',
    // estado: PENDIENTE (por enviar) o ERROR (el servidor no pudo procesarlo; no se reenvía solo).
    cola: '++orden, &idCambio, pedidoId, repartidorId, [repartidorId+estado]',
    rechazos: 'idCambio, repartidorId',
    sincronizaciones: 'repartidorId',
  })
  // Registro de los cambios con ERROR que el repartidor descartó. Solo queda en el teléfono.
  db.version(2).stores({ descartes: 'idCambio, repartidorId' })

  return {
    /** Valida y encola en una sola transacción: dos toques seguidos no encolan el cambio dos veces. */
    encolar(repartidorId, datos, ahora = new Date()) {
      return db.transaction('rw', db.pedidos, db.cola, async () => {
        const guardado = await db.pedidos.get(datos.pedidoId)
        const pedido = guardado?.repartidorId === repartidorId ? guardado : undefined
        const cola = await db.cola.where({ repartidorId, estado: 'PENDIENTE' }).sortBy('orden')
        const cambio = {
          ...prepararCambio(pedido, cola, datos),
          idCambio: nuevoIdCambio(),
          repartidorId,
          estado: 'PENDIENTE',
          horaTelefono: ahora.toISOString(),
        }
        await db.cola.add(cambio)
        return cambio.idCambio
      })
    },

    /** Cambios por enviar, en el orden en que se hicieron. */
    async leerPendientes(repartidorId, limite) {
      const cola = await db.cola.where({ repartidorId, estado: 'PENDIENTE' }).sortBy('orden')
      return cola.slice(0, limite)
    },

    /** Guarda las respuestas del servidor y quita de la cola lo resuelto, todo o nada. */
    guardarResultados(pares) {
      return db.transaction('rw', db.pedidos, db.cola, db.rechazos, async () => {
        for (const { cambio, respuesta } of pares) {
          if (respuesta.resultado === 'ERROR') {
            // Se conserva a la vista del repartidor, pero ya sin la clave.
            await db.cola.put({ ...sinClave(cambio), estado: 'ERROR', razon: respuesta.error || 'Error desconocido' })
            continue
          }
          if (respuesta.resultado === 'RECHAZADO') {
            const { idCambio, repartidorId, pedidoId, a, horaTelefono } = cambio
            const razon = respuesta.razon || 'Rechazado por el servidor'
            await db.rechazos.put({ idCambio, repartidorId, pedidoId, a, horaTelefono, razon })
          }
          await db.cola.delete(cambio.orden)

          const pedido = respuesta.pedido
          if (!pedido) continue
          // La respuesta no trae el restaurante: se mezcla con lo guardado. Si el pedido ya no es
          // de este repartidor, se borran del teléfono los datos del cliente.
          if (pedido.repartidorId === cambio.repartidorId) await db.pedidos.update(cambio.pedidoId, pedido)
          else await db.pedidos.delete(cambio.pedidoId)
        }
      })
    },

    /** Sustituye los pedidos del repartidor por los del servidor y guarda la fecha. */
    reemplazarPedidos(repartidorId, pedidos, sincronizadoEn) {
      return db.transaction('rw', db.pedidos, db.sincronizaciones, async () => {
        await db.pedidos.where({ repartidorId }).delete()
        await db.pedidos.bulkPut(pedidos)
        await db.sincronizaciones.put({ repartidorId, fecha: sincronizadoEn })
      })
    },

    /** Agrega un pedido recién tomado, sin tocar los demás. */
    guardarPedido(pedido) {
      return db.pedidos.put(pedido)
    },

    /**
     * Al cerrar la sesión: con la cola vacía borra los pedidos, que tienen datos de clientes. Con cambios por enviar
     * o con ERROR conserva todo hasta que su dueño vuelva a entrar. Devuelve true si borró.
     */
    limpiarAlSalir(repartidorId) {
      return db.transaction('rw', db.pedidos, db.cola, db.sincronizaciones, async () => {
        if ((await db.cola.where({ repartidorId }).count()) > 0) return false
        await db.pedidos.where({ repartidorId }).delete()
        await db.sincronizaciones.delete(repartidorId)
        return true
      })
    },

    leerVista(repartidorId) {
      return db.transaction('r', db.pedidos, db.cola, db.rechazos, db.sincronizaciones, async () =>
        construirVista({
          pedidos: await db.pedidos.where({ repartidorId }).sortBy('id'),
          cola: await db.cola.where({ repartidorId }).sortBy('orden'),
          rechazos: await db.rechazos.where({ repartidorId }).sortBy('horaTelefono'),
          ultimaSincronizacion: (await db.sincronizaciones.get(repartidorId))?.fecha ?? null,
        }),
      )
    },

    /** El repartidor ya leyó la razón del rechazo. */
    descartarRechazo(idCambio) {
      return db.rechazos.delete(idCambio)
    },

    /**
     * Quita de la cola un cambio con ERROR y registra el descarte con fecha, motivo y error del servidor.
     * Los pendientes no se pueden descartar.
     */
    descartarError(repartidorId, idCambio, motivo, ahora = new Date()) {
      return db.transaction('rw', db.cola, db.descartes, async () => {
        const texto = validarMotivo(motivo, 'Escribe el motivo para descartar el cambio')
        const cambio = await db.cola.get({ idCambio })
        if (cambio?.repartidorId !== repartidorId || cambio.estado !== 'ERROR') {
          throw new ErrorCambio('Solo se pueden descartar cambios con error')
        }
        const { pedidoId, a, horaTelefono, razon } = cambio
        await db.descartes.add({
          idCambio, repartidorId, pedidoId, a, horaTelefono,
          errorServidor: razon, motivo: texto, descartadoEn: ahora.toISOString(),
        })
        await db.cola.delete(cambio.orden)
      })
    },

    leerDescartes(repartidorId) {
      return db.descartes.where({ repartidorId }).sortBy('descartadoEn')
    },

    cerrar: () => db.close(),
    borrarTodo: () => db.delete(), // solo para pruebas
  }
}
