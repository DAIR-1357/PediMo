// Integración: pantallas del administrador en Edge contra el backend real en pedimo_test.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { setTimeout as pausa } from 'node:timers/promises'
import { sumarDias } from '../../src/admin/datos.js'
import { diaLocal } from '../../src/cierre.js'
import { lunesDe } from '../../src/restaurante/textos.js'
import { conServidores, correoDe, CONTRASENA_ADMIN, crearAdministrador, darSolicitante, entrarEn, CORREO_ADMIN, TEXTO_INTENTOS, URL_API, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { sembrar } = require('../../../backend/prisma/seed.js')
const { deNegocio, enBicicleta } = require('../../../backend/test/ayudantes/solicitudes.js')
const INE = 'ABCDEF12345678XY99'

test('pantallas del administrador en el navegador', (t) =>
  conServidores(t, async (prisma, { verificarBase, crearPedidoEjemplo, crearPedido, CLAVE_PRUEBA }, { leerCodigo }) => {
    /** Tarifas del documento, sin el historial que crea esta prueba. Solo en pedimo_test. */
    const restaurarTarifas = async () => {
      await verificarBase(prisma)
      await prisma.tarifa.deleteMany()
      await sembrar(prisma)
    }
    await restaurarTarifas()
    await crearAdministrador(prisma)

    const dia = diaLocal(new Date())
    const { restaurante, repartidor } = await crearPedidoEjemplo(prisma)
    const bloqueado = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'RECOGIDO', dia })
    await prisma.pedido.update({ where: { id: bloqueado.id }, data: { claveBloqueada: true, intentosClave: 3 } })
    await crearPedido(prisma, { restauranteId: restaurante.id, dia })
    // Entregado la semana pasada, la última que ya se puede cortar.
    const semanaPasada = sumarDias(lunesDe(dia), -7)
    const entregado = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'ENTREGADO', dia: semanaPasada })

    const nav = await abrirNavegador()
    const captura = (nombre) => process.env.PEDIMO_CAPTURAS && nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `admin-${nombre}.png`))
    const abrir = (hash) => nav.comando('Page.navigate', { url: `${URL_VITE}/${hash}` })
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    /** Espera una condición de la página, no un tiempo fijo. */
    const esperar = async (condicion, mensaje) => {
      const limite = Date.now() + 10_000
      while (!(await nav.evaluar(condicion).catch(() => false))) {
        assert.ok(Date.now() < limite, mensaje)
        await pausa(20)
      }
    }
    /** La app ya se dibujó y ninguna consulta está en curso. */
    const listo = () => esperar('() => document.querySelector(".app") !== null && document.querySelector("[aria-busy=true]") === null', 'La consulta no terminó')
    const clic = async (texto) => {
      await listo()
      await nav.clic(texto)
    }
    /** Page.reload puede volver antes de que cambie la página: sin esto, un clic caería en la vieja. */
    const recargar = async () => {
      await nav.evaluar('() => { window.paginaVieja = true }')
      await nav.comando('Page.reload')
      await esperar('() => window.paginaVieja !== true', 'La página no se recargó')
      await listo()
    }
    const campo = (nombre, valor) => nav.escribir(`[name="${nombre}"]`, valor)
    const guardado = () => nav.evaluar('() => ({ sesion: Object.values(sessionStorage), local: Object.values(localStorage), url: location.href })')
    const ancho = (width, height) => nav.comando('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 600 })
    const revisarAncho = async () =>
      assert.ok(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), 'La página se sale a lo ancho')
    const leerToken = async () => (await guardado()).sesion.find((v) => /^[\w-]{43}$/.test(v))
    /** Ni la clave de entrega, ni la INE completa, ni la contraseña, ni el token están en la página. */
    const revisarOcultos = async () => {
      const html = await nav.evaluar('() => document.documentElement.outerHTML + [...document.querySelectorAll("input")].map((i) => i.value)')
      for (const dato of [CLAVE_PRUEBA, 'PRUEBA000000', INE, 'ineHash', CONTRASENA_ADMIN, await leerToken()]) assert.ok(!html.includes(dato), 'Un dato oculto está en la página')
      assert.doesNotMatch(html, /claveEntrega|auditor/i)
    }
    const entrar = async () => {
      await entrarEn(nav, CORREO_ADMIN, CONTRASENA_ADMIN)
      await nav.esperarTexto(/Salir/)
    }
    let seguir = true
    /** Cada paso depende del anterior: si uno falla, los siguientes no se dan por verificados. */
    const paso = (nombre, fn) =>
      t.test(nombre, { skip: !seguir && 'falló un paso anterior' }, async () => {
        seguir = false
        try {
          await fn()
        } catch (error) {
          const pantalla = await nav.evaluar('() => `${location.hash}\\n${document.body.innerText}`').catch(() => '(sin respuesta)')
          throw new Error(`Falló el paso "${nombre}": ${error.message}\nPantalla: ${pantalla}`, { cause: error })
        }
        seguir = true
      })

    try {
      await paso('1. acceso: sin sesión no se ve nada y una contraseña incorrecta no guarda nada', async () => {
        await abrir('#/admin/tarifas')
        assert.ok((await nav.esperarTexto(/Quiero unirme/)).includes(TEXTO_INTENTOS))
        assert.equal(await nav.evaluar('() => document.querySelector("nav")'), null)
        await clic('Entrar')
        await nav.esperarTexto(/Escribe tu correo/)
        await entrarEn(nav, CORREO_ADMIN, 'otra contraseña cualquiera')
        assert.ok((await nav.esperarTexto(/Los datos de acceso no son correctos/)).includes(TEXTO_INTENTOS))
        assert.deepEqual((await guardado()).sesion, [])
        await captura('acceso')
      })

      await paso('2. acceso: el token queda solo en sessionStorage y resiste una recarga', async () => {
        await entrar()
        await nav.esperarTexto(/Tarifas vigentes/) // la ruta que se había pedido
        const { sesion, local, url } = await guardado()
        const token = await leerToken()
        assert.ok(token)
        assert.deepEqual(sesion, [token])
        assert.ok(!JSON.stringify([local, url]).includes(token))
        await recargar()
        await nav.esperarTexto(/Tarifas vigentes/)
        await revisarOcultos()
      })

      await paso('3. Salir cierra la sesión en el servidor, y una vencida vuelve a pedir la contraseña', async () => {
        await clic('Salir')
        await nav.esperarTexto(/Quiero unirme/)
        assert.deepEqual((await guardado()).sesion, [])
        const limite = Date.now() + 5000
        while ((await prisma.sesion.count()) !== 0) assert.ok(Date.now() < limite, 'La sesión sigue en el servidor')
        await entrar()
        await nav.esperarTexto(/Tarifas vigentes/)
        await prisma.sesion.updateMany({ data: { expiraEn: new Date(0) } })
        await recargar()
        await nav.esperarTexto(/Tu sesión venció/)
        assert.deepEqual((await guardado()).sesion, [])
        await entrar()
      })

      await paso('4. pedidos del día y Desbloquear clave, con confirmación', async () => {
        await clic('Pedidos')
        await nav.esperarTexto(/2 pedidos[\s\S]*Clave bloqueada tras 3 intentos[\s\S]*Desbloquear clave/)
        await nav.esperarTexto(/Fonda Prueba[\s\S]*Repartidor: Repartidor Prueba[\s\S]*\$330\.00/)
        await revisarOcultos()
        await revisarAncho()
        await captura('pedidos')
        const estaBloqueado = async () => (await prisma.pedido.findUnique({ where: { id: bloqueado.id } })).claveBloqueada

        await clic('Desbloquear clave')
        await nav.esperarTexto(/La clave del cliente no cambia/)
        await clic('Volver')
        assert.equal(await estaBloqueado(), true) // sin confirmar no pasa nada
        await clic('Desbloquear clave')
        await clic('Confirmar desbloqueo')
        await nav.esperarTexto(/Clave bloqueada/, false)
        assert.equal(await estaBloqueado(), false)
        await nav.fijarValor('#dia-admin', '2026-01-01')
        await nav.esperarTexto(/No hay pedidos de este día/)
      })

      await paso('5. restaurantes: alta, error del servidor sin borrar lo escrito y edición', async () => {
        await clic('Negocios')
        await clic('Nuevo negocio')
        await campo('nombre', 'Fonda Prueba')
        await campo('direccion', 'Centro 1')
        await clic('Dar de alta')
        await nav.esperarTexto(/Escribe el contacto/)
        await campo('contacto', '555-1')
        await clic('Dar de alta')
        await nav.esperarTexto(/Ya existe ese negocio/)
        assert.equal(await nav.evaluar(`() => document.querySelector('[name="contacto"]').value`), '555-1')
        await campo('nombre', 'Taquería Lupita')
        await campo('comisionPorcentaje', '8,5')
        await captura('restaurante-alta')
        await clic('Dar de alta')
        await nav.esperarTexto(/Taquería Lupita[\s\S]*Comisión: 8\.50%[\s\S]*Sin productos todavía/)

        await clic('Editar datos')
        await clic('Guardar datos')
        await nav.esperarTexto(/No cambiaste ningún dato/)
        await campo('contacto', '555-2')
        await clic('Guardar datos')
        await nav.esperarTexto(/Contacto: 555-2/)
      })

      await paso('6. menú: lo ve, y solo puede quitar un producto de la app', async () => {
        const { id } = await prisma.restaurante.findFirst({ where: { nombre: 'Taquería Lupita' } })
        await prisma.productoMenu.createMany({
          data: [{ restauranteId: id, nombre: 'Guisado', precio: '130.00' }, { restauranteId: id, nombre: 'Agua', precio: '10.00', activo: false }],
        })
        await nav.evaluar('() => { window.dispatchEvent(new Event("online")) }') // pide los datos de nuevo
        await nav.esperarTexto(/El negocio maneja su menú[\s\S]*Guisado\s+\$130\.00[\s\S]*Agua\s+Desactivado/)
        assert.deepEqual(await nav.evaluar(`() => [...document.querySelectorAll('[aria-label="Menú"] button')].map((b) => b.textContent)`), ['Quitar Guisado de la app', 'Quitar Agua de la app'])
        await revisarAncho()
        await captura('restaurante')
      })

      await paso('7. suspender un restaurante pide motivo, avisa de los pedidos en curso y se puede reactivar', async () => {
        await ir(`#/admin/restaurantes/${restaurante.id}`)
        await nav.esperarTexto(/Fonda Prueba/)
        await clic('Suspender')
        await clic('Confirmar suspensión')
        await nav.esperarTexto(/Falta el motivo/)
        await nav.escribir('textarea', 'No pagó el corte')
        await clic('Confirmar suspensión')
        await nav.esperarTexto(/Tiene 3 pedidos en curso[\s\S]*Estado\s+Suspendido/)
        await clic('Reactivar')
        await clic('Confirmar reactivación')
        await nav.esperarTexto(/Estado\s+Activo/)
        await nav.esperarTexto(/en curso/, false)
      })

      await paso('8. repartidores: alta y edición, con solo los últimos 4 caracteres de la INE', async () => {
        await clic('Repartidores')
        await clic('Nuevo repartidor')
        await campo('nombre', 'Ana')
        await campo('telefono', '555-3')
        await clic('Dar de alta')
        await nav.esperarTexto(/Escribe la INE/)
        await campo('ine', INE)
        await campo('capital', '800')
        await clic('Dar de alta')
        await nav.esperarTexto(/INE: termina en XY99\s+Capital máximo: \$800\.00/)
        await revisarOcultos()
        const { ineHash } = await prisma.repartidor.findFirst({ where: { nombre: 'Ana' } })
        await clic('Editar datos')
        assert.equal(await nav.evaluar(`() => document.querySelector('[name="ine"]').value`), '')
        await captura('repartidor-editar')
        await campo('telefono', '555-4')
        await clic('Guardar datos')
        await nav.esperarTexto(/Teléfono: 555-4/)
        assert.equal((await prisma.repartidor.findFirst({ where: { nombre: 'Ana' } })).ineHash, ineHash) // vacía: no cambia
        await clic('Volver a repartidores')
        await nav.esperarTexto(/Ana[\s\S]*Repartidor Prueba/)
        await revisarOcultos()
      })

      const CLAVE_NUEVA = 'mi clave del puesto'
      /** Lee el enlace del mensaje de WhatsApp, sin abrir WhatsApp. Devuelve { token, telefono }. */
      const leerEnlace = async () => {
        await nav.esperarTexto(/Enviar por WhatsApp/)
        const url = new URL(await nav.evaluar('() => document.querySelector("a[href^=\\"https://wa.me/\\"]").href'))
        const token = url.searchParams.get('text').match(new RegExp(`${URL_VITE}/#/activar/([\\w-]{43})\\s`))[1]
        return { token, telefono: url.pathname.replace('/52', '') }
      }
      const entrarPorApi = async (correo, secreto) => {
        const r = await fetch(`${URL_API}/api/sesion`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ correo, secreto }),
        })
        return [r.status, await r.json()]
      }
      const revisarSin = async (dato) => {
        const { sesion, local, url } = await guardado()
        const html = await nav.evaluar('() => document.documentElement.outerHTML')
        assert.ok(![html, ...sesion, ...local, url].join('\n').includes(dato), 'Un dato secreto sigue en la página')
      }
      /** Abre el enlace como la persona que lo recibió , verifica su correo y crea su contraseña. Queda dentro; el administrador sigue con su sesión en este equipo. */
      const crearContrasena = async (token, correo) => {
        await ir(`#/activar/${token}`)
        await nav.esperarTexto(/Elige cómo vas a entrar/)
        await nav.escribir('#correo-registro', correo)
        await clic('Enviar código')
        await nav.esperarTexto(/Escribe el código de 6 dígitos/)
        await nav.escribir('#codigo', leerCodigo(correo))
        await clic('Verificar')
        await nav.esperarTexto(/Correo verificado/)
        await nav.escribir('#contrasena', CLAVE_NUEVA)
        await nav.escribir('#repetida', 'otra distinta')
        await clic('Guardar y continuar')
        await nav.esperarTexto(/no coinciden/)
        await revisarAncho()
        await captura('activar')
        await nav.escribir('#repetida', CLAVE_NUEVA)
        await clic('Guardar y continuar')
        await nav.esperarTexto(/Crea tu contraseña/, false)
        await revisarSin(token)
        await nav.evaluar('() => { for (const r of ["repartidor", "restaurante"]) localStorage.removeItem(`pedimo.${r}Sesion`) }')
        await nav.evaluar('() => { location.hash = "#/admin/pedidos" }')
        await recargar()
      }

      await paso('8b. enlace de acceso: se confirma, se envía por WhatsApp y con él se crea la contraseña', async () => {
        for (const [recurso, rol, id] of [['repartidores', 'REPARTIDOR', repartidor.id], ['restaurantes', 'RESTAURANTE', restaurante.id]]) {
          await ir(`#/admin/${recurso}/${id}`)
          await nav.esperarTexto(/Todavía no puede entrar/)
          await clic('Enviar enlace de acceso')
          await nav.esperarTexto(/anteriores dejan de servir/)
          const telefono = rol === 'REPARTIDOR' ? '7471112233' : '7474445566'
          await campo('telefonoAcceso', telefono)
          assert.equal(await prisma.credencial.count({ where: { rol } }), 0) // sin confirmar no pasa nada
          await clic('Generar enlace')
          const enlace = await leerEnlace()
          assert.equal(enlace.telefono, telefono)
          await revisarAncho()
          await captura(`enlace-${recurso}`)
          await clic('Ya lo envié')
          await nav.esperarTexto(/Todavía no elige cómo entrar/)
          await revisarSin(enlace.token)

          await crearContrasena(enlace.token, correoDe(telefono))
          const [status, entro] = await entrarPorApi(correoDe(telefono), CLAVE_NUEVA)
          assert.deepEqual([status, entro.rol, entro.id], [200, rol, id])
          await ir(`#/admin/${recurso}/${id}`)
          await nav.esperarTexto(new RegExp(`Entra con el correo ${correoDe(telefono)}`))
        }
      })

      // El registro y el formulario se recorren en solicitud.integracion.test.js.
      await paso('8c. solicitud: se aprueba con INE y la persona entra; otra se rechaza', async () => {
        const solicitar = async (datos) => {
          const token = await darSolicitante(prisma, datos.telefono, CLAVE_NUEVA)
          const r = await fetch(`${URL_API}/api/solicitudes`, {
            method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: JSON.stringify(datos),
          })
          assert.equal(r.status, 202)
        }
        await solicitar(enBicicleta({ nombre: 'Rosa', telefono: '7478880001' }))
        await solicitar(deNegocio({ nombre: 'Tacos Luz', direccion: 'Centro 9', contacto: 'Luz', telefono: '7478880002' }))
        await ir('#/admin/solicitudes')
        await nav.esperarTexto(/Rosa[\s\S]*7478880001[\s\S]*Tacos Luz[\s\S]*Centro 9/)
        await revisarAncho()
        await captura('solicitudes')
        await clic('Aprobar')
        await clic('Confirmar aprobación')
        await nav.esperarTexto(/Escribe la INE/)
        await campo('ine', 'ROSADF12345678XY01')
        await clic('Confirmar aprobación')
        await nav.esperarTexto(/Solicitud aprobada[\s\S]*7478880001/)
        await revisarAncho()
        await captura('solicitud-aprobada')
        await clic('Volver a solicitudes')
        await nav.esperarTexto(/Tacos Luz/)
        await nav.esperarTexto(/Rosa/, false)
        await clic('Rechazar')
        await nav.escribir('textarea', 'Fuera de zona')
        await clic('Confirmar rechazo')
        await nav.esperarTexto(/Solicitud rechazada[\s\S]*Tacos Luz[\s\S]*7478880002/)
        const aviso = new URL(await nav.evaluar('() => document.querySelector("a[href^=\\"https://wa.me/\\"]").href'))
        assert.equal(aviso.pathname, '/527478880002')
        assert.match(aviso.searchParams.get('text'), /Motivo: Fuera de zona\n/)
        assert.ok(aviso.searchParams.get('text').endsWith(`${URL_VITE}/#/solicitud`))
        await revisarAncho()
        await captura('solicitud-rechazada')
        await clic('Volver a solicitudes')
        await nav.esperarTexto(/No hay solicitudes por revisar/)

        const mostrar = (estado) => nav.evaluar(`(v) => {
          const s = document.querySelector('#filtro-solicitudes')
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, v)
          s.dispatchEvent(new Event('change', { bubbles: true }))
        }`, estado)
        await mostrar('RECHAZADA')
        await nav.esperarTexto(/Tacos Luz[\s\S]*7478880002[\s\S]*Motivo: Fuera de zona[\s\S]*Sin avisar/)
        assert.equal(await nav.evaluar('() => document.querySelector("a[href^=\\"https://wa.me/\\"]").href'), aviso.href)
        await revisarAncho()
        await captura('solicitudes-rechazadas')
        await clic('Ya lo envié')
        await nav.esperarTexto(/Avisado por WhatsApp el/)
        await clic('Marcar como sin avisar')
        await nav.esperarTexto(/Sin avisar/)
        // Corrige y la envía otra vez; se vuelve a rechazar, ahora marcando el aviso al momento.
        await solicitar(deNegocio({ nombre: 'Tacos Luz', direccion: 'Centro 9', contacto: 'Luz', telefono: '7478880002' }))
        await mostrar('PENDIENTE')
        await nav.esperarTexto(/Centro 9/)
        await mostrar('RECHAZADA')
        await nav.esperarTexto(/Ya envió otra solicitud/)
        await mostrar('PENDIENTE')
        await nav.esperarTexto(/Centro 9/)
        await clic('Rechazar')
        await nav.escribir('textarea', 'Falta la foto del local')
        await clic('Confirmar rechazo')
        await nav.esperarTexto(/Solicitud rechazada/)
        await clic('Ya lo envié')
        await nav.esperarTexto(/No hay solicitudes por revisar/)
        await mostrar('RECHAZADA')
        await nav.esperarTexto(/Motivo: Falta la foto del local[\s\S]*Rechazada 2 veces[\s\S]*Avisado por WhatsApp el/)
        await nav.esperarTexto(/Fuera de zona/, false)

        const [status, entro] = await entrarPorApi(correoDe('7478880001'), CLAVE_NUEVA)
        assert.deepEqual([status, entro.rol], [200, 'REPARTIDOR'])
        await prisma.solicitud.create({ data: { tipo: 'REPARTIDOR', nombre: 'Anterior', telefono: '7478880003' } })
        await mostrar('PENDIENTE')
        await nav.esperarTexto(/Anterior[\s\S]*Se envió sin verificar el teléfono/)
        assert.ok(!(await nav.evaluar('() => [...document.querySelectorAll("main button")].map((b) => b.innerText)')).includes('Aprobar'))
        await revisarAncho()
        // Para no cambiar los conteos de los pasos que siguen.
        await prisma.solicitud.deleteMany()
        await prisma.credencial.deleteMany({ where: { telefonoAcceso: { in: ['7478880001', '7478880002'] } } })
        await prisma.repartidor.delete({ where: { id: entro.id } })
        await ir('#/admin/repartidores')
        await nav.esperarTexto(/Repartidor Prueba/)
      })

      await paso('9. un repartidor con pedidos activos no se suspende y se ve el mensaje del servidor', async () => {
        const suspender = async () => {
          await clic('Suspender')
          await nav.escribir('textarea', 'Faltante')
          await clic('Confirmar suspensión')
        }
        await clic('Repartidor Prueba')
        await nav.esperarTexto(/Teléfono: 555-0002/)
        await suspender()
        await nav.esperarTexto(/Tiene 1 pedido\(s\) sin terminar; espera a que los entregue o cancele/)
        await captura('repartidor-activo')
        assert.equal((await prisma.repartidor.findUnique({ where: { id: repartidor.id } })).estado, 'ACTIVO')

        await clic('Repartidores')
        await clic('Ana')
        await nav.esperarTexto(/Teléfono: 555-4/)
        await suspender()
        await nav.esperarTexto(/Estado\s+Suspendido/)
        await ir('#/admin/repartidores/999')
        await nav.esperarTexto(/Repartidor no encontrado/)
      })

      await paso('10. tarifas: mínima visible, $16 rechazada sin borrar lo escrito y lista completa guardada', async () => {
        await clic('Tarifas')
        await nav.esperarTexto(/Tarifa mínima: \$17\.00[\s\S]*Hasta 1\.00 km\s+\$20\.00[\s\S]*Más de 4\.50 km no se atiende/)
        await captura('tarifas')
        await clic('Editar tarifas')
        await nav.esperarTexto(/Tarifa mínima: \$17\.00[\s\S]*Guardar tarifas/) // también al editar
        await nav.escribir('#pesos-0', '16')
        await clic('Guardar tarifas')
        await nav.esperarTexto(/Hasta 1\.00 km: la tarifa mínima es \$17/)
        assert.equal(await nav.evaluar('() => document.querySelector("#pesos-0").value'), '16')
        assert.equal(await prisma.tarifa.count(), 8) // no se guardó nada

        await nav.escribir('#pesos-0', '17')
        await nav.evaluar(`() => document.querySelector('[aria-label="Quitar tramo 8"]').click()`)
        await clic('Agregar tramo')
        await nav.esperarTexto(/Quitar/)
        await nav.escribir('#km-8', '5')
        await nav.escribir('#pesos-8', '60')
        await revisarAncho()
        await captura('tarifas-editar')
        await clic('Guardar tarifas')
        await nav.esperarTexto(/Tarifas guardadas[\s\S]*Hasta 1\.00 km\s+\$17\.00[\s\S]*Hasta 5\.00 km\s+\$60\.00[\s\S]*Más de 5\.00 km/)
        const vigentes = await prisma.tarifa.findMany({ where: { vigenteHasta: null }, orderBy: { hastaKm: 'asc' } })
        assert.deepEqual(vigentes.map((x) => x.tarifaCliente.toFixed(2)), ['17.00', '25.00', '30.00', '35.00', '40.00', '45.00', '50.00', '60.00'])
      })

      await paso('11. cuenta: montos del ejemplo, capital usado y 409 del servidor al superar lo pendiente', async () => {
        await ir(`#/admin/repartidores/${repartidor.id}`)
        await nav.esperarTexto(/Ganancia del repartidor\s+\$27\.00\s+Capital usado\s+\$300\.00\s+Comisión de envío y cuota de servicio\s+\$3\.00/)
        await nav.esperarTexto(/Entregado a Pedimo\s+\$0\.00\s+Pendiente de entregar\s+\$3\.00/)
        await clic('Registrar entrega')
        await nav.escribir('#monto-entrega', '5')
        await clic('Guardar entrega')
        await nav.esperarTexto(/La entrega supera lo pendiente \(\$3\.00\)/)
        assert.equal(await prisma.entregaEfectivo.count(), 0)
        await revisarOcultos()
        await revisarAncho()
      })

      await paso('12. entrega: si se pierde la respuesta solo se puede repetir igual, y no se duplica', async () => {
        // El servidor guarda la entrega, pero la página no recibe la respuesta.
        await nav.evaluar(`() => {
          const real = window.fetch
          window.fetch = async (...args) => {
            const respuesta = await real(...args)
            if (!String(args[0]).endsWith('/entregas')) return respuesta
            sessionStorage.setItem('prueba.primera', JSON.stringify([args[1].body, await respuesta.text()]))
            throw new TypeError('Failed to fetch')
          }
        }`)
        await nav.escribir('#monto-entrega', '1')
        await clic('Guardar entrega')
        await nav.esperarTexto(/No sabemos si se guardó la entrega de \$1\.00/)
        assert.equal(await prisma.entregaEfectivo.count(), 1)
        const soloRepetir = () => nav.evaluar(`() => document.querySelector('#monto-entrega') === null && !document.body.innerText.includes('Registrar entrega')`)
        assert.ok(await soloRepetir())
        await nav.evaluar(`() => document.querySelector('[aria-label="Entrega sin respuesta"]').scrollIntoView({ block: 'center' })`)
        await captura('entrega-sin-respuesta')

        // Recargar no permite empezar otra.
        await recargar()
        await nav.esperarTexto(/Entregado a Pedimo\s+\$1\.00[\s\S]*No sabemos si se guardó la entrega de \$1\.00/)
        assert.ok(await soloRepetir())

        // Doble toque al repetir: cada envío recibe la misma entrega.
        await nav.evaluar(`() => {
          const real = window.fetch
          window.repetidas = []
          window.fetch = async (...args) => {
            if (!String(args[0]).endsWith('/entregas')) return real(...args)
            const [una, otra] = await Promise.all([real(...args), real(...args)])
            for (const r of [una, otra]) window.repetidas.push([args[1].body, await r.clone().text(), r.status])
            return una
          }
        }`)
        await clic('Repetir el mismo envío')
        await nav.esperarTexto(/Entrega de \$1\.00 registrada/)
        await nav.esperarTexto(/Entregado a Pedimo\s+\$1\.00\s+Pendiente de entregar\s+\$2\.00/)
        const [primera, repetidas] = await nav.evaluar(`() => {
          const p = JSON.parse(sessionStorage.getItem('prueba.primera'))
          sessionStorage.removeItem('prueba.primera')
          return [p, window.repetidas]
        }`)
        assert.equal(repetidas.length, 2)
        for (const [cuerpo, texto, status] of repetidas) {
          assert.equal(cuerpo, primera[0]) // mismo idRegistro y monto
          assert.equal(status, 200)
          assert.deepEqual(JSON.parse(texto).entrega, JSON.parse(primera[1]).entrega)
        }
        assert.equal(await prisma.entregaEfectivo.count(), 1)
        assert.deepEqual((await guardado()).sesion, [await leerToken()]) // ya no queda nada en duda

        // Otra entrega real del mismo monto sí cuenta.
        await recargar()
        await clic('Registrar entrega')
        await nav.escribir('#monto-entrega', '1')
        await clic('Guardar entrega')
        await nav.esperarTexto(/Entregado a Pedimo\s+\$2\.00\s+Pendiente de entregar\s+\$1\.00/)
        assert.equal(await prisma.entregaEfectivo.count(), 2)
        await nav.evaluar(`() => document.querySelector('[aria-label="Cuenta"]').scrollIntoView()`)
        await captura('cuenta')
      })

      await paso('13. reclamos: registrar desde el pedido, rechazar con motivo y aprobar otro', async () => {
        const registrar = async (monto) => {
          await campo('motivo', 'Comida incorrecta')
          await campo('evidencia', 'Foto del cliente')
          await campo('monto', monto)
          await clic('Guardar reclamo')
        }
        const abrirReclamo = async () => {
          await ir('#/admin/pedidos')
          await nav.esperarTexto(/Pedidos del día/)
          await nav.fijarValor('#dia-admin', semanaPasada)
          await nav.esperarTexto(new RegExp(`Pedido ${entregado.id}\\s+Entregado`))
          await clic('Registrar reclamo')
        }
        await abrirReclamo()
        await registrar('330.01')
        await nav.esperarTexto(/El máximo por descontar de este pedido es \$330\.00/)
        await registrar('99')
        await nav.esperarTexto(/Reclamo registrado/)

        await clic('Reclamos')
        await nav.esperarTexto(/Reclamo 1\s+En revisión[\s\S]*Fonda Prueba[\s\S]*\$99\.00/)
        await captura('reclamos')
        await clic('Rechazar')
        await clic('Confirmar rechazo')
        await nav.esperarTexto(/Falta el motivo/)
        await nav.escribir('textarea', 'La foto es de otro pedido')
        await clic('Confirmar rechazo')
        await nav.esperarTexto(/No hay reclamos que mostrar/)

        await abrirReclamo()
        await registrar('10.50')
        await nav.esperarTexto(/Reclamo registrado/)
        await clic('Reclamos')
        await clic('Aprobar')
        await nav.esperarTexto(/Se descontarán \$10\.50/)
        await clic('Confirmar aprobación')
        await nav.esperarTexto(/No hay reclamos que mostrar/)
        const estados = await prisma.reclamo.findMany({ orderBy: { id: 'asc' }, select: { estado: true } })
        assert.deepEqual(estados.map((r) => r.estado), ['RECHAZADO', 'APROBADO'])
        await revisarOcultos()
      })

      await paso('14. cortes: motivo del servidor si no se puede, generar con el reclamo y pagar con comprobante', async () => {
        // Los cortes son de semanas terminadas: el reclamo se mueve a la semana pasada, como si se hubiera creado entonces.
        await prisma.reclamo.updateMany({ data: { creadoEn: new Date(`${semanaPasada}T18:00:00Z`) } })
        await clic('Cortes')
        await nav.esperarTexto(/Fonda Prueba\s+Estimado[\s\S]*Comisión\s+\$30\.00\s+Descuentos por reclamos\s+\$10\.50\s+A pagar\s+\$19\.50[\s\S]*Generar corte/)
        await clic('Semana siguiente')
        await nav.esperarTexto(/La semana no ha terminado; el corte se puede generar desde el/)
        assert.doesNotMatch(await nav.evaluar('() => document.body.innerText'), /Generar corte/)
        await clic('Semana anterior')
        await clic('Generar corte')
        await nav.esperarTexto(/Se guardará con \$19\.50 a pagar/)
        assert.equal(await prisma.corte.count(), 0) // falta confirmar
        await clic('Confirmar corte')
        await nav.esperarTexto(/Fonda Prueba\s+(Por pagar|Plazo vencido)[\s\S]*Registrar pago/)
        await revisarAncho()
        await captura('corte')

        await clic('Registrar pago')
        await clic('Confirmar pago')
        await nav.esperarTexto(/Falta el comprobante/)
        assert.equal((await prisma.corte.findFirst()).estado, 'PENDIENTE')
        await campo('comprobante', 'SPEI 12345')
        await clic('Confirmar pago')
        await nav.esperarTexto(/Fonda Prueba\s+Pagado[\s\S]*A pagar\s+\$19\.50[\s\S]*Pagado el/)
        const cortes = await prisma.corte.findMany({ include: { pedidos: true, reclamos: true } })
        assert.equal(cortes.length, 1)
        assert.deepEqual([cortes[0].estado, cortes[0].pedidos.length, cortes[0].reclamos.length], ['PAGADO', 1, 1])

        await ir('#/admin/reclamos')
        await nav.evaluar(`() => {
          const s = document.querySelector('#filtro-reclamos')
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(s, 'APROBADO')
          s.dispatchEvent(new Event('change', { bubbles: true }))
        }`)
        await nav.esperarTexto(/Aprobado[\s\S]*Descontado en el corte de la semana del lunes/)
        await revisarOcultos()
      })

      await paso('15. reporte del rango, con sus leyendas y el error de un rango inválido', async () => {
        await clic('Reportes')
        await nav.esperarTexto(/Utilidad/)
        await nav.fijarValor('#desde', semanaPasada)
        await nav.fijarValor('#hasta', sumarDias(semanaPasada, 6))
        const texto = await nav.esperarTexto(/Pedidos entregados\s+1\s+Ventas\s+\$300\.00\s+Comisiones de negocios\s+\$30\.00\s+Comisiones de envío\s+\$3\.00\s+Cuotas de servicio\s+\$0\.00\s+Reclamos aprobados \(1\)\s+-\$10\.50\s+Utilidad\s+\$22\.50/)
        assert.ok(texto.includes('Los reclamos cuentan por su día de creación, aunque se descuenten en un corte posterior.'))
        assert.ok(texto.includes('La utilidad no incluye gastos.'))
        await revisarAncho()
        await captura('reporte')
        await nav.fijarValor('#hasta', sumarDias(semanaPasada, -1))
        await nav.esperarTexto(/hasta no puede ser anterior a desde/)
        await revisarOcultos()
      })

      await paso('16. mientras una consulta carga o falla, ninguna acción sobre sus datos está activa', async () => {
        // Retiene las lecturas hasta soltar(), o las hace fallar. Las escrituras pasan.
        await nav.evaluar(`() => {
          const real = window.fetch
          let abiertas = []
          window.modo = 'normal'
          window.soltar = () => { window.modo = 'normal'; abiertas.forEach((seguir) => seguir()); abiertas = [] }
          window.fetch = async (url, opciones) => {
            if (opciones.method === 'GET' && window.modo === 'retener') await new Promise((r) => abiertas.push(r))
            if (opciones.method === 'GET' && window.modo === 'fallar') throw new TypeError('Failed to fetch')
            return real(url, opciones)
          }
        }`)
        const modo = (m) => nav.evaluar('(m) => { window.modo = m }', m)
        const botones = () => nav.evaluar(`() => {
          const todos = [...document.querySelectorAll('[aria-busy] button')].filter((b) => !/^(Volver|Actualizar lista|Reintentar)/.test(b.innerText))
          return { activos: todos.filter((b) => !b.disabled).map((b) => b.innerText), total: todos.length }
        }`)
        const cargando = () => esperar('() => document.querySelector("[aria-busy=true]") !== null', 'No empezó la consulta')

        // Tarifas: editar antes de recibir lo guardado abriría el formulario con los montos anteriores.
        await clic('Tarifas')
        await clic('Editar tarifas')
        await nav.escribir('#pesos-0', '18')
        await modo('retener')
        await clic('Guardar tarifas')
        await nav.esperarTexto(/Tarifas guardadas/)
        await cargando()
        assert.deepEqual(await botones(), { activos: [], total: 1 })
        await nav.evaluar('() => window.soltar()')
        await clic('Editar tarifas')
        assert.equal(await nav.evaluar('() => document.querySelector("#pesos-0").value'), '18')
        await clic('Volver')

        // El resto de las pantallas con acciones: al recargar se deshabilitan todas y al terminar vuelven.
        const pantallas = [
          [`#/admin/restaurantes/${restaurante.id}`, /Editar datos/],
          [`#/admin/repartidores/${repartidor.id}`, /Registrar entrega/],
          ['#/admin/tarifas', /Editar tarifas/],
          ['#/admin/reclamos', /Aprobar/],
          ['#/admin/cortes', /Generar corte/],
          ['#/admin/pedidos', /Registrar reclamo/],
        ]
        // Algo por hacer en cada una: un pedido cancelado hoy, un reclamo abierto y un corte por generar.
        await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: repartidor.id, estado: 'CANCELADO', dia })
        await prisma.reclamo.create({ data: { pedidoId: entregado.id, motivo: 'x', evidencia: 'x', montoDescontar: '1.00' } })
        const { id: otroId } = await prisma.restaurante.findFirst({ where: { nombre: 'Taquería Lupita' } })
        await crearPedido(prisma, { restauranteId: otroId, repartidorId: repartidor.id, estado: 'ENTREGADO', dia: semanaPasada })
        for (const [hash, texto] of pantallas) {
          await ir(hash)
          await nav.esperarTexto(texto)
          await listo()
          const antes = await botones()
          assert.ok(antes.activos.length > 0, `${hash}: no hay acciones que probar`)

          await modo('retener')
          await nav.evaluar('() => { window.dispatchEvent(new Event("online")) }') // pide los datos de nuevo
          await cargando()
          assert.deepEqual(await botones(), { activos: [], total: antes.total }, `${hash}: cargando`)
          await nav.evaluar('() => window.soltar()')
          await listo()
          assert.deepEqual(await botones(), antes, `${hash}: al terminar`)

          await modo('fallar')
          await nav.evaluar('() => { window.dispatchEvent(new Event("online")) }')
          await nav.esperarTexto(/Estos son los últimos datos recibidos/)
          await listo()
          assert.deepEqual((await botones()).activos, [], `${hash}: con error`)
          await modo('normal')
          while (await nav.evaluar(`() => { const b = [...document.querySelectorAll('button')].find((x) => x.innerText === 'Reintentar'); b?.click(); return Boolean(b) }`)) await listo()
          assert.deepEqual(await botones(), antes, `${hash}: al reintentar`)
        }
      })

      await paso('17. en escritorio cabe, todo pasa por este Vite y no hubo errores en la página', async () => {
        await ancho(1280, 800)
        for (const [pestana, texto] of [['Pedidos', /3 pedidos/], ['Negocios', /Taquería Lupita/], ['Repartidores', /Ana/], ['Tarifas', /Tarifas vigentes/],
          ['Cortes', /Fonda Prueba\s+Pagado/], ['Reclamos', /En revisión/], ['Reportes', /Utilidad/]]) {
          await clic(pestana)
          await nav.esperarTexto(texto)
          await revisarAncho()
          await revisarOcultos()
          await captura(`escritorio-${pestana.toLowerCase()}`)
        }
        // Vite (5174) reenvía /api al backend de prueba (3100). La página no llama a ningún otro servidor.
        const ajenas = await nav.evaluar('(base) => performance.getEntriesByType("resource").map((r) => r.name).filter((u) => !u.startsWith(base) && !u.startsWith("data:"))', URL_VITE)
        assert.deepEqual(ajenas, [])
        assert.deepEqual(nav.errores, [])
      })

      await paso('18. tarjeta: Pedimo le paga al negocio en el corte, y se ve lo que falta devolver', async () => {
        const ana = await prisma.cliente.create({ data: { nombre: 'Ana', telefono: '7471112233' } })
        const papeleria = await prisma.restaurante.create({ data: { nombre: 'Papelería Luna', direccion: 'Centro 3', contacto: '7470001111' } })
        for (const [estado, idPago] of [['ENTREGADO', 'mp-1'], ['CANCELADO', 'mp-2']]) {
          const { id } = await crearPedido(prisma, { restauranteId: papeleria.id, estado, dia: semanaPasada })
          await prisma.pedido.update({ where: { id }, data: { metodoPago: 'TARJETA', origen: 'APP', clienteId: ana.id, destinoLatitud: '17.676', destinoLongitud: '-99.38' } })
          await prisma.pago.create({
            data: { pedidoId: id, proveedor: 'simulado', idPreferencia: `pref-${id}`, idPago, estado: 'APROBADO', monto: '330.00', comisionProcesador: '13.36' },
          })
        }
        await clic('Cortes')
        await nav.esperarTexto(/Papelería Luna\s+Estimado[\s\S]*Productos pagados con tarjeta \(los cobró Pedimo\)\s+\$300\.00\s+Pedimo paga al negocio\s+\$270\.00/)
        await clic('Generar corte')
        await nav.esperarTexto(/Se guardará con \$270\.00 que Pedimo paga al negocio/)
        await clic('Confirmar corte')
        await clic('Registrar pago')
        await nav.esperarTexto(/Pedimo le paga \$270\.00 al negocio/)
        await revisarAncho()
        await captura('corte-tarjeta')
        await campo('comprobante', 'SPEI 777')
        await clic('Confirmar pago')
        await nav.esperarTexto(/Papelería Luna\s+Pagado/)

        await clic('Reportes')
        await nav.fijarValor('#desde', semanaPasada)
        await nav.fijarValor('#hasta', sumarDias(semanaPasada, 6))
        await nav.esperarTexto(/Comisión por cobros con tarjeta y fichas\s+-\$13\.36/)

        await clic('Pedidos')
        await nav.fijarValor('#dia-admin', semanaPasada)
        await nav.esperarTexto(/Tarjeta: pagado[\s\S]*Falta devolverle el pago a la tarjeta del cliente/)
        await captura('reembolso-pendiente')
        assert.deepEqual(nav.errores, [])
      })

      await paso('19. resolver un cancelado ya recogido y pagarle al repartidor lo que se le debe', async () => {
        const nuevo = await prisma.repartidor.create({ data: { nombre: 'Beto Tarjeta', telefono: '7470009999', ineHash: 'hash-beto', ineUltimos4: '0009' } })
        const negocio = await prisma.restaurante.findFirst({ where: { nombre: 'Papelería Luna' } })
        const ana = await prisma.cliente.findFirst()
        const { id } = await crearPedido(prisma, { restauranteId: negocio.id, repartidorId: nuevo.id, dia: semanaPasada })
        await prisma.pedido.update({
          where: { id },
          data: {
            estado: 'CANCELADO', motivoCancelacion: 'Nadie abrió', porResolver: true,
            metodoPago: 'TARJETA', origen: 'APP', clienteId: ana.id, destinoLatitud: '17.676', destinoLongitud: '-99.38',
          },
        })
        await ancho(390, 780)
        await ir('#/admin/cortes')
        await ir('#/admin/pedidos')
        await nav.esperarTexto(/Necesitan tu atención[\s\S]*Motivo: Nadie abrió/)
        await clic('Resolver')
        await clic('Confirmar causa')
        await nav.esperarTexto(/Elige la causa/)
        await nav.evaluar('() => document.querySelectorAll("[type=radio]")[1].click()')
        await nav.esperarTexto(/Se le devuelven \$330\.00 al cliente[\s\S]*Se le descuentan \$270\.00 al repartidor/)
        await nav.evaluar('() => document.querySelectorAll("[type=radio]")[0].click()')
        await nav.esperarTexto(/No se le devuelve el pago al cliente\. El negocio cobra \$270\.00 en su corte\. El repartidor cobra \$27\.00 de envío/)
        await revisarAncho()
        await captura('resolver')
        await nav.escribir(`#motivo-${id}`, 'El cliente no contestó')
        await clic('Confirmar causa')
        await nav.esperarTexto(/Motivo: Nadie abrió/, false)
        const resuelto = await prisma.pedido.findUnique({ where: { id } })
        assert.deepEqual([resuelto.porResolver, resuelto.causaCancelacion], [false, 'CLIENTE'])

        await ir('#/admin/cortes')
        await nav.esperarTexto(/Pagos a repartidores[\s\S]*Beto Tarjeta\s+Por pagar de este corte\s+\$27\.00/)
        await revisarAncho()
        await captura('pagos-repartidores')
        await clic('Ver su cuenta y pagar')
        await nav.esperarTexto(/La plataforma le debe\s+\$27\.00/)
        await clic('Registrar pago')
        await nav.esperarTexto(/Máximo \$27\.00/)
        await clic('Guardar pago')
        await nav.esperarTexto(/Falta el comprobante/)
        await nav.escribir('#comprobante-pago', 'SPEI 999')
        await clic('Guardar pago')
        await nav.esperarTexto(/Pendiente de entregar\s+\$0\.00[\s\S]*Últimos pagos de Pedimo[\s\S]*SPEI 999\s+\$27\.00/)
        await revisarAncho()
        await captura('cuenta-pagada')
        assert.equal(String((await prisma.pagoRepartidor.findFirst()).monto), '27')
        assert.deepEqual(nav.errores, [])
      })

      await paso('20. desbloquear a un cliente que no pagó y cambiar las reglas de la app', async () => {
        const ana = await prisma.cliente.findFirst()
        const beto = await prisma.repartidor.findFirst({ where: { nombre: 'Beto Tarjeta' } })
        const negocio = await prisma.restaurante.findFirst({ where: { nombre: 'Papelería Luna' } })
        const { id } = await crearPedido(prisma, { restauranteId: negocio.id, repartidorId: beto.id, dia: semanaPasada })
        await prisma.pedido.update({ where: { id }, data: { estado: 'CANCELADO', impago: true, origen: 'APP', clienteId: ana.id, destinoLatitud: '17.676', destinoLongitud: '-99.38', motivoCancelacion: 'No traía dinero' } })
        await prisma.cliente.update({ where: { id: ana.id }, data: { bloqueadoPorImpago: true } })
        await ir('#/admin/clientes')
        await nav.esperarTexto(new RegExp(`Pedido ${id}[\\s\\S]*Debía pagar \\$330\\.00[\\s\\S]*No traía dinero`))
        await revisarAncho()
        await captura('clientes-bloqueados')
        await clic('Desbloquear')
        await nav.escribir('textarea', 'Ya pagó al negocio')
        await clic('Confirmar desbloqueo')
        await nav.esperarTexto(/No hay clientes bloqueados/)
        assert.equal((await prisma.cliente.findUnique({ where: { id: ana.id } })).bloqueadoPorImpago, false)

        await ir('#/admin/reglas')
        await nav.esperarTexto(/Tope en efectivo para clientes nuevos\s+\$300\.00/)
        await clic('Editar reglas')
        await nav.escribir('[name=tope]', '250')
        await clic('Guardar reglas')
        await nav.esperarTexto(/Tope en efectivo para clientes nuevos\s+\$250\.00/)
        await revisarAncho()
        await captura('reglas')
        await prisma.parametros.updateMany({ where: { vigenteHasta: null }, data: { topeEfectivoNuevo: '300.00' } })
        assert.deepEqual(nav.errores, [])
      })

      await paso('21. crear un cupón, ver su costo máximo, editarlo y pausarlo', async () => {
        await ir('#/admin/cupones')
        await nav.esperarTexto(/Todavía no hay cupones/)
        await clic('Nuevo cupón')
        await nav.escribir('[name=codigo]', 'hola50')
        await nav.escribir('[name=monto]', '50')
        await nav.escribir('[name=usosTotales]', '20')
        await captura('cupon-nuevo')
        await clic('Guardar cupón')
        await nav.esperarTexto(/HOLA50\s+Vigente[\s\S]*\$50\.00 de descuento[\s\S]*Una vez por cliente[\s\S]*Lo más que puede costar\s+\$1,000\.00/)
        await revisarAncho()
        await captura('cupones')
        await clic('Editar HOLA50')
        await nav.escribir('[name=usosTotales]', '30')
        await clic('Guardar cupón')
        await nav.esperarTexto(/Lo más que puede costar\s+\$1,500\.00/)
        await clic('Pausar HOLA50')
        await clic('Confirmar pausa')
        await nav.esperarTexto(/HOLA50\s+Pausado/)
        assert.deepEqual(nav.errores, [])
      })
    } finally {
      await nav.cerrar()
      await restaurarTarifas()
    }
  }))
