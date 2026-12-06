# Bitácora — Entregable 1 (esquema de base de datos y motor de cálculo)

Referencia: docs/Pedimo_Requerimientos.docx v0.3, secciones 3, 4 y 7.

## 1. Estado

- E1 implementado y validado contra las secciones 3, 4 y 7.
- Migración `entregable1` aplicada (`backend/prisma/migrations/20261126032732_entregable1/`).
- Seed ejecutado: 8 tramos de tarifa y parámetros vigentes (10% / 10% / $15).
- `npm test`: 38 pruebas pasando. `npx prisma validate` sin errores. `npm run dev` responde en `/api/health`.

## 2. Archivos

Creados:
- backend/prisma/seed.js, backend/prisma/migrations/20261126032732_entregable1/migration.sql
- backend/src/configuracion.js
- backend/test/fixtures/parametros.js, backend/test/configuracion.test.js, backend/test/seed.test.js
- docs/bitacora-e1.md

Modificados:
- backend/src/calculos/tarifas.js, comisiones.js, pedido.js (sin valores de respaldo)
- backend/test/calculos/tarifas.test.js, comisiones.test.js, pedido.test.js
- backend/package.json (scripts `seed` y `test` limitado a `test/**/*.test.js`)
- backend/index.js (se quitó una línea suelta)

## 3. Decisiones tomadas

- Montos en centavos enteros en el código; `Decimal` en Prisma. Nunca floats.
- Cálculos como funciones puras en `backend/src/calculos/`; sin valores por defecto: tarifas, porcentajes y pago mínimo se pasan siempre como argumento.
- `cargarParametros(prisma)` en `backend/src/configuracion.js` lee la configuración vigente y lanza error si falta algo.
- Parámetros y tarifas con historial (`vigenteDesde` / `vigenteHasta`). Un cambio de parámetros cierra el registro vigente y crea uno nuevo.
- Seed repetible: no duplica tarifas ni parámetros vigentes. Las tarifas vigentes que no están en la propuesta solo se cierran con `npm run seed -- --cerrar-sobrantes`.
- Comisión de envío negativa permitida en el motor (la plataforma pone la diferencia si la tarifa es menor que el pago mínimo). La validación al guardar tarifas queda para E4.
- Usuario de base de datos `pedimo_user` con CREATEDB solo en desarrollo local (lo requiere la base sombra de `prisma migrate dev`).

## 4. Pendientes para E2 o posteriores

- Modo sin conexión: decidir IndexedDB (Dexie) y diseñar la cola de sincronización.
- Conflictos de edición entre repartidor y administrador: última modificación gana, registrando ambas versiones en Auditoría.
- Validación de tarifa mínima al guardar tarifas (E4).

## 5. Cómo retomar

```
cd backend && npm install
npx prisma validate
npm test            # 38 pruebas
npm run dev         # API en http://localhost:3000, revisar /api/health
npm run seed        # solo si falta configuración; es repetible

cd frontend && npm install
npm run dev         # Vite
```

# Bitácora — Entregable 2 (pantalla del repartidor)

## Backend (etapas 1 a 4)

- Migraciones `entregable2`, `clave_entrega` y `razon_cambio`.
- Archivos: backend/src/calculos/cierre.js, sincronizacion.js, app.js, entorno.js, middleware/identificarRepartidor.js, rutas/repartidor.js.
- La clave de entrega se valida solo en el servidor; se bloquea al tercer intento fallido.
- `npm test`: 108 pruebas (las de base usan `pedimo_test`).

## Etapa 5a: lógica sin conexión del frontend (sin pantallas)

Archivos:
- frontend/src/repartidor/: identidad.js, api.js, reglas.js (funciones puras), almacen.js (Dexie), sincronizador.js.
- frontend/test/repartidor/: 29 pruebas al cerrar 5a con `node --test` (`cd frontend && npm test`). Las 11 de almacen.js usan fake-indexeddb (devDependency).
- frontend/test/integracion/sincronizacion.integracion.test.js: integración contra el backend real (`cd frontend && npm run test:integracion`).
- frontend/vite.config.js (proxy de `/api` a `http://localhost:3000`), package.json (dexie y script `test`).
- backend/.env.example: el usuario de base es `pedimo_user`.

Decisiones:
- Primero se envía la cola, en orden y en lotes de 20; después se descargan los pedidos.
- Se sincroniza al abrir, al recuperar señal, al volver a la app, al registrar un cambio y cada minuto. Si falla, se reintenta a los 2, 4, 8… segundos (máximo 60).
- El estado que se muestra es el del servidor más los cambios por enviar.
- Todo RECHAZADO es definitivo, porque el servidor repite la respuesta para el mismo `idCambio`. Sale de la cola y su razón se guarda hasta que el repartidor la descarte. Corregir la clave crea un cambio nuevo.
- Un resultado ERROR (por ejemplo, pedido no encontrado) se queda en la cola, visible y sin reenviarse, hasta que el repartidor lo descarte.
- La clave de entrega se borra del teléfono al recibir respuesta y nunca llega a las pantallas. Mientras no hay señal, está guardada sin cifrar en IndexedDB.
- Cada cambio guarda su `repartidorId` y solo se envía con esa identidad.

Prueba de integración y arnés:
- Antes de arrancar nada, `urlBasePrueba()` exige que .env.test apunte a `pedimo_test` y se comprueba que los puertos 3100 y 5174 estén libres.
- Arranca el backend (3100) y Vite (5174), con máximo 15 segundos de espera cada uno. Si uno no responde, falla con su log, sin la cadena de conexión.
- Flujo: carga pedidos; RECOGIDO y ENTREGADO con clave correcta; ENTREGADO con clave incorrecta en un segundo pedido; reenvío del mismo `idCambio` sin duplicar.
- Al terminar, pase o falle, detiene los servidores, confirma los puertos libres y limpia las tablas de prueba.
- La prueba de lógica llama directo a 3100 con `VITE_API_URL` (api.js; vacía por defecto, mismo origen). Las de pantallas (5b) pasan por el proxy de Vite, que se apunta a 3100 con `PEDIMO_PROXY_API`.
- No correrla a la vez que `npm test` del backend: ambas limpian `pedimo_test`. Las migraciones de `pedimo_test` las aplica `npm test` del backend.

Pendientes:
- Antes del piloto: reemplazar `X-Repartidor-Id` por PIN o token por repartidor (frontend/src/repartidor/identidad.js y backend/src/middleware/identificarRepartidor.js).
- Antes del piloto: borrar el repartidor de prueba (id 2), que es solo para desarrollo.

## Etapa 5b: pantallas del repartidor

Bloque 1 (Dexie v2, rutas y configuración):
- almacen.js usa la versión 2 de Dexie, con la tabla `descartes`. Una prueba crea la base en versión 1 con cambios encolados, la abre en versión 2 y confirma que siguen ahí, en orden.
- Descartar un cambio con ERROR exige motivo. Se guarda con la fecha y el error del servidor, solo en el teléfono.
- frontend/src/rutas.js: navegación con hash, sin librería. Sin repartidor configurado, toda ruta lleva a configuración.
- frontend/src/pantallas/Configuracion.jsx: temporal; se reemplaza por PIN o token antes del piloto.
- App.jsx, App.css, index.css e index.html ya no usan la plantilla de Vite. Sus imágenes se borraron en el bloque 3.
- `npm test` en frontend: 33 pruebas.

Bloque 2 (Pedidos, Disponibles y Detalle):
- frontend/src/pantallas/: Pedidos.jsx, Disponibles.jsx, Detalle.jsx, FormularioMotivo.jsx (cancelar y descartar) y useAccion.js. Además, src/useRepartidor.js y src/formato.js (centavos enteros a pesos, sin decimales).
- api.js suma disponibles y tomar. Tomar necesita señal y no pasa por la cola; un 409 muestra el mensaje y no cambia nada en el teléfono.
- El campo de la clave no es controlado por React: se lee una vez al encolar y no llega al estado, al DOM, a la URL ni a localStorage.
- Los cambios con ERROR se muestran en Pedidos con su mensaje y solo salen con motivo. Los RECHAZADO muestran su razón hasta tocar "Entendido".
- Pruebas: 37 en `npm test`. `npm run test:integracion` suma 6 casos de pantallas en Edge contra el backend real: clave solo en la cola, 409 con dos activos, tomar y recoger, descarte, clave bloqueada y cancelar.
- El arnés pasó a test/integracion/arnes.js, compartido por las dos pruebas. test/integracion/navegador.js controla Edge o Chrome sin dependencias (otra ubicación: `PEDIMO_NAVEGADOR`).

Bloque 3 (Cierre, service worker y recorrido):
- frontend/src/pantallas/Cierre.jsx y src/cierre.js: efectivo, ganancias y total cobrado por separado, con los montos que calcula el servidor. Necesita señal. Se puede elegir otro día; por defecto, el del teléfono.
- El cierre avisa cuántos cambios por enviar o con ERROR no están incluidos. Si el efectivo sale negativo, muestra "La plataforma te debe X".
- frontend/public/sw.js: guarda index.html y sus archivos, nunca `/api`. Abre lo guardado y se actualiza en segundo plano, así que una versión nueva se ve la siguiente vez que se abre la app.
- src/registroServiceWorker.js lo registra solo en el build. Para probarlo: `npm run build` y `npm run preview`.
- El recorrido encontró un error ya corregido: con `Vary: Origin`, la app quedaba en blanco al recargar sin señal. sw.js busca en caché con `ignoreVary`.
- Se borraron hero.png, react.svg, vite.svg e icons.svg (sin referencias).
- test/integracion/recorrido.integracion.test.js: recorrido completo en Edge con el build, en 9 pasos. "Sin señal" es el navegador en offline y los servidores apagados.
- Pruebas: 41 en `npm test`, 21 en `npm run test:integracion` (contando los casos y las 3 pruebas que los agrupan) y 108 en el backend.

Pendiente de probar: un teléfono real. Fuera de localhost, el service worker necesita HTTPS.
