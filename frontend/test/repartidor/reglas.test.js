import assert from 'node:assert/strict'
import test from 'node:test'
import {
  accionesPermitidas, aCambioApi, construirVista, emparejarResultados, ErrorCambio, esperaReintentoMs, estadoEfectivo, notaCancelar,
  notaPago, pagoAlRestaurante, prepararCambio, puedeMarcarImpago,
} from '../../src/repartidor/reglas.js'

const pedido = { id: 1, estado: 'ASIGNADO', claveBloqueada: false }
const recogido = { ...pedido, estado: 'RECOGIDO' }
const enCola = (a, extra) => ({ pedidoId: 1, a, estado: 'PENDIENTE', ...extra })

test('estadoEfectivo: aplica los pendientes en orden e ignora errores y otros pedidos', () => {
  assert.equal(estadoEfectivo(pedido, []), 'ASIGNADO')
  assert.equal(estadoEfectivo(pedido, [enCola('RECOGIDO'), enCola('ENTREGADO')]), 'ENTREGADO')
  assert.equal(estadoEfectivo(pedido, [enCola('RECOGIDO', { estado: 'ERROR' }), enCola('RECOGIDO', { pedidoId: 9 })]), 'ASIGNADO')
})

test('prepararCambio: recoger y entregar sin señal, uno tras otro', () => {
  assert.deepEqual(prepararCambio(pedido, [], { a: 'RECOGIDO' }), { pedidoId: 1, a: 'RECOGIDO' })
  assert.deepEqual(prepararCambio(pedido, [enCola('RECOGIDO')], { a: 'ENTREGADO', claveEntrega: ' 0042 ' }), {
    pedidoId: 1, a: 'ENTREGADO', claveEntrega: '0042',
  })
})

test('prepararCambio: rechaza lo que el servidor rechazaría', () => {
  const casos = [
    [undefined, [], { a: 'RECOGIDO' }, /no está en este teléfono/],
    [pedido, [], { a: 'ENTREGADO', claveEntrega: '1' }, /No se puede pasar/],
    [pedido, [enCola('RECOGIDO')], { a: 'RECOGIDO' }, /No se puede pasar/],
    [recogido, [], { a: 'ENTREGADO', claveEntrega: ' ' }, /Falta la clave/],
    [{ ...recogido, claveBloqueada: true }, [], { a: 'ENTREGADO', claveEntrega: '1' }, /avisa a la plataforma/],
    [pedido, [], { a: 'CANCELADO', motivo: ' ' }, /requiere motivo/],
    [pedido, [], { a: 'CANCELADO', motivo: 'x'.repeat(501) }, /máximo 500/],
  ]
  for (const [p, cola, datos, mensaje] of casos) {
    assert.throws(() => prepararCambio(p, cola, datos), (e) => e instanceof ErrorCambio && mensaje.test(e.message))
  }
})

test('soltar: solo antes de recoger y con motivo; después ya no hace nada más con él', () => {
  assert.deepEqual(prepararCambio(pedido, [], { a: 'PENDIENTE', motivo: ' Se ponchó la moto ' }), { pedidoId: 1, a: 'PENDIENTE', motivo: 'Se ponchó la moto' })
  assert.throws(() => prepararCambio(pedido, [], { a: 'PENDIENTE', motivo: '' }), /por qué no puedes/)
  assert.throws(() => prepararCambio(pedido, [enCola('RECOGIDO')], { a: 'PENDIENTE', motivo: 'x' }), /No se puede pasar/)
  assert.throws(() => prepararCambio(pedido, [enCola('PENDIENTE')], { a: 'RECOGIDO' }), /No se puede pasar/)
})

test('prepararCambio: la clave solo se guarda al entregar', () => {
  assert.equal('claveEntrega' in prepararCambio(pedido, [], { a: 'RECOGIDO', claveEntrega: '1' }), false)
  assert.equal('claveEntrega' in prepararCambio(pedido, [], { a: 'CANCELADO', motivo: 'cerrado', claveEntrega: '1' }), false)
})

test('impago: solo en efectivo y ya recogido, aunque recogerlo siga en la cola', () => {
  const datos = { a: 'CANCELADO', motivo: 'No quiso pagar', causa: 'IMPAGO' }
  assert.throws(() => prepararCambio(pedido, [], datos), ErrorCambio)
  const cambio = prepararCambio(pedido, [enCola('RECOGIDO')], datos)
  assert.equal(cambio.causa, 'IMPAGO')
  assert.equal(aCambioApi(cambio).causa, 'IMPAGO')
  assert.equal('causa' in prepararCambio(pedido, [], { a: 'CANCELADO', motivo: 'Cerrado' }), false)
  assert.equal(puedeMarcarImpago({ estado: 'RECOGIDO', metodoPago: 'TARJETA' }), false)
  assert.equal(puedeMarcarImpago({ estado: 'RECOGIDO' }), true)
})

test('alcohol: no se entrega sin confirmar la edad, y se cancela por menor solo ya recogido', () => {
  const conAlcohol = { ...pedido, estado: 'RECOGIDO', requiereEdad: true }
  assert.throws(() => prepararCambio(conAlcohol, [], { a: 'ENTREGADO', claveEntrega: '0042', edadConfirmada: false }), /mayor de edad/)
  assert.equal(aCambioApi(prepararCambio(conAlcohol, [], { a: 'ENTREGADO', claveEntrega: '0042', edadConfirmada: true })).edadConfirmada, true)
  assert.equal('edadConfirmada' in prepararCambio({ ...conAlcohol, requiereEdad: false }, [], { a: 'ENTREGADO', claveEntrega: '0042', edadConfirmada: false }), false)
  const menor = { a: 'CANCELADO', motivo: 'No trae INE', causa: 'MENOR' }
  assert.equal(prepararCambio(conAlcohol, [], menor).causa, 'MENOR')
  for (const otro of [{ ...conAlcohol, estado: 'ASIGNADO' }, { ...conAlcohol, requiereEdad: undefined }]) assert.throws(() => prepararCambio(otro, [], menor), ErrorCambio)
})

test('aCambioApi: solo los campos que espera el servidor', () => {
  const c = { orden: 7, repartidorId: 2, estado: 'PENDIENTE', idCambio: 'x', pedidoId: 1, a: 'ENTREGADO', claveEntrega: '0042', horaTelefono: 'h' }
  assert.deepEqual(JSON.parse(JSON.stringify(aCambioApi(c))), { idCambio: 'x', pedidoId: 1, a: 'ENTREGADO', claveEntrega: '0042', horaTelefono: 'h' })
})

test('emparejarResultados: sin resultado reconocible, el cambio no se resuelve', () => {
  const lote = ['a', 'b', 'c'].map((idCambio) => ({ idCambio }))
  const pares = emparejarResultados(lote, [{ idCambio: 'c', resultado: 'RECHAZADO' }, { idCambio: 'a', resultado: 'APLICADO' }, { idCambio: 'b', resultado: 'OTRO' }, null])
  assert.deepEqual(pares.map((p) => p.cambio.idCambio), ['a', 'c'])
})

test('construirVista: estado efectivo, marca por enviar y ninguna clave', () => {
  const vista = construirVista({ pedidos: [recogido], cola: [enCola('ENTREGADO', { claveEntrega: '0042' })], rechazos: [], ultimaSincronizacion: 'f' })
  assert.equal(vista.pedidos[0].estado, 'ENTREGADO')
  assert.equal(vista.pedidos[0].porEnviar, true)
  assert.equal(JSON.stringify(vista).includes('0042'), false)
})

test('esperaReintentoMs: crece y se detiene en 60 s', () => {
  assert.deepEqual([1, 2, 3, 6, 50].map(esperaReintentoMs), [2000, 4000, 8000, 60000, 60000])
})

test('accionesPermitidas: con la clave bloqueada avisa a la plataforma y no ofrece entregar', () => {
  assert.deepEqual(accionesPermitidas(pedido), { recoger: true, entregar: false, soltar: true, cancelar: true, avisarPlataforma: false })
  assert.deepEqual(accionesPermitidas(recogido), { recoger: false, entregar: true, soltar: false, cancelar: true, avisarPlataforma: false })
  assert.deepEqual(accionesPermitidas({ ...recogido, claveBloqueada: true }), {
    recoger: false, entregar: false, soltar: false, cancelar: true, avisarPlataforma: true,
  })
  assert.deepEqual(accionesPermitidas({ ...recogido, estado: 'ENTREGADO' }), {
    recoger: false, entregar: false, soltar: false, cancelar: false, avisarPlataforma: false,
  })
})

test('pagoAlRestaurante: cero con pago anticipado o con tarjeta; un pedido guardado sin el campo se paga completo', () => {
  const conComida = { ...pedido, montoComidaCentavos: 30000 }
  assert.equal(pagoAlRestaurante(conComida), 30000)
  assert.equal(pagoAlRestaurante({ ...conComida, pagadoAnticipado: false }), 30000)
  assert.equal(pagoAlRestaurante({ ...conComida, pagadoAnticipado: true }), 0)
  assert.equal(pagoAlRestaurante({ ...conComida, metodoPago: 'EFECTIVO', pagadoAnticipado: false }), 30000)
  assert.equal(pagoAlRestaurante({ ...conComida, metodoPago: 'TARJETA', pagadoAnticipado: false }), 0)
  assert.equal(notaPago(conComida), null)
  assert.match(notaPago({ ...conComida, pagadoAnticipado: true }), /cobra solo el envío/)
  assert.match(notaPago({ ...conComida, metodoPago: 'TARJETA' }), /no pagues al negocio ni cobres/)
})

test('notaCancelar: advierte con tarjeta ya recogido, y antes de recoger sugiere soltarlo', () => {
  assert.match(notaCancelar({ metodoPago: 'TARJETA', estado: 'RECOGIDO' }), /Pedimo revisará/)
  assert.match(notaCancelar({ metodoPago: 'TARJETA', estado: 'ASIGNADO' }), /No puedo llevarlo/)
  assert.equal(notaCancelar({ metodoPago: 'EFECTIVO', estado: 'RECOGIDO' }), null)
})
