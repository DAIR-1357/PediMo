# Landing de Pedimo

Página pública. Es un sitio estático, aparte de la app. Del backend solo usa el formulario de contacto.

```
npm install
npm run dev       # http://localhost:5180
npm run build     # deja el sitio en dist/
```

## Antes de publicar

1. Llenar `src/config.js`: `urlSitio`, `urlApp`, `urlApi`, `telefono`, `correo` y redes. Lo vacío no se muestra.
2. Completar el aviso de privacidad de la app (`frontend/src/pantallas/Privacidad.jsx`): es un borrador sin responsable ni revisión legal, y esta página invita a registrarse.
3. `npm run build` y subir el contenido de `dist/`.

**Usar un dominio o subdominio distinto al de la app**, por ejemplo `DOMINIO` y `app.DOMINIO`. En la misma dirección, el service worker de la app respondería con la app en lugar de esta página.

## A dónde llevan "Registrar mi negocio" y "Quiero repartir"

| En `config.js` | Destino |
|---|---|
| `registroAbierto: true` y `urlApp` | Registro de la app. Necesita WhatsApp de Meta activo (docs/whatsapp.md) |
| Solo `telefono` | Chat de WhatsApp |
| Nada | Los requisitos, en la misma página |

## El día del arranque

Cambiar `estado` a `'abierto'`: aparece "Pedir ahora" (con `urlApp`) y desaparece lo de "muy pronto". Revisar también el cierre, "Sé de los primeros", en `index.html`.

## Cobros

La página no muestra comisiones, cuotas ni precios: solo avisa que las condiciones se explican antes de activar un negocio. El registro de la app tampoco menciona la comisión, así que hay que decírsela a cada negocio antes de aprobarlo.

Cuando se active la tarjeta, agregar el pago con tarjeta y recoger en el local: hoy no se mencionan.

## Contacto

El formulario envía a `POST /api/contacto` del backend en `urlApi` y se lee en el panel, en Mensajes. Sin `urlApi` no se muestra; con `npm run dev` usa `http://localhost:3000`. WhatsApp, correo y redes aparecen al llenarlos en `config.js`.

Acepta 5 mensajes por hora y 15 al día por conexión. Los atendidos se borran a los 90 días.

## Fotos

Están en `public/fotos/`, en 480 y 960 px de ancho, proporción 4:5. Para usar fotos propias, reemplazarlas con el mismo nombre y quitar su crédito de `CREDITOS.md` y `public/creditos.html`. Las actuales son de Wikimedia Commons y su licencia obliga a conservar el crédito.

## Escenas 3D

Están en `src/escena/` y se modelan por código.

| Sección | Archivo |
|---|---|
| Portada | `index.js` (cámara y luces), `mapa.js` (el pueblo de noche y las rutas de luz) |
| Qué pedir | `antojo.js`, `objetos.js` |
| Cómo funciona | `maqueta.js` |
| Negocios | `tienda.js` |
| Repartidores | `armado.js` |
| Confianza | `candado.js` |
| Cierre | `simbolo.js` |
| Materiales y reflejos de todas | `superficies.js`, `ambiente.js` |

Salvo la portada, cada una tiene `avanzar(p)`, donde `p` va de 0 a 1 según el scroll. Cuándo empieza y termina está en `src/desplazamiento.js`; cuánto dura, en la altura de `.con-3d .viaje` (`src/estilos.css`). `escenario.js` las dibuja todas con un solo renderer y baja la calidad si el equipo va lento.

Sin 3D, o si la persona pidió reducir el movimiento, se ven las imágenes fijas de `public/escenas/`. Si se cambia una escena, con `npm run dev` abierto correr `node herramientas/capturar.mjs`: las actualiza, junto con la de la portada y `compartir.jpg`.
