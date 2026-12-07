import assert from 'node:assert/strict'
import test from 'node:test'
import { crearApiRestaurante } from '../../src/restaurante/api.js'
import { nuevoIdRegistro, prepararRegistro } from '../../src/restaurante/registro.js'
import { formatoDia, lunesDe } from '../../src/restaurante/textos.js'
import { guardarSesion, leerSesion } from '../../src/sesion.js'

const json = (cuerpo, status = 200) => async () => new Response(JSON.stringify(cuerpo), { status })

function almacenamiento() {
  const m = new Map()
  const a = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v), removeItem: (k) => m.delete(k) }
  guardarSesion('restaurante', { id: 3, token: 'secreto' }, a)
  return a
}

test('api: manda la sesión en Authorization y cotiza sin datos del cliente', async () => {
  let llamada
  const api = crearApiRestaurante(3, {
    almacenamiento: almacenamiento(),
    fetch: async (url, opciones) => {
      llamada = { url, ...opciones }
      return new Response(JSON.stringify({ ok: true }))
    },
  })
  await api.cotizar({ dia: '2026-12-04', distanciaKm: '2', productos: [], clienteNombre: 'Ana' })
  assert.equal(llamada.url, '/api/restaurante/pedidos/cotizar')
  assert.deepEqual(llamada.headers, { Authorization: 'Bearer secreto', 'Content-Type': 'application/json' })
  assert.deepEqual(JSON.parse(llamada.body), { dia: '2026-12-04', distanciaKm: '2', productos: [] })

  await api.editarProducto(7, { activo: false })
  assert.equal(llamada.method, 'PATCH')
  assert.equal(llamada.url, '/api/restaurante/productos/7')
  assert.deepEqual(JSON.parse(llamada.body), { activo: false })
})

test('api: solo es PETICION lo que rechazó la API; lo demás deja en duda si se guardó', async () => {
  const casos = [
    [async () => { throw new TypeError('Failed to fetch') }, 'RED'],
    [json({ ok: false, error: 'Error interno' }, 500), 'SERVIDOR'],
    [async () => new Response('<html>portal</html>'), 'SERVIDOR'],
    [async () => new Response('<html>proxy</html>', { status: 408 }), 'SERVIDOR'],
    [json({ ok: false, error: 'Falta el nombre' }, 400), 'PETICION'],
    [async () => new Response('<html>proxy</html>', { status: 401 }), 'SERVIDOR'],
    [json({ ok: false, error: 'Tu sesión venció' }, 401), 'ACCESO'],
  ]
  for (const [fetch, tipo] of casos) {
    const a = almacenamiento()
    await assert.rejects(crearApiRestaurante(3, { fetch, almacenamiento: a }).registrarPedido({}), { name: 'ErrorApi', tipo })
    assert.equal(leerSesion('restaurante', a).token, tipo === 'ACCESO' ? null : 'secreto')
  }
})

const CAMPOS = { dia: '2026-12-04', distanciaKm: ' 2,5 ', clienteNombre: ' Ana ', clienteTelefono: '747 555 0101', clienteDireccion: 'Calle 2' }

test('prepararRegistro: limpia los datos, omite cantidades en cero y no manda montos ni pago anticipado', () => {
  assert.deepEqual(prepararRegistro(CAMPOS, { 4: 2, 5: 0 }, 'id-1'), {
    idRegistro: 'id-1', dia: '2026-12-04', distanciaKm: '2.5', productos: [{ productoId: 4, cantidad: 2 }],
    clienteNombre: 'Ana', clienteTelefono: '747 555 0101', clienteDireccion: 'Calle 2',
  })
  assert.match(nuevoIdRegistro(), /^[0-9a-f]{32}$/)
  assert.notEqual(nuevoIdRegistro(), nuevoIdRegistro())
})

test('prepararRegistro: dice qué falta', () => {
  const casos = [
    [{}, {}, /al menos un producto/],
    [{ dia: '' }, { 4: 1 }, /día/],
    [{ distanciaKm: '' }, { 4: 1 }, /distancia/],
    [{ distanciaKm: '2.555' }, { 4: 1 }, /distancia/],
    [{ clienteNombre: ' ' }, { 4: 1 }, /nombre/],
    [{ clienteTelefono: '' }, { 4: 1 }, /teléfono/],
    [{ clienteTelefono: '555-0101' }, { 4: 1 }, /10 dígitos/],
    [{ clienteDireccion: '' }, { 4: 1 }, /dirección/],
  ]
  for (const [cambio, cantidades, error] of casos) assert.throws(() => prepararRegistro({ ...CAMPOS, ...cambio }, cantidades, 'x'), error)
})

test('fechas: el lunes de la semana y el día no se recorren', () => {
  assert.equal(lunesDe('2026-11-30'), '2026-11-30')
  assert.equal(lunesDe('2026-12-06'), '2026-11-30') // domingo
  assert.equal(lunesDe('2027-01-01'), '2026-12-28')
  assert.match(formatoDia('2026-12-08'), /martes.*8.*diciembre/)
})
