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

# Bitácora — Entregable 3 (pantalla del restaurante)

## 3a: registro de pedidos (backend)

- Migración `registro_restaurante`: `idRegistro` (opcional, único) y `pagadoAnticipado` (false por defecto) en Pedido. Aplicada en `pedimo_test` y en `pedimo`, donde también faltaban `clave_entrega` y `razon_cambio` (E2).
- backend/src/rutas/restaurante.js: `GET /menu`, `POST /pedidos`, `GET /pedidos?dia=` y `GET /pedidos/:id`. Los precios salen del menú y la comisión, del porcentaje pactado con el restaurante.
- backend/src/middleware/identificarRestaurante.js: encabezado `X-Restaurante-Id`, temporal y solo para desarrollo.
- backend/src/claveEntrega.js genera 4 dígitos al registrar. La clave solo sale en el detalle del restaurante dueño.
- Un `idRegistro` repetido devuelve el pedido guardado, sin crear otro.

## 3b: cancelación, ventas, corte y reclamos (backend)

- backend/src/estadosRestaurante.js: cancela solo desde PENDIENTE o ASIGNADO, con motivo, bloqueo de fila y Auditoría. El restaurante no puede devolver.
- backend/src/calculos/corte.js: solo ENTREGADO suma comisión. PENDIENTE, ASIGNADO y RECOGIDO van en "en curso"; CANCELADO y DEVUELTO, en "cancelados".
- backend/src/semana.js: semana de lunes a domingo en hora de México y plazo de pago el martes.
- Rutas: `POST /pedidos/:id/cancelar`, `GET /ventas?dia=`, `GET /corte?semana=` (lunes) y `GET /reclamos`.
- Si existe un Corte, se muestran sus montos guardados; si no, un estimado que no se guarda.
- `Corte.comisionTotal` (antes `montoTotal`) es la comisión antes de descuentos. E4 debe guardarla así. Se renombró solo en Prisma, con `@map("montoTotal")`: la columna no cambia y no hay migración.
- Un reclamo aprobado sin corte se descuenta en la semana en que se creó o, si ya tiene corte, en la siguiente sin corte. E4 debe usar la misma regla (`semanaDeDescuento`).
- Pruebas: 144 en el backend al cerrar 3b.

## 3c: pantallas del restaurante (frontend)

- Rutas en `#/restaurante/...`: pedidos, pedidos/:id, nuevo, ventas, reclamos y configuracion. Sin id guardado, todas abren la configuración, que es temporal.
- frontend/src/pantallas/restaurante/ (pantallas) y frontend/src/restaurante/ (identidad, api, registro, textos y useConsulta). App.jsx elige entre repartidor y restaurante según la ruta. Las pantallas y la cola del repartidor no cambiaron.
- Ruta nueva en el backend: `POST /pedidos/cotizar` calcula los montos sin guardar, con el mismo cálculo que el registro. El frontend no calcula montos.
- Nuevo pedido necesita señal y no usa cola. Si se pierde la respuesta al confirmar, solo deja repetir el mismo envío (mismo `idRegistro`), que no duplica.
- La clave solo aparece en el detalle y mientras el pedido está en curso.
- `pagadoAnticipado` no se puede marcar ni se muestra. Si un pedido ya lo tiene, el detalle solo avisa que la transferencia debe devolverse fuera del sistema.
- test/integracion/restaurante.integracion.test.js: recorrido en Edge, en 13 pasos, contra el backend real en `pedimo_test`.

## Cierre de E3: día del pedido

- Motivo: un pedido agregado a una semana que ya tiene corte guardado no se cobraría.
- Día futuro: 400. Hoy o ayer: se acepta siempre. Antes de ayer: solo si su semana (lunes a domingo) no tiene Corte; si lo tiene, 409 con el lunes de esa semana. Todo en hora de México.
- La decisión es una función pura, `razonDiaRechazado` en backend/src/semana.js, que recibe la fecha actual. Aplica igual en `POST /pedidos` y en `POST /pedidos/cotizar`, que ahora exige `dia`.
- Reintentar un `idRegistro` ya guardado devuelve el pedido aunque su semana ya tenga corte.
- Nuevo pedido muestra el mensaje del servidor y conserva lo escrito.
- Pruebas al cerrar E3: 153 en el backend; en el frontend, 48 en `npm test` y 35 en `npm run test:integracion`.

## Pendientes de E3

- E4: saldo a favor cuando los descuentos superan la comisión. Hoy se paga $0 y el saldo solo se muestra; falta definir si pasa al corte siguiente.
- E4: alta de restaurantes y menú. Mientras tanto, `node prisma/menuPrueba.js` (en backend/) crea "Taquería de prueba" con 5 productos; borrarla antes del piloto.
- E4: hoy y ayer se aceptan aunque su semana ya tenga corte (por ejemplo, el lunes se puede registrar un pedido del domingo). Para que esos pedidos se cobren, E4 debe generar el corte cuando termine el lunes o pasar al corte siguiente los entregados sin `corteId`.
- Antes del piloto: reemplazar `X-Restaurante-Id` por PIN o token (frontend/src/restaurante/identidad.js y backend/src/middleware/identificarRestaurante.js).
- Probar en un teléfono real.

# Bitácora — Entregable 4 (panel de administrador)

Estado: E4 cerrado en código el 6 de diciembre de 2026. Los pendientes antes del piloto están al final.

## 4a-1: altas, menú, tarifas y pedidos del día (backend)

- Sin migración. Rutas en backend/src/rutas/admin/ (`/api/admin`): restaurantes, repartidores, menú, tarifas, pedidos del día y desbloqueo de la clave. Cada cambio queda en Auditoría con usuario `administrador`.
- Acceso temporal: encabezado `X-Admin-Token` contra `PEDIMO_ADMIN_TOKEN` (mínimo 32 caracteres). Sin la variable o en producción, el panel queda cerrado.
- backend/src/entrada.js: validaciones que estaban en restaurante.js, ahora compartidas con el administrador.
- Tarifa mínima (backend/src/tarifaMinima.js): pesos enteros y que el 90% cubra el pago mínimo. Con 10% y $15 son $17. Se calcula con los parámetros vigentes.
- `PUT /tarifas` recibe la lista completa, cierra los tramos que cambian y crea los nuevos. `npm run seed` regresaría las tarifas a la propuesta: no correrlo después de editarlas.
- Un repartidor con pedidos activos no se puede suspender, porque ya no podría sincronizar. Un restaurante sí, y sus pedidos en curso continúan.
- La INE solo se muestra por sus últimos 4 caracteres y no va a Auditoría.
- Auditoría ya no guarda `claveEntrega` al tomar (repartidor.js) ni al recoger, entregar o cancelar (sincronizacion.js). En `pedimo` se quitó de los 6 registros que la tenían, con respaldo previo de la tabla fuera del repositorio.
- Pruebas: 175 en el backend (153 + 22) y 35 en `npm run test:integracion`.

Pendientes:
- Antes del piloto: editar los porcentajes generales y el pago mínimo (documento, sección 5.3). Al cambiarlos hay que revisar que las tarifas vigentes sigan cumpliendo la mínima.
- Antes del piloto: reemplazar `X-Admin-Token` por inicio de sesión.
- Cambiar el nombre de un producto también lo cambia en los pedidos anteriores: PedidoProducto guarda el precio, no el nombre.

## 4a-2: cortes y reclamos (backend)

- Migración `corte_saldo`: `Corte.saldoAnterior` e índice de `Pedido.corteId` (la columna ya existía desde E1). Aplicada en `pedimo_test` y en `pedimo`, que no tenía cortes.
- backend/src/cortes.js decide qué entra en cada semana. Lo usan el administrador y `GET /api/restaurante/corte`, para que el estimado y el corte guardado coincidan.
- Semana de cobro (`semanaDeCobro` en semana.js, reemplaza a `semanaDeDescuento`): la del día del pedido o de la creación del reclamo; si ya no es posterior al último corte, la siguiente a ese corte.
- Rutas en `/api/admin`: `GET /cortes?semana=`, `POST /cortes`, `POST /cortes/:id/pagar`, `GET` y `POST /reclamos`, `POST /reclamos/:id/aprobar` y `/rechazar`.
- El corte se genera desde el lunes a las 00:00 de México y en orden: con pendientes de una semana anterior responde 409 con esa semana. Una semana sin movimientos no crea corte ni estorba. Repetir la petición devuelve el guardado.
- A pagar = comisionTotal - descuentos - saldoAnterior, mínimo $0. En $0 queda PAGADO sin fecha de pago. El saldo a favor pasa al siguiente corte que se genere.
- Generar un corte, registrar y resolver un reclamo bloquean la fila del restaurante: lo simultáneo espera y no se duplica.
- Reclamos: solo de pedidos ENTREGADO, CANCELADO o DEVUELTO, uno abierto por pedido y, como máximo, comida más envío. Una decisión no se puede revertir.
- Pagar exige comprobante, que queda en Auditoría. No hay pagos parciales.
- Ventas.jsx muestra el saldo a favor del corte anterior.
- Pruebas: 194 en el backend; en el frontend, 48 en `npm test` y 35 en `npm run test:integracion`.

Con esto quedan resueltos los pendientes de E3 sobre saldo a favor y pedidos entregados después del corte.

## 4a-3: cuentas, entregas de efectivo y reportes (backend)

- Migración `entrega_id_registro`: `EntregaEfectivo.idRegistro` (opcional, único). Aplicada en `pedimo_test` y en `pedimo`, que no tenía entregas.
- backend/src/calculos/reporte.js (nuevo, funciones puras): `calcularCuentaRepartidor` y `calcularReporte`. Reutiliza cierre.js y corte.js, sin cambiarlos.
- `GET /api/admin/repartidores/:id/cuenta`: totales acumulados desde el alta y las últimas 50 entregas. Pendiente = comisión de envío de los ENTREGADO menos lo entregado. Capital usado = comida de los RECOGIDO.
- `POST /api/admin/repartidores/:id/entregas` (`idRegistro`, `montoCentavos`): repetir el `idRegistro` con el mismo repartidor y monto devuelve la entrega guardada. Si alguno no coincide, da 409. Más de lo pendiente también da 409.
- `GET /api/admin/reportes?desde=&hasta=`: ambos días incluidos, máximo 366. Ventas es solo la comida de los ENTREGADO, por día del pedido. Los reclamos aprobados cuentan por su día de creación en México, aunque se descuenten en un corte posterior.
- Utilidad = comisiones de restaurante + comisiones de envío - reclamos aprobados. No incluye gastos.
- Pruebas: 212 en el backend (194 + 18); en el frontend, 48 en `npm test` y 35 en `npm run test:integracion`, sin cambios.

Nota: el capital usado de la cuenta del repartidor es provisional hasta 3d, porque todavía incluye pedidos con `pagadoAnticipado`.

## 4b, bloque 1: pantallas del administrador (acceso, pedidos, restaurantes, repartidores y tarifas)

- Rutas en `#/admin/...`: pedidos, restaurantes, restaurantes/:id, repartidores, repartidores/:id y tarifas. Sin token, todas muestran el acceso. El backend no cambió.
- frontend/src/admin/ (sesion, api, montos y datos) y frontend/src/pantallas/admin/ (pantallas). Reutiliza useConsulta, EstadoConsulta, useAccion, FormularioMotivo, formato.js y textos.js sin cambiarlos.
- El token se valida contra el servidor antes de guardarlo, solo en sessionStorage. Se borra con Salir, con un 401 o al cerrar la pestaña. Edge puede recuperarlo si se reabre esa pestaña: lo seguro es Salir.
- La INE se ve solo con los últimos 4 caracteres, y al editar su campo empieza vacío. La clave de entrega y Auditoría no aparecen en ninguna pantalla.
- Los montos escritos se convierten a centavos con sus dígitos, sin floats. "12,5" se rechaza: la coma solo separa miles.
- Para usarlo en desarrollo hace falta `PEDIMO_ADMIN_TOKEN` en backend/.env (ver .env.example).
- El arnés de integración crea un token al azar para su backend. test/integracion/admin.integracion.test.js: 11 pasos en Edge, con 3100 y 5174 sobre `pedimo_test`. Al terminar deja las tarifas del documento.
- Pruebas del frontend: 61 en `npm test` y 47 en `npm run test:integracion`.

## 4b, bloque 2: cuenta y entregas, cortes, reclamos y reportes

- Rutas nuevas: `#/admin/cortes`, `reclamos` y `reportes`. La cuenta está en `repartidores/:id`. El backend no cambió.
- Entregas (src/admin/entregas.js): cada formulario genera su `idRegistro`. Si se pierde la respuesta, el envío queda anotado en sessionStorage y solo se puede repetir igual, aunque se recargue. Se borra cuando el servidor confirma o rechaza.
- La cuenta avisa que el capital usado es provisional hasta la etapa 3d.
- Cortes abre en la última semana terminada. Muestra el motivo del servidor cuando no se puede generar, y "Plazo vencido" si pasó el martes sin pago. El pago exige comprobante.
- Los reclamos se registran desde el pedido (entregado, cancelado o devuelto) y se aprueban o rechazan en Reclamos. Ninguna decisión se puede revertir.
- Reportes aclara que los reclamos cuentan por su día de creación, que las ventas son solo la comida y que la utilidad no incluye gastos.
- Recorrido completo en Edge sobre `pedimo_test`: 17 pasos en test/integracion/admin.integracion.test.js. Cada clic espera a que termine la consulta, y un fallo dice el paso y lo que había en pantalla. Para cortar una semana terminada, la prueba mueve en la base la fecha del reclamo a la semana pasada.
- Error corregido al cerrar: tras guardar, los botones seguían activos con los datos anteriores mientras recargaba. En Tarifas, editar en ese momento podía revertir lo recién guardado. Ahora toda acción del administrador se deshabilita mientras su consulta carga o si falló (ConConsulta.jsx, Boton.jsx y bloqueo.js; `useConsulta` suma `cargando`).
- Pruebas: 68 en `npm test` y 53 en `npm run test:integracion` del frontend; 212 en el backend.

## 3d: pago anticipado en el flujo del repartidor

- `pagadoAnticipado` cubre solo la comida: el repartidor no la paga al recoger ni la cobra al entregar. La tarifa, su ganancia y la comisión de envío no cambian.
- backend/src/rutas/repartidor.js: el total por cobrar es solo la tarifa, también en la sincronización y en el total cobrado del cierre. Los pedidos y los disponibles incluyen `pagadoAnticipado`.
- backend/src/rutas/admin/cuentas.js: esa comida no suma al capital usado, que deja de ser provisional.
- Detalle y Disponibles muestran $0.00 en "Pagas al restaurante" y avisan que la comida ya está pagada. Un pedido guardado en el teléfono sin el campo se trata como no pagado hasta sincronizar.
- Sin migración y sin cambios en backend/src/calculos/. La comisión del restaurante y los cortes siguen igual.
- Pruebas: 217 en el backend; en el frontend, 69 en `npm test` y 54 en `npm run test:integracion`.

## Autenticación: credenciales y sesiones

- Migración `20261206230000_credenciales_y_sesiones`: tablas `credenciales` y `sesiones`.
- Las llaves de `credenciales` usan ON DELETE RESTRICT: antes de borrar un repartidor o un restaurante hay que borrar su credencial. Al borrar la credencial se borran sus sesiones (CASCADE). Aplica también al borrar los datos de prueba de `pedimo`.

- Se retiraron los accesos temporales: `X-Repartidor-Id`, `X-Restaurante-Id`, `X-Admin-Token` y las variables `PEDIMO_ID_POR_ENCABEZADO` y `PEDIMO_ADMIN_TOKEN`. La única entrada es `Authorization: Bearer` con una sesión iniciada con PIN o contraseña. Las notas anteriores que los mencionan quedan como historial.
- Primer uso de una base: `npm run crear-admin` en backend/ y después "Generar PIN" en el detalle de cada repartidor y restaurante.

### Acceso único con teléfono

- Una sola pantalla para los tres roles: teléfono y PIN, o contraseña para el administrador. `POST /api/sesion` responde el rol y la app abre su inicio: `#/pedidos`, `#/restaurante/pedidos` o `#/admin/pedidos`.
- Migración `20261207000000_telefono_acceso`: `credenciales.telefonoAcceso`, único entre todos los roles. Es aparte del teléfono de contacto: editar los datos no cambia con qué teléfono se entra. Se asigna al generar el PIN.
- Las credenciales anteriores quedan sin teléfono. En cada base: `npm run crear-admin -- --cambiar` y después "Generar PIN" para cada repartidor y restaurante.
- Un teléfono abre una sola cuenta, y cada equipo usa una cuenta a la vez: la ruta de otro rol lleva al inicio propio.
- `POST /api/sesion` con rol e id queda solo para renovar con el PIN una sesión vencida. Se retiró `POST /api/sesion/admin`.

### Contraseña propia con enlace por WhatsApp

Reemplaza a "Generar PIN". Donde las notas anteriores dicen "Generar PIN", ahora es "Enviar enlace de acceso".

- El administrador genera un enlace en el detalle del repartidor o restaurante y lo envía desde su propio WhatsApp (`wa.me`, sin servicio externo ni costo). La persona lo abre y crea su contraseña. Como el enlace solo llega a ese número, el teléfono queda verificado.
- El enlace sirve una vez y vence en 48 horas. Generarlo anula de inmediato la contraseña y el enlace anteriores, y cierra las sesiones.
- Migración `20261207010000_activacion`: `credenciales.activacionHash` (SHA-256 del token) y `activacionVence`. Rutas: `POST /api/admin/{repartidores|restaurantes}/:id/activacion`, que sustituye a `/pin`, y `POST /api/sesion/activar`.
- Contraseña de 8 a 200 caracteres. Se rechazan las más comunes y el propio teléfono.
- Los PIN ya entregados siguen sirviendo hasta que se envíe un enlace a esa cuenta.
- Límite: el administrador podría abrir el enlace él mismo. Queda en Auditoría cuándo se generó y cuándo se creó la contraseña.

### Solicitudes de incorporación

- Formulario público `#/solicitud` (`POST /api/solicitudes`). No crea cuentas ni envía mensajes. Una pendiente por teléfono y tipo, y máximo 100 en total. La respuesta no revela si el teléfono ya tiene cuenta; el panel sí lo avisa, y esa solicitud no se puede aprobar.
- En el panel, "Solicitudes": aprobar crea la cuenta y su enlace en una sola operación; rechazar pide un motivo. La INE la captura el administrador al aprobar.
- Al rechazar, el panel ofrece enviar por WhatsApp el motivo y el enlace para mandar otra solicitud. Lo envía el administrador y Pedimo no puede saber si lo hizo: él lo confirma con "Ya lo envié" (queda en Auditoría y se puede desmarcar).
- Filtro "Rechazadas" (`GET /api/admin/solicitudes/rechazadas`, `POST /api/admin/solicitudes/:id/aviso`): motivo, fecha y si ya se avisó. Muestra una por teléfono y tipo, la última resuelta: si la siguiente se aprueba, sale; si se rechaza, cambia el motivo y vuelve a "Sin avisar". Se calcula al consultar; las solicitudes anteriores se conservan.
- Límite: si la persona vuelve a solicitar con otro teléfono, no se relaciona con su rechazo anterior, que sigue en la lista.
- Migración `20261207040000_aviso_rechazo`: `solicitudes.avisoRechazoEn`. Los rechazos anteriores quedan "Sin avisar".
- Migración `20261207020000_solicitudes`. Antes de borrar un repartidor o restaurante hay que borrar también su solicitud (ON DELETE RESTRICT).

### Solicitud con documentos y perfil

- La solicitud lleva fotos y datos completos. Repartidor: INE y, en motocicleta, licencia, póliza, placas y vencimientos. Negocio: giro, INE del responsable, 1 a 3 fotos y ubicación en el mapa. El servidor valida todo; el formulario revisa antes para no subir fotos en vano.
- Se pide fecha de nacimiento y no la edad. La póliza se pide por la decisión 18 del documento de requerimientos.
- Migración `20261207030000_perfiles_y_fotos`: tabla `fotos` y columnas nuevas, todas opcionales.
- Las fotos se guardan en PostgreSQL con AES-256-GCM y la clave `PEDIMO_CLAVE_FOTOS`. Sin ella el servidor no arranca; si se pierde o cambia, las fotos no se recuperan. Guardar una copia separada de los respaldos.
- Esto cambia la regla anterior de no conservar la INE: la clave de elector sigue solo como hash, pero la foto cifrada se conserva mientras la cuenta exista. Al rechazar se borran todas las fotos; al dar de baja, INE, licencia y póliza. Los respaldos anteriores las conservan, cifradas.
- Cada consulta de un documento en el panel queda en Auditoría ("DOCUMENTO CONSULTADO").
- El nombre en el encabezado abre un menú con "Mi perfil" y "Cerrar sesión". El perfil (`#/perfil` y `#/restaurante/perfil`, antes `configuracion`) se divide en secciones; mapa y fotos se descargan al abrir la suya.
- Al entrar por primera vez, el repartidor completa su perfil (rostro, vehículo y características). Antes no ve ni toma pedidos. No aplica a los repartidores anteriores ni a las altas manuales.
- Licencia o seguro vencidos después del alta se avisan en el detalle del repartidor, pero no lo bloquean.
- Puede unirse cualquier negocio, con la misma comisión. Solo cambiaron los textos: tablas, rutas y rol siguen como `restaurante`.
- Mapa con Leaflet y OpenStreetMap, sin llave. Necesita señal. "Usar mi ubicación" necesita HTTPS.

### Teléfono perdido o robado

1. En el panel, abrir el detalle del repartidor o restaurante, tocar "Enviar enlace de acceso" y generar el enlace. La contraseña anterior deja de servir y se cierran todas las sesiones de esa persona, en todos sus teléfonos.
2. No enviar el enlace mientras otra persona pueda leer ese WhatsApp. Esperar a que recupere su número o, si tiene uno nuevo, confirmar en persona que es suyo y generar otro enlace para ese número.
3. Si era de un repartidor, revisar con él sus pedidos activos: los cambios que no alcanzó a enviar se quedaron en ese teléfono.

Esto no borra el teléfono perdido: si la app tenía la sesión abierta, los pedidos ya descargados (nombre, teléfono y dirección del cliente) siguen a la vista ahí, aunque no puede recibir ni enviar nada.

Al cerrar la sesión de un repartidor, los pedidos se borran del teléfono si la cola está vacía. Si hay cambios por enviar o con error, pedidos y cola se conservan hasta que vuelva a entrar y sincronice.

## El negocio maneja su menú

- Sin migración. `GET` y `POST /api/restaurante/productos` y `PATCH /api/restaurante/productos/:id` (backend/src/rutas/menuRestaurante.js). Auditoría con usuario `restaurante:<id>`.
- Pantalla `#/restaurante/menu`, en la pestaña "Menú". Los productos no se borran: se desactivan y se pueden reactivar.
- El administrador solo ve el menú: se quitaron sus rutas y botones de alta y edición.
- Sigue pendiente guardar el nombre del producto en el pedido: si el negocio lo renombra, también cambia en los pedidos anteriores. Los montos no cambian.

## La clave de entrega llega solo al cliente

- Migración `20261207050000_mensajes_cliente`: `pedidos.tokenCliente` y la tabla `mensajes_cliente`. Operación, alta en Meta y plantillas: docs/whatsapp.md.
- `PEDIMO_WHATSAPP` sin definir deja todo como antes. Encendido, el negocio ve el estado del mensaje en lugar de la clave y puede reenviarlo o corregir el teléfono.
- El mensaje se guarda con el pedido y lo envía una cola dentro del servidor (backend/src/mensajes/): si Meta falla, el pedido se registra igual.
- El cliente abre `#/pedido/<token>` sin cuenta. El token se protege como la clave: no sale en Auditoría ni en ninguna respuesta.
- El administrador puede ver la clave con un motivo, que queda en Auditoría (`CLAVE_CONSULTADA`).
- El teléfono del cliente ahora debe tener 10 dígitos, en cualquier modo.

## INE con hash

- `repartidores.ine` se reemplaza por `ineHash` (único, HMAC-SHA256 con `PEDIMO_CLAVE_INE`) e `ineUltimos4`. Migración `20261206234000_ine_hash`.
- Se exige la clave de elector: 18 letras y números. Se pasa a mayúsculas antes de calcular el hash.
- Sin `PEDIMO_CLAVE_INE` (mínimo 32 caracteres) el servidor no arranca. Si se pierde o cambia, hay que volver a capturar todas las INE: guardar una copia fuera del equipo y separada de los respaldos.
- Las filas anteriores quedan con `ineHash` = `RECAPTURAR-<id>` hasta que el administrador vuelva a escribir su INE. Mientras tanto no se detecta si está repetida.

## Riesgos aceptados para el piloto

- Un teléfono perdido conserva los datos ya descargados (nombre, teléfono y dirección de los clientes de los pedidos activos, y los cambios por enviar con su clave de entrega). Generar un enlace de acceso nuevo le quita el acceso al servidor, pero no borra esos datos: siguen en el teléfono hasta cerrar la sesión ahí con la cola vacía o borrar los datos de la app.
- Para reducirlo, el repartidor debe tener bloqueo de pantalla y cerrar sesión al terminar el turno, con señal y sin cambios por enviar.

## Pendientes antes del piloto

- WhatsApp al cliente: crear la cuenta de Meta, aprobar las plantillas y probar un envío real. Solo se ha probado simulado (docs/whatsapp.md).
- Decidir si la comida pagada por anticipado genera comisión del restaurante. Hoy la genera igual que las demás.
- El pago anticipado solo se puede marcar por la API: la pantalla del restaurante no lo ofrece.
- Límite de intentos por IP en el inicio de sesión (`POST /api/sesion`). El bloqueo es por credencial: quien conozca el teléfono del administrador, o el teléfono o número de otra cuenta, puede impedir que entre con 5 fallos cada 15 minutos.
  - Decidir antes cómo se obtiene la IP detrás del proxy del hosting (`trust proxy` de Express). Sin configurarlo, todos comparten la IP del proxy y el límite los bloquearía juntos; si se confía de más en `X-Forwarded-For`, se puede falsificar para evadirlo.
- El mismo límite por IP en `POST /api/solicitudes`: hoy alguien puede llenar el tope de 100 pendientes y nadie más podría enviar. Con fotos, ese tope ocupa hasta 250 MB.
- Aviso de privacidad (`#/privacidad`): es un borrador. Falta la revisión del abogado y el nombre, domicilio y contacto del responsable. No recibir documentos reales antes.
- Decidir si se excluyen giros, como alcohol o medicamentos con receta. Hoy lo decide el administrador al aprobar.
- Cambiar de bicicleta a motocicleta, o renovar la foto de la licencia o la póliza, no se puede desde la app.
- Decidir cuánto tiempo se guardan las solicitudes rechazadas. Hoy no se borran: nombre, teléfono y motivo siguen a la vista en el panel.
- Editar los porcentajes generales y el pago mínimo (documento, sección 5.3).
- Probar en un teléfono real con HTTPS, que el service worker necesita. Incluye enviar un enlace de acceso por WhatsApp: con `localhost` no abre en otro teléfono.
- Borrar los datos de prueba de `pedimo`: restaurante 1 y repartidor 2, con sus pedidos.
- Eliminar el respaldo de Auditoría (`PediMo_respaldos`, fuera del repositorio): contiene claves de entrega y datos de clientes.
- Eliminar también los respaldos de `pedimo` anteriores a la migración de la INE, como `pedimo_antes_credenciales_20261206224758.dump` en `PediMo_respaldos`: contienen INE completas, datos de clientes y claves de entrega.
- Limpiar el WAL de PostgreSQL: borrar la columna `ine` y ejecutar VACUUM FULL no quita la INE del WAL ya escrito. Tras un CHECKPOINT, PostgreSQL recicla esos archivos poco a poco; revisar también si hay copias archivadas. No borrar archivos de `pg_wal` a mano.
