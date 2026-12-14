# Landing de Pedimo

Página pública. Es un sitio estático, aparte de la app: no usa `frontend/` ni `backend/`.

```
npm install
npm run dev       # http://localhost:5180
npm run build     # deja el sitio en dist/
```

## Antes de publicar

1. Llenar `src/config.js`: `urlSitio`, `urlApp`, `telefono`, `correo` y redes. Lo vacío no se muestra.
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

## Montos

Salen de `backend/prisma/seed.js`. Si cambian en el panel, hay que cambiarlos en los textos de `index.html`: $10 de cada $100, mínimo de $15 por entrega, cuota de $5, envío de $20 a $55 y 4.5 km.

Si el contador confirma que la comisión lleva IVA, decirlo en la sección de negocios: hoy dice $10 de cada $100, sin mencionar impuestos.

Cuando se active la tarjeta, agregar el pago con tarjeta y recoger en el local: hoy no se mencionan.

## Fotos

Están en `public/fotos/`, en 480 y 960 px de ancho, proporción 4:5. Para usar fotos propias, reemplazarlas con el mismo nombre y quitar su crédito de `CREDITOS.md` y `public/creditos.html`. Las actuales son de Wikimedia Commons y su licencia obliga a conservar el crédito.

## Escena 3D

Está en `src/escena/`. Si se cambia, con `npm run dev` abierto correr `node herramientas/capturar.mjs`: actualiza la imagen fija (la que se ve mientras carga, o sin 3D) y `compartir.jpg`.
