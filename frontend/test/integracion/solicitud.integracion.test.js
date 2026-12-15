// Integración: de crear la cuenta con un código al primer pedido, con una solicitud rechazada y corregida, en Edge contra el backend real en pedimo_test.
// Con PEDIMO_CAPTURAS=<carpeta> guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, correoDe, CONTRASENA_ADMIN, crearAdministrador, entrarEn, CORREO_ADMIN, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const { sembrar } = createRequire(import.meta.url)('../../../backend/prisma/seed.js')
const CLAVE = 'mi clave del puesto'

test('registro, solicitud, corrección, aprobación y perfil en el navegador', (t) =>
  conServidores(t, async (prisma, { crearPedidoEjemplo }, { leerCodigo }) => {
    await sembrar(prisma)
    await crearAdministrador(prisma)
    const { pedido } = await crearPedidoEjemplo(prisma)
    const nav = await abrirNavegador()
    const ir = (hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const fijar = (selector, valor) => nav.fijarValor(selector, valor)
    const marcar = (nombre, valor) => nav.evaluar('(n, v) => document.querySelector(`[name="${n}"][value="${v}"]`).click()', nombre, valor)
    const elegir = (selector, valor) =>
      nav.evaluar('(s, v) => { const e = document.querySelector(s); e.value = v; e.dispatchEvent(new Event("change", { bubbles: true })) }', selector, valor)
    const escribir = async (datos) => {
      for (const [nombre, valor] of Object.entries(datos)) await nav.escribir(`[name="${nombre}"]`, valor)
    }
    const captura = async (nombre) => {
      assert.ok(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), 'La página se sale a lo ancho')
      if (!process.env.PEDIMO_CAPTURAS) return
      const alto = await nav.evaluar('() => document.documentElement.scrollHeight')
      const medidas = (height) => nav.comando('Emulation.setDeviceMetricsOverride', { width: 390, height, deviceScaleFactor: 1, mobile: true })
      await medidas(Math.min(alto, 4000))
      await new Promise((r) => setTimeout(r, 1200)) // imágenes del mapa
      await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `solicitud-${nombre}.png`))
      await medidas(780)
    }
    /** Elige una foto de 3000 × 2000, como la de un teléfono, y espera su vista previa. */
    const ponerFoto = async (clave) => {
      await nav.evaluar(`async (clave) => {
        const lienzo = Object.assign(document.createElement('canvas'), { width: 3000, height: 2000 })
        const c = lienzo.getContext('2d')
        c.fillStyle = '#cfe3d6'; c.fillRect(0, 0, 3000, 2000)
        c.fillStyle = '#14532d'; c.font = '220px sans-serif'; c.fillText(clave, 200, 1000)
        const blob = await new Promise((r) => lienzo.toBlob(r, 'image/png'))
        const datos = new DataTransfer()
        datos.items.add(new File([blob], 'foto.png', { type: 'image/png' }))
        const campo = document.querySelector('#foto-' + clave)
        campo.files = datos.files
        campo.dispatchEvent(new Event('change', { bubbles: true }))
        for (let i = 0; i < 200; i++) {
          const img = campo.closest('.campo').querySelector('img')
          if (img?.complete && img.naturalWidth === 1600) return
          await new Promise((r) => setTimeout(r, 50))
        }
        throw new Error('La foto no se preparó: ' + clave)
      }`, clave)
    }
    const fotosVisibles = async (cuantas) => {
      await nav.esperarTexto(/Cargando foto/, false)
      assert.equal(await nav.evaluar('() => [...document.querySelectorAll("figure img")].filter((i) => i.naturalWidth === 1600).length'), cuantas)
    }
    const entrarAdmin = async () => {
      await ir('#/admin/solicitudes')
      await entrarEn(nav, CORREO_ADMIN, CONTRASENA_ADMIN)
      await nav.esperarTexto(/Solicitudes/)
    }
    /** Sale del panel y entra como la persona, con la contraseña que creó al registrarse. */
    const entrarAprobado = async (telefono) => {
      await nav.esperarTexto(/Solicitud aprobada/)
      await nav.clic('Salir')
      await entrarEn(nav, correoDe(telefono), CLAVE)
    }
    const pedirCodigo = async (telefono) => {
      await nav.esperarTexto(/Crea tu cuenta/)
      await nav.escribir('#correo-registro', correoDe(telefono))
      await nav.clic('Enviar código')
      await nav.esperarTexto(/Escribe el código de 6 dígitos/)
      return leerCodigo(correoDe(telefono))
    }
    const verificarTelefono = async (telefono) => {
      await nav.esperarTexto(/Verifica tu teléfono/)
      await nav.escribir('#telefono-verificar', telefono)
      await nav.clic('Enviar código')
      await nav.esperarTexto(new RegExp(`al WhatsApp ${telefono}`))
      await nav.escribir('#codigo', leerCodigo(telefono))
      await nav.clic('Verificar')
      await nav.esperarTexto(/Completa tu solicitud/)
    }
    const crearClave = async () => {
      await nav.esperarTexto(/Correo verificado/)
      await nav.escribir('#contrasena', CLAVE)
      await nav.escribir('#repetida', CLAVE)
      await captura('contrasena')
      await nav.clic('Guardar y continuar')
    }

    try {
      await t.test('0. crea su cuenta: un código equivocado no sirve; con el correcto y su contraseña queda dentro', async () => {
        await nav.comando('Page.navigate', { url: `${URL_VITE}/#/entrar` })
        await nav.esperarTexto(/Quiero unirme/)
        await nav.clic('Quiero unirme como repartidor o negocio')
        await nav.esperarTexto(/Crea tu cuenta/)
        await captura('correo')
        await nav.escribir('#correo-registro', 'sin arroba')
        await nav.clic('Enviar código')
        await nav.esperarTexto(/correo/i)
        const codigo = await pedirCodigo('7478880001')
        await captura('codigo')
        await nav.escribir('#codigo', codigo === '000000' ? '000001' : '000000')
        await nav.clic('Verificar')
        await nav.esperarTexto(/no es correcto/)
        // El teléfono recargó la página mientras veía su correo.
        await nav.comando('Page.reload')
        await nav.esperarTexto(/Ya tengo un código/)
        await nav.clic('Ya tengo un código')
        await nav.esperarTexto(/al correo c7478880001@prueba\.test/)
        await nav.escribir('#codigo', codigo)
        await nav.clic('Verificar')
        await crearClave()
        await nav.esperarTexto(/Verifica tu teléfono/)
        await captura('telefono')
        await nav.escribir('#telefono-verificar', '5555555555')
        await nav.clic('Enviar código')
        await nav.esperarTexto(/Ese teléfono no existe/)
        await verificarTelefono('7478880001')
      })

      await t.test('1. repartidor en moto: sin licencia se le ofrece la bicicleta; con todo, envía', async () => {
        await nav.esperarTexto(/¿La moto es tuya\?/)
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Falta el nombre/)
        await marcar('tieneLicencia', 'no')
        await nav.clic('Repartir en bicicleta')
        await nav.esperarTexto(/Placas|Licencia, frente/, false)
        await marcar('tipoVehiculo', 'MOTOCICLETA')
        await nav.esperarTexto(/Licencia, frente/)

        await escribir({ nombre: 'Rosa Díaz', placas: 'abc-12d' })
        await fijar('#fechaNacimiento', '1995-03-10')
        await marcar('vehiculoPropio', 'si')
        await marcar('tieneLicencia', 'si')
        await fijar('#licenciaVence', '2099-01-01')
        await fijar('#seguroVence', '2099-02-01')
        for (const clave of ['INE_FRENTE', 'INE_REVERSO', 'LICENCIA_FRENTE', 'LICENCIA_REVERSO']) await ponerFoto(clave)
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Falta la foto: Póliza/)
        await ponerFoto('POLIZA_SEGURO')
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/debes aceptar el aviso/)
        await marcar('aceptaAviso', 'si')
        await captura('moto')
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Tu solicitud está en revisión/)
        await captura('en-revision')
        await nav.clic('Salir')
      })

      await t.test('2. negocio: sin marcar el mapa no se envía; al tocarlo queda la ubicación', async () => {
        await nav.esperarTexto(/Quiero unirme/)
        await ir('#/registro')
        await nav.esperarTexto(/Crea tu cuenta/)
        await nav.evaluar('() => { document.querySelector("#correo-registro").value = "" }')
        const codigo = await pedirCodigo('7478880002')
        await nav.escribir('#codigo', codigo)
        await nav.clic('Verificar')
        await crearClave()
        await verificarTelefono('7478880002')
        await elegir('#tipo', 'RESTAURANTE')
        await nav.esperarTexto(/Toca el mapa justo donde/)
        await elegir('#giro', 'Otro')
        await nav.esperarTexto(/¿Qué vende\?/)
        await escribir({ nombre: 'Huaraches Luz', otroGiro: 'Huaraches', contacto: 'Luz', direccion: 'Centro 9' })
        for (const clave of ['INE_FRENTE', 'INE_REVERSO', 'NEGOCIO', 'NEGOCIO_2']) await ponerFoto(clave)
        await marcar('aceptaAviso', 'si')
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Marca en el mapa/)
        const punto = await nav.evaluar(`async () => {
          while (!document.querySelector('.leaflet-container')) await new Promise((r) => setTimeout(r, 50))
          const m = document.querySelector('.mapa'); m.scrollIntoView({ block: 'center' })
          const r = m.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }
        }`)
        for (const type of ['mousePressed', 'mouseReleased']) await nav.comando('Input.dispatchMouseEvent', { type, ...punto, button: 'left', clickCount: 1 })
        await nav.esperarTexto(/Ubicación marcada/)
        await captura('negocio')
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Tu solicitud está en revisión/)
        const { latitud, longitud, giro } = await prisma.solicitud.findFirst({ where: { tipo: 'RESTAURANTE' } })
        assert.ok(Math.abs(Number(latitud) - 17.6529) < 0.001 && Math.abs(Number(longitud) + 99.3731) < 0.001)
        assert.equal(giro, 'Huaraches')
        await nav.clic('Salir')
      })

      await t.test('2b. rechazada: entra, ve el motivo y todo lo que llenó, cambia una foto y reenvía', async () => {
        await entrarAdmin()
        await nav.clic('Rechazar') // la primera es la de Rosa
        await nav.escribir('textarea', 'La INE no se lee')
        await nav.clic('Confirmar rechazo')
        await nav.esperarTexto(/Solicitud rechazada[\s\S]*Rosa Díaz/)
        await nav.clic('Salir')
        await entrarEn(nav, correoDe('7478880001'), CLAVE)
        await nav.esperarTexto(/Tu solicitud no se aprobó[\s\S]*La INE no se lee/)
        await captura('rechazada')
        await nav.clic('Corregir y reenviar')
        await nav.esperarTexto(/Corrige tu solicitud[\s\S]*Ya la tenemos/)
        const valores = await nav.evaluar(`() => {
          const v = Object.fromEntries(new FormData(document.querySelector('form')))
          return [v.tipo, v.nombre, v.fechaNacimiento, v.tipoVehiculo, v.vehiculoPropio, v.tieneLicencia, v.placas, v.licenciaVence, v.seguroVence]
        }`)
        assert.deepEqual(valores, ['REPARTIDOR', 'Rosa Díaz', '1995-03-10', 'MOTOCICLETA', 'si', 'si', 'ABC12D', '2099-01-01', '2099-02-01'])
        await ponerFoto('INE_FRENTE')
        await marcar('aceptaAviso', 'si')
        await captura('corregir')
        await nav.clic('Enviar solicitud')
        await nav.esperarTexto(/Tu solicitud está en revisión/)
        assert.equal(await prisma.foto.count({ where: { solicitud: { nombre: 'Rosa Díaz', estado: 'PENDIENTE' } } }), 5)
        await nav.clic('Salir')
        // Para que siga siendo la primera de la lista.
        await prisma.solicitud.updateMany({ where: { nombre: 'Rosa Díaz' }, data: { creadaEn: new Date('2026-01-01') } })
      })

      await t.test('3. el administrador ve los documentos solo al pedirlos, y aprueba al repartidor', async () => {
        await entrarAdmin()
        await nav.esperarTexto(/Rosa Díaz[\s\S]*Placas: ABC12D\. La moto es suya[\s\S]*Licencia: vence el 1 de enero de 2099[\s\S]*Giro: Huaraches/)
        assert.equal(await prisma.auditoria.count({ where: { accion: 'DOCUMENTO CONSULTADO' } }), 0)
        await nav.clic('Ver documentos (5)')
        await nav.esperarTexto(/Póliza del seguro/)
        await fotosVisibles(5)
        await nav.clic('Aprobar')
        await nav.escribir('[name="ine"]', 'ROSADF12345678XY01')
        await captura('revision')
        await nav.clic('Confirmar aprobación')
        await entrarAprobado('7478880001')
      })

      await t.test('4. primera entrada: completa su perfil y entonces ve los pedidos', async () => {
        await nav.esperarTexto(/Hola, Rosa Díaz/)
        await ir('#/disponibles')
        await nav.esperarTexto(/Hola, Rosa Díaz/)
        await nav.clic('Guardar y ver pedidos')
        await nav.esperarTexto(/Falta la foto: Tu rostro/)
        await ponerFoto('ROSTRO')
        await ponerFoto('VEHICULO')
        await escribir({ marca: 'Italika', modelo: 'FT150', color: 'Rojo' })
        await captura('completar-perfil')
        await nav.clic('Guardar y ver pedidos')
        await nav.esperarTexto(/Actívate para ver los pedidos/)
        await nav.clic('Activarme')
        await nav.esperarTexto(/Recoger en Fonda Prueba/)
        assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, 'PENDIENTE')

        await ir('#/perfil')
        await nav.esperarTexto(/Teléfono\s+7478880001/)
        await captura('perfil')
        await nav.clic('Vehículo')
        await nav.esperarTexto(/Motocicleta\s+Marca\s+Italika\s+Modelo\s+FT150\s+Color\s+Rojo/)
        await captura('perfil-vehiculo')
        await nav.clic('Documentos')
        await nav.esperarTexto(/Vence tu licencia[\s\S]*Vence tu seguro/)
        await nav.clic('Fotos')
        await fotosVisibles(2)
        await nav.clic('Editar perfil')
        await escribir({ color: 'Negro' })
        await nav.clic('Guardar perfil')
        await nav.clic('Vehículo')
        await nav.esperarTexto(/Color\s+Negro/)
        await nav.clic('Rosa Díaz')
        await nav.clic('Cerrar sesión')
        await nav.esperarTexto(/Quiero unirme/)
      })

      await t.test('5. el negocio aprobado entra directo y ve su perfil con mapa y fotos', async () => {
        await entrarAdmin()
        await nav.clic('Aprobar')
        await nav.clic('Confirmar aprobación')
        await entrarAprobado('7478880002')
        await nav.esperarTexto(/Pedidos del día/)
        await nav.clic('Huaraches Luz')
        await captura('menu-negocio')
        await nav.clic('Mi perfil')
        await nav.esperarTexto(/Huaraches Luz[\s\S]*Giro\s+Huaraches/)
        await nav.esperarTexto(/Cerrar sesión/, false)
        await nav.clic('Ubicación')
        await nav.esperarTexto(/Dirección/)
        const limite = Date.now() + 10_000
        while (!(await nav.evaluar('() => document.querySelector(".mapa .marcador") !== null'))) {
          assert.ok(Date.now() < limite, 'No se mostró el mapa')
        }
        await captura('perfil-negocio')
        await nav.clic('Fotos')
        await fotosVisibles(2)
        await nav.clic('Huaraches Luz')
        await nav.clic('Cerrar sesión')
      })

      await t.test('6. detalles en el panel, y el aviso de privacidad sin sesión', async () => {
        await ir('#/privacidad')
        await nav.esperarTexto(/Aviso de privacidad/)
        await captura('privacidad')
        await entrarAdmin()
        const { id } = await prisma.repartidor.findFirst({ where: { nombre: 'Rosa Díaz' } })
        await ir(`#/admin/repartidores/${id}`)
        await nav.esperarTexto(/Reparte en motocicleta: Italika, FT150, Negro/)
        await nav.clic('Editar datos')
        await fijar('[name="seguroVence"]', '2020-01-31')
        await nav.clic('Guardar datos')
        await nav.esperarTexto(/Seguro: venció el 31 de enero de 2020/)
        await captura('admin-repartidor')
        const negocio = await prisma.restaurante.findFirst({ where: { nombre: 'Huaraches Luz' } })
        await ir(`#/admin/restaurantes/${negocio.id}`)
        await nav.esperarTexto(/Cambiar ubicación/)
        await captura('admin-negocio')
        assert.deepEqual(nav.errores, [])
      })
    } finally {
      await nav.cerrar()
    }
  }, { mensajes: 'simulado' }))
