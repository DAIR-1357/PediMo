// El negocio crea opciones con precio y el cliente las elige. Dos navegadores contra el backend real.
// Con PEDIMO_CAPTURAS guarda una imagen de cada pantalla.

import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
import test from 'node:test'
import { conServidores, darPin, entrarConPin, URL_VITE } from './arnes.js'
import { abrirNavegador } from './navegador.js'

const require = createRequire(import.meta.url)
const { sembrar } = require('../../../backend/prisma/seed.js')

test('opciones por producto, del menú del negocio al carrito', { timeout: 120_000 }, (t) =>
  conServidores(t, async (prisma) => {
    await sembrar(prisma)
    const negocio = await prisma.restaurante.create({
      data: { nombre: 'Pizzería', direccion: 'Centro 1', contacto: '7470001111', latitud: '17.66', longitud: '-99.37', recibePedidosApp: true, abierto: true },
    })
    await prisma.productoMenu.create({ data: { restauranteId: negocio.id, nombre: 'Pizza', precio: '100.00' } })
    await darPin(prisma, { restauranteId: negocio.id })
    const navegadores = []
    const abrir = async () => {
      const nav = await abrirNavegador()
      navegadores.push(nav)
      await nav.comando('Page.navigate', { url: `${URL_VITE}/` })
      return nav
    }
    const ir = (nav, hash) => nav.evaluar('(h) => { location.hash = h }', hash)
    const revisar = async (nav, nombre) => {
      assert.equal(await nav.evaluar('() => document.documentElement.scrollWidth <= innerWidth'), true, `${nombre} se desborda`)
      if (process.env.PEDIMO_CAPTURAS) await nav.captura(path.join(process.env.PEDIMO_CAPTURAS, `opciones-${nombre}.png`))
    }
    try {
      const tienda = await abrir()
      await entrarConPin(tienda, 'restaurante', negocio.id)
      await tienda.esperarTexto(/Pedidos/)
      await ir(tienda, '#/restaurante/menu')
      await tienda.clic('Opciones de Pizza')
      await tienda.clic('Guardar opciones')
      await tienda.esperarTexto(/Escribe el nombre de cada grupo/)
      await tienda.escribir('[id$=-grupo]', 'Tamaño')
      const [chica, grande] = await tienda.evaluar('() => [...document.querySelectorAll(".tramo input[id$=-nombre]")].map((e) => e.id.replace("-nombre", ""))')
      await tienda.escribir(`[id="${chica}-nombre"]`, 'Chica')
      await tienda.escribir(`[id="${grande}-nombre"]`, 'Grande')
      await tienda.escribir(`[id="${grande}-precio"]`, '40')
      await revisar(tienda, 'editor')
      await tienda.clic('Guardar opciones')
      await tienda.esperarTexto(/Se elige: Tamaño/)

      const cliente = await abrir()
      await ir(cliente, `#/c/negocio/${negocio.id}`)
      await cliente.esperarTexto(/Pizza\b/)
      for (const [i, boton] of [[1, 'Agregar $140.00'], [0, 'Agregar $100.00']]) {
        await cliente.evaluar(`() => document.querySelector('[aria-label="Agregar Pizza"]').click()`)
        await cliente.esperarTexto(/Elige 1[\s\S]*\+\$40\.00[\s\S]*Falta elegir: Tamaño/)
        await cliente.evaluar('(i) => document.querySelectorAll("[type=radio]")[i].click()', i)
        if (i === 1) await revisar(cliente, 'elegir')
        await cliente.clic(boton)
        await cliente.esperarTexto(i === 1 ? /En tu carrito: 1/ : /En tu carrito: 2/)
      }
      await cliente.clic('Ver carrito')
      await cliente.esperarTexto(/Tamaño: Grande[\s\S]*Tamaño: Chica[\s\S]*\$240\.00/)
      await revisar(cliente, 'carrito')
      assert.deepEqual([...tienda.errores, ...cliente.errores], [])
    } finally {
      for (const nav of navegadores) await nav.cerrar()
    }
  }))
