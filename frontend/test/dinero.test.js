// Funciones puras del saldo del cliente, los reembolsos y los impuestos.

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  camposImpuestos, camposRepartidor, camposRestaurante, prepararImpuestos, prepararReembolso, prepararRepartidor, prepararRestaurante, soloCambios,
  textoConfirmarReembolso, textoRetencion,
} from '../src/admin/datos.js'
import { saldoAplicable } from '../src/cliente/saldo.js'
import { notaCobroMenor } from '../src/repartidor/reglas.js'
import { textoReembolso } from '../src/soporte.js'

/** Lo que mandaría un formulario sin tocarlo. */
const sinTocar = (campos) => Object.fromEntries(campos.map((c) => [c.nombre, c.inicial ?? '']))

test('saldoAplicable: la misma cuenta que el servidor', () => {
  const usar = (saldoCentavos, metodoPago, totalCentavos = 33500) => saldoAplicable({ saldoCentavos, minimoTarjetaCentavos: 1000 }, { totalCentavos, metodoPago })
  assert.deepEqual([usar(5000, 'EFECTIVO'), usar(50000, 'EFECTIVO')], [5000, 33500])
  assert.deepEqual([usar(5000, 'TARJETA'), usar(50000, 'TARJETA'), usar(5000, 'TARJETA', 800)], [5000, 32500, 0])
  assert.equal(saldoAplicable({}, { totalCentavos: 33500, metodoPago: 'EFECTIVO' }), 0, 'con un servidor anterior no hay saldo')
})

test('notaCobroMenor: cupón y saldo, solo en efectivo', () => {
  assert.equal(notaCobroMenor({ metodoPago: 'EFECTIVO' }), null)
  assert.equal(notaCobroMenor({ saldoUsadoCentavos: 5000, metodoPago: 'TARJETA' }), null)
  assert.match(notaCobroMenor({ saldoUsadoCentavos: 5000, metodoPago: 'EFECTIVO' }), /usó su saldo y te paga \$50\.00 menos/)
  assert.match(notaCobroMenor({ saldoUsadoCentavos: 5000, descuentoCuponCentavos: 2000, metodoPago: 'EFECTIVO' }), /usó un cupón y su saldo y te paga \$70\.00 menos/)
})

test('prepararReembolso: vacío no devuelve nada, y respeta el máximo de quien paga', () => {
  const maximos = { NEGOCIO: 33000, REPARTIDOR: 0, PEDIMO: 33500 }
  assert.equal(prepararReembolso({ monto: ' ' }, maximos), null)
  assert.deepEqual(prepararReembolso({ monto: '335', responsable: 'PEDIMO' }, maximos), { montoCentavos: 33500, responsable: 'PEDIMO' })
  assert.throws(() => prepararReembolso({ monto: '335', responsable: 'NEGOCIO' }, maximos), /\$330\.00/)
  assert.throws(() => prepararReembolso({ monto: '50' }, maximos), /quién paga/)
  assert.throws(() => prepararReembolso({ monto: '0', responsable: 'PEDIMO' }, maximos), /vacío/)
  assert.throws(() => prepararReembolso({ monto: '1.555', responsable: 'PEDIMO' }, maximos))
  assert.match(textoConfirmarReembolso({ montoCentavos: 5000, responsable: 'NEGOCIO' }), /\$50\.00 al cliente\. Se le cobran al negocio/)
})

test('textoReembolso: a dónde fue el dinero', () => {
  const r = { montoCentavos: 5000, aTarjetaCentavos: 3000, aSaldoCentavos: 2000, hecho: false }
  assert.equal(textoReembolso(r), 'Te devolvimos $50.00: $30.00 a tu tarjeta (en proceso) y $20.00 a tu saldo, que usas en tu siguiente pedido.')
  assert.equal(textoReembolso({ ...r, aTarjetaCentavos: 0, aSaldoCentavos: 5000, hecho: true }, true), 'Se le devolvieron $50.00: $50.00 a su saldo, que usa en su siguiente pedido.')
})

test('impuestos: sin tocar el formulario no hay cambios', () => {
  const p = { cobrarIvaComision: false, ivaPorcentaje: '16.00', retencionIsrConRfc: '0.00', retencionIvaConRfc: '0.00', retencionIsrSinRfc: '0.00', retencionIvaSinRfc: '0.00' }
  const valores = sinTocar(camposImpuestos(p))
  assert.throws(() => soloCambios(p, prepararImpuestos(valores)), /No cambiaste/)
  assert.deepEqual(soloCambios(p, prepararImpuestos({ ...valores, cobrarIvaComision: 'SI', retencionIsrConRfc: '2,5' })), { cobrarIvaComision: true, retencionIsrConRfc: '2.50' })
  assert.throws(() => prepararImpuestos({ ...valores, ivaPorcentaje: '' }), /IVA/)
  assert.equal(textoRetencion(p, 'ConRfc'), 'Nada')
  assert.equal(textoRetencion({ ...p, retencionIsrConRfc: '2.50' }, 'ConRfc'), 'ISR 2.50% e IVA 0.00%')
})

test('los precios con IVA solo se preguntan al editar un negocio', () => {
  const r = { nombre: 'Fonda', giro: 'comida', direccion: 'Centro', contacto: '1', comisionPorcentaje: '10.00', preciosConIva: true }
  assert.equal(prepararRestaurante({ ...sinTocar(camposRestaurante(r)), preciosConIva: 'NO' }).preciosConIva, false)
  assert.equal('preciosConIva' in prepararRestaurante(sinTocar(camposRestaurante(undefined, { ...r }))), false)
})

test('límite de deuda del repartidor: vacío vuelve al general y 0 lo quita', () => {
  const r = { nombre: 'Beto', telefono: '1', ineTerminacion: '0000', capitalMaximoCentavos: 50000, topeDeudaCentavos: null, tipoVehiculo: 'BICICLETA' }
  const con = (deuda) => prepararRepartidor({ ...sinTocar(camposRepartidor(r)), ...(deuda === undefined ? {} : { deuda }) }).topeDeudaCentavos
  assert.deepEqual([con(undefined), con('0'), con('500')], [null, 0, 50000])
  assert.equal('topeDeudaCentavos' in prepararRepartidor(sinTocar(camposRepartidor(undefined, r))), false)
})
