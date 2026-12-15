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

El envío público, el enlace al aprobar y el borrado de fotos al rechazar se reemplazaron: ver "Cuenta con teléfono verificado antes de la solicitud".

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
- Licencia o seguro vencidos después del alta se avisan en el detalle del repartidor. Desde el 13 de diciembre de 2026 también lo bloquean (docs/plan-validaciones.md).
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

## Soporte

- Migración `20261207211644_reportes_soporte`: tabla `reportes_soporte`, con un solo dueño (repartidor o negocio) y pedido opcional. No mueve dinero ni cambia pedidos: los descuentos siguen en reclamos.
- `GET` y `POST /soporte` en `/api/repartidor` y `/api/restaurante` (backend/src/rutas/soporte.js), y `GET /api/admin/soporte?estado=` y `POST /api/admin/soporte/:id/resolver`. Máximo 10 reportes abiertos por cuenta.
- Pantallas `#/soporte`, `#/restaurante/soporte` (con `/<pedido>` desde un pedido) y `#/admin/soporte`. El repartidor puede reportar con el perfil incompleto.
- WhatsApp y llamada también sin sesión: en la entrada, la solicitud y el enlace de acceso. El teléfono y el horario se definen al compilar (frontend/.env.example); sin teléfono no aparecen los botones.
- No hay notificaciones: el administrador se entera al abrir el panel o si la persona toca "Avisar por WhatsApp".
- Auditoría guarda que se resolvió, sin la descripción ni la respuesta.
- Fuera de esta versión: reportes de clientes, fotos, chat y envío sin señal.

## App de Android y web limitada

- Frontend dentro de Capacitor 9 (frontend/android, `com.pedimo.app`), para los tres roles. Guía: docs/app-android.md.
- Migración `20261207214713_origen_sesion`: `sesiones.origen` (WEB o APP). Las sesiones anteriores quedan como WEB.
- Con `PEDIMO_SOLO_APP=si`, ver disponibles, tomar y activarse responden 403 a una sesión web. Terminar pedidos, el cierre, el perfil y soporte siguen en la web. Está apagado por defecto.
- `GET /api/app`, sin sesión: si la web está limitada y la versión mínima de la app.
- Los enlaces que el administrador envía desde la app usan `VITE_URL_WEB`: dentro de ella la página vive en `https://localhost`.
- Probado en un emulador con Android 17: los tres roles, tomar un pedido, marcar sin señal, cerrar la app y sincronizar al volver, botón Atrás, llamadas, galería y cámara.
- `npm audit` avisa de `tar`, que solo usa la herramienta de compilación de Capacitor. No va dentro de la app.
- Fuera de esta versión: iPhone y Play Integrity.

## Avisos de pedido nuevo

- Firebase Cloud Messaging, sin librería en el servidor (backend/src/avisos/). Se configuran con `PEDIMO_FIREBASE_CLAVE`; sin ella no hay avisos. Guía: docs/app-android.md.
- Migración `20261207233204_token_push`: `sesiones.tokenPush`, único. Se guarda con `POST /api/repartidor/push`, solo desde la app, y se borra al cerrar la sesión o cuando Firebase dice que ya no sirve.
- El permiso se pide al activarse por primera vez. Antes de eso el teléfono no se registra en Firebase.
- Se envían después de responder al negocio y no se reintentan. No llevan datos del cliente.
- Probados con envíos reales en un emulador: con la app abierta, con la app cerrada, al tocar el aviso y después de cerrar sesión.

## INE con hash

- `repartidores.ine` se reemplaza por `ineHash` (único, HMAC-SHA256 con `PEDIMO_CLAVE_INE`) e `ineUltimos4`. Migración `20261206234000_ine_hash`.
- Se exige la clave de elector: 18 letras y números. Se pasa a mayúsculas antes de calcular el hash.
- Sin `PEDIMO_CLAVE_INE` (mínimo 32 caracteres) el servidor no arranca. Si se pierde o cambia, hay que volver a capturar todas las INE: guardar una copia fuera del equipo y separada de los respaldos.
- Las filas anteriores quedan con `ineHash` = `RECAPTURAR-<id>` hasta que el administrador vuelva a escribir su INE. Mientras tanto no se detecta si está repetida.

## Riesgos aceptados para el piloto

- Un teléfono perdido conserva los datos ya descargados (nombre, teléfono y dirección de los clientes de los pedidos activos, y los cambios por enviar con su clave de entrega). Generar un enlace de acceso nuevo le quita el acceso al servidor, pero no borra esos datos: siguen en el teléfono hasta cerrar la sesión ahí con la cola vacía o borrar los datos de la app.
- Para reducirlo, el repartidor debe tener bloqueo de pantalla y cerrar sesión al terminar el turno, con señal y sin cambios por enviar.

## Pedidos en tiempo real

- `GET /api/{restaurante,repartidor,admin}/eventos` y `GET /api/cliente/pedidos/:token/eventos` dejan la respuesta abierta (SSE) y avisan cuando cambia un pedido. El aviso no lleva datos: la pantalla repite su consulta. Código: `tiempoReal.js` en backend/src y frontend/src.
- Una ruta nueva que cambie un pedido debe llamar a `tiempoReal.avisarPedido` después de confirmar la transacción.
- Solo funciona con la pantalla a la vista. Las conexiones viven en memoria: con más de un proceso de Node, los avisos no llegarían a todos.

## Cuenta con teléfono verificado antes de la solicitud

- Quien quiere unirse escribe su teléfono en `#/registro`, recibe un código por WhatsApp y crea su contraseña. Con esa cuenta, de rol `SOLICITANTE`, llena la solicitud en `#/solicitud` y ve cómo va.
- Migración `20261208170654_cuenta_solicitante`: rol `SOLICITANTE`, `solicitudes.credencialId` y la tabla `verificaciones_telefono`.
- `POST /api/registro/codigo`, `/verificar` y `/cuenta` (backend/src/verificacion.js). Límites y plantilla: docs/whatsapp.md. Con `PEDIMO_WHATSAPP` apagado el registro está cerrado; `GET /api/app` lo dice en `registroAbierto`.
- Pedir el código responde igual si el teléfono ya tiene cuenta. Solo quien escribe el código correcto se entera.
- `POST /api/solicitudes` y `GET /api/solicitudes/mia` piden sesión de solicitante. Una pendiente por cuenta; en revisión no se edita.
- Al aprobar, la misma cuenta pasa a repartidor o negocio con su teléfono y contraseña, y se cierran sus sesiones: al volver a entrar ve sus pantallas. Ya no hace falta el enlace de acceso, que sigue para altas manuales y contraseñas olvidadas de cuentas aprobadas.
- Al rechazar, la persona entra, ve el motivo y corrige sin capturar todo otra vez. Reenviar crea otra solicitud, y las fotos que no cambió pasan a ella. El servidor nunca le devuelve las imágenes, solo cuáles tiene.
- Las fotos de una rechazada se borran a los 30 días (backend/src/limpieza.js, al arrancar y cada 6 horas). El aviso de privacidad ya lo dice.
- Un solicitante que olvidó su contraseña repite el registro: crea otra y conserva su información.
- Las solicitudes anteriores no tienen cuenta ni teléfono verificado: solo se pueden rechazar.
- Al guardar un teléfono se rechazan los que empiezan con 0 o repiten un solo dígito. Para entrar no se revisa, por las cuentas que ya existan.
- Límite: el administrador no puede dar de alta a mano, con el mismo teléfono, a quien ya se registró. Debe enviar su solicitud.

## Seguimiento del pedido y ubicación del repartidor

- El cliente ve etapas: esperando pago o confirmación, "En preparación · listo ~hh:mm" (hasta `listoEstimado`), buscando repartidor, en camino, "Ya casi llega" (≤ 300 m, `backend/src/calculos/llegada.js`) y entregado. Lógica en `frontend/src/etapas.js`; barra en `componentes/PasosPedido.jsx`.
- El repartidor manda su ubicación (`POST /api/repartidor/ubicacion`) solo con un pedido RECOGIDO, cada 15 s, con la app abierta (`frontend/src/repartidor/ubicacion.js`). Sin RECOGIDO el servidor responde 409 y el teléfono espera 1 min.
- Se guarda solo el último punto, en memoria (`backend/src/ubicaciones.js`): sin tabla ni historial. Vence a los 2 min y se borra al entregar o cancelar. Como `tiempoReal.js`, requiere un solo proceso de Node.
- Mapa en vivo solo para el cliente con cuenta: `GET /api/cliente/cuenta/pedidos/:id/ubicacion` y `pantallas/SeguimientoPedido.jsx`. El enlace de WhatsApp se puede reenviar: solo recibe `porLlegar`, nunca coordenadas.
- Aviso SSE `ubicacion` en el canal `pedido:<id>`; las pantallas del cliente vuelven a consultar.
- Avisos push al cliente de la app (`backend/src/avisos/avisarCliente.js`): negocio aceptó o rechazó, repartidor asignado, en camino, ya casi llega (una vez por pedido) y entregado o cancelado. Sin datos personales: salen en la pantalla bloqueada.
- WhatsApp al cliente: solo en los pedidos que registra el negocio. Ese cliente no tiene la app y por ahí recibe su clave de entrega. Los pedidos de la app nunca mandan WhatsApp.

## Pantallas del cliente y tienda del negocio

- Sin sesión, la app abre el catálogo (`#/c/inicio`). Repartidores, negocios y administrador entran por `#/entrar`. Con una sesión de trabajo guardada, `#/` abre lo suyo, como antes.
- La cuenta de cliente es aparte aunque use el mismo teléfono: se guarda como `cliente` y sus pantallas viven en `#/c/…` (frontend/src/pantallas/cliente/). El servidor arma los enlaces `#/c/pedido/ID` y `#/c/pago-simulado/ID`.
- El catálogo y el carrito sirven sin cuenta. El carrito es de un solo negocio y vive en el teléfono; el total siempre lo da `/cotizar`.
- Si se pierde la respuesta al pedir, solo se puede repetir el mismo envío: lleva el mismo `idRegistro` y no se duplica.
- Negocio: `#/restaurante/tienda` (aparecer en la app, abrir y cerrar, categoría, horario, portada y logo), fotos y secciones del menú, y aceptar o rechazar en el detalle del pedido. Para aparecer en la app necesita su ubicación, que marca el administrador.
- Repartidor: en un pedido con tarjeta no paga ni cobra nada (`pagoAlRestaurante` en frontend/src/repartidor/reglas.js).
- Pago con tarjeta (backend/src/pagos/index.js): un rechazo no cierra el cobro, el cliente puede intentar con otra tarjeta y volver a abrir el pago desde el pedido (`POST /api/cliente/cuenta/pedidos/ID/pago`). Si se cobra dos veces, se devuelve el segundo cobro.
- Se devuelve el pago si cancela el cliente, el negocio o el repartidor, y si el negocio rechaza o no responde. Lo que no se pudo devolver se reintenta cada 10 minutos y al arrancar el servidor; el administrador lo ve en Pedidos.
- Corte con tarjeta: el negocio y el administrador ven los productos que cobró Pedimo y quién le paga a quién. Reportes muestra la comisión del procesador.
- Prueba de punta a punta con tres navegadores: frontend/test/integracion/cliente.integracion.test.js.
- Fuera de esta versión: avisos push al cliente y al negocio, soporte con reportes del cliente y calificaciones.

## Tarjeta: pago al repartidor y cancelaciones

Decidido con David el 12 de diciembre de 2026.

- Pago al repartidor: corte el domingo y pago a más tardar el martes, por transferencia. Se paga el neto: lo que Pedimo le debe por envíos con tarjeta menos la comisión de sus envíos en efectivo. El administrador también puede pagarle antes, sin pasar de lo que se le debe.
- Los pagos se guardan en `pagos_repartidores` con su folio. El saldo nunca se guarda: se calcula con pedidos, entregas, pagos y descuentos (backend/src/cuentaRepartidor.js). El administrador ve a quién le debe en Cortes y paga desde la cuenta del repartidor; el repartidor lo ve en Cierre.
- Pedido con tarjeta cancelado después de recogido: el negocio siempre lo cobra en su corte, menos su comisión. El pago del cliente queda retenido (`porResolver`) hasta que el administrador elige la causa en Pedidos, y ya no se puede cambiar:
  - Cliente: no se le devuelve y el repartidor cobra su envío. Cuenta como venta.
  - Repartidor: se le devuelve al cliente y al repartidor se le descuenta lo que Pedimo paga al negocio ($270 en el ejemplo de $300).
  - Sin responsable: se le devuelve al cliente y lo absorbe Pedimo. Sale en Reportes como pérdida.
- Si se cancela antes de recoger, la devolución sigue siendo automática. En efectivo no cambia nada.

## Protección del efectivo (modelo de negocio, fase 1)

Aprobado por David el 12 de diciembre de 2026. La comparación con Uber Eats, DiDi Food y Rappi está en docs/modelo-negocio.md.

- Migración `impago_y_cliente_nuevo`: `pedidos.impago`, `parametros.pedidosParaConfianza` y `parametros.topeEfectivoNuevo`.
- Impago: el repartidor toca "El cliente no pagó" en un pedido en efectivo ya recogido. Viaja en la cola como `causa: "IMPAGO"`; sin ese campo se cancela como antes. El pedido queda marcado y la cuenta, bloqueada. Solo alcanza a cuentas de la app: un pedido por teléfono se marca, pero no hay cuenta que bloquear.
- El administrador desbloquea en `#/admin/clientes`, con motivo. El pedido conserva su marca.
- Capital: al tomar se suman los productos en efectivo que ya lleva (`backend/src/calculos/capital.js`). Disponibles muestra el pedido sin dejar tomarlo, y no se le avisa de los que no le alcanzan. Con $500 no puede llevar dos pedidos de $300: se sube su capital en su ficha.
- Si ningún repartidor activo tiene capital para un pedido, la app no lo acepta en efectivo. Los que registra el negocio sí se guardan y pueden quedarse sin repartidor.
- Cliente nuevo: `/cotizar` responde `motivoSinEfectivo`, y al pedir se revisa otra vez con la fila del cliente bloqueada.
- Reglas editables en `#/admin/reglas`, con historial. Volver a correr la semilla ya no borra lo que cambió el administrador.
- Mandados (fase 4): David los descartó el 12 de diciembre de 2026. No se programan.

## Cuota de servicio, propina y pedido mínimo (modelo de negocio, fase 2)

- Migración `cuota_propina_minimo`: `pedidos.cuotaServicio`, `pedidos.propina`, `parametros.cuotaServicio` y `restaurantes.pedidoMinimo`. Los pedidos anteriores quedan en 0 y conservan su total.
- El total del cliente se define en un solo lugar: `totalCliente` en backend/src/calculos/montosPedido.js. Lo usan el cobro con tarjeta, el cierre, la cuenta, los reportes y las devoluciones.
- Ejemplo: $240 en productos a 2 km, cuota de $5 y propina de $10. El cliente paga $285, el repartidor gana $37, el negocio recibe $216 y Pedimo $32.
- En efectivo el repartidor entrega a Pedimo la comisión de envío y la cuota ($8 en el ejemplo). Con tarjeta, Pedimo le debe envío y propina ($37).
- Cancelado ya recogido y con tarjeta: por causa del cliente no se devuelve nada y el repartidor cobra envío y propina. En las otras causas se devuelve todo, también cuota y propina.
- La app manda el total que vio el cliente. Si cambió, el servidor responde 409 con el nuevo y no crea el pedido. Las versiones anteriores no lo mandan y siguen funcionando.
- La propina no viene premarcada y va de $0 a $200. El repartidor la ve antes de tomar el pedido.
- El descuento máximo de un reclamo sigue siendo productos más envío: la cuota y la propina no son del negocio.

## Promociones del negocio (modelo de negocio, fase 3)

- Migración `promociones`: tabla `promociones` con sus productos y `pedido_productos.precioLista`. Los pedidos anteriores no cambian.
- El negocio las administra en `#/restaurante/promociones`, desde Menú: porcentaje de 5 a 70, fechas y todo el menú o productos elegidos. Duran días completos, con horario de México. Máximo 20 activas. No se borran: se pausan.
- El descuento se calcula por pieza en backend/src/calculos/promocion.js, y lo usan el catálogo y el pedido. Si un producto tiene varias, se aplica la mayor.
- El pedido guarda el precio rebajado en `precioUnitario` y el original en `precioLista`, que queda vacío si no hubo promoción. Por eso cortes, cierres y reportes no cambiaron: $300 con 20% son $240 y $24 de comisión.
- Si la promoción termina o se pausa mientras el cliente confirma, el servidor responde 409 con el total nuevo.
- El pedido mínimo cuenta los productos sin descuento. El capital del repartidor y el tope de cliente nuevo usan el precio rebajado, que es lo que se paga.
- Los pedidos que registra el negocio no llevan promoción.
- Fuera de esta versión: 2x1, envío gratis y cupones pagados por Pedimo.

## Pedidos que nadie acepta

Pedido por David el 12 de diciembre de 2026, después de comparar con Rappi, Uber Eats y DiDi Food (docs/modelo-negocio.md).

- Migración `pedidos_sin_tomar`: `pedidos.avisoRepartidorEn`, `parametros.minutosSinRepartidor` (20) y `restaurantes.cerradoSinRespuestaEn`.
- El negocio no responde: se rechaza a los 10 minutos, como antes. Con 2 seguidos, su tienda se cierra en la app hasta que la abra en Tienda. Un pedido que sí respondió reinicia la cuenta; los que canceló el cliente no cuentan.
- Ningún repartidor lo toma: a los 5 minutos se avisa una sola vez a los repartidores disponibles, al negocio (que espere para prepararlo) y al cliente. El administrador lo ve en "Necesitan tu atención".
- A los 20 minutos desde que el negocio aceptó, el de la app se cancela. Nadie cobra nada y, con tarjeta, se devuelve todo. Si el negocio ya lo preparó, él absorbe los productos.
- El que registra el negocio se avisa igual, pero no se cancela solo: el negocio trata con su cliente y puede cancelarlo.
- Se descartó asignarlo a la fuerza al repartidor con menos pedidos, como pedía el documento. En DiDi Food el repartidor puede rechazar.
- Todo corre cada minuto en backend/src/vencimientos.js.
- Soltar (migración `pedido_soltado`): antes de recoger, el repartidor toca "No puedo llevarlo" y escribe por qué. El pedido vuelve a PENDIENTE, se avisa a los demás repartidores, al negocio y al cliente, y los plazos cuentan desde `pedidos.soltadoEn`. El motivo queda en Auditoría. Viaja en la cola sin conexión: sin señal, los demás lo ven hasta que el teléfono se conecta.
- "Cancelar pedido" sigue igual y es para cuando el negocio está cerrado o no tiene el pedido.

## Opciones por producto y combos

Fase 1 de las funciones del cliente (docs/comparacion-funciones.md), 12 de diciembre de 2026.

- Migración `opciones_producto`: `grupos_opciones`, `opciones_producto` y `pedido_producto_opciones`. No se borran: se desactivan. El pedido guarda copia de nombre y precio.
- `PUT /api/restaurante/productos/:id/opciones` recibe la lista completa; lo que falte se desactiva.
- El precio del renglón ya incluye los extras, así que comisión, corte, capital y pedido mínimo no cambiaron. La promoción descuenta solo el precio base.
- El mismo producto con otras opciones es otro renglón, en el carrito y en el pedido.
- Combos: un producto normal en la sección Combos, con un grupo para lo que se elige. Sin código propio.
- Límite: los pedidos por teléfono que registra el negocio siguen sin opciones.

## Volver a pedir, ordenar e iPhone

Fase 2 de las funciones del cliente, 12 de diciembre de 2026. Solo frontend: sin migración ni rutas nuevas.

- Volver a pedir (`cliente/volverAPedir.js`): en los pedidos terminados. Cruza el pedido con el menú de hoy y llena el carrito con cantidades, notas y opciones, a los precios de hoy. Si ya había un carrito, pide confirmar. Avisa qué no se agregó, si cambió un precio y si el negocio está cerrado.
- Ordenar (`cliente/orden.js`): por nombre o más rápidos, con los abiertos siempre primero. Se recuerda mientras la pestaña siga abierta. "Mejor calificados" llega con las calificaciones.
- iPhone (`instalar.js`): guía para agregar la web a la pantalla de inicio. Sale solo en iPhone y iPad, hasta que se cierra. Falta probarla en un iPhone real.

## Reportes del cliente y calificaciones

Fase 3 de las funciones del cliente, 12 de diciembre de 2026.

- Migración `reportes_cliente_calificaciones`: tabla `calificaciones`, `reportes_soporte.clienteId`, `fotos.reporteId`, `pedidos.entregadoEn` y categorías nuevas. Los CHECK de dueño único aceptan al cliente y al reporte.
- Reportes: `GET` y `POST /api/cliente/cuenta/soporte`, siempre desde un pedido propio y con hasta 3 fotos, cifradas como las demás. Los ve el administrador en Soporte; al resolver, avisa al teléfono del cliente sin decir el contenido. No mueve dinero.
- Las fotos se borran 30 días después de resolver el reporte (backend/src/limpieza.js). El texto se conserva.
- Calificaciones: `POST /api/cliente/cuenta/pedidos/:id/calificacion`, de 1 a 5 para el negocio y la entrega, con comentario opcional. Una por pedido, hasta 7 días después y sin editar.
- El catálogo muestra el promedio del negocio desde 5 calificaciones y se puede ordenar por "Mejor calificados". El administrador ve todo en el detalle del negocio y del repartidor. Ellos no ven sus calificaciones.

## Chat del cliente con su repartidor

Fase 4 de las funciones del cliente, 13 de diciembre de 2026.

- Migración `chat_repartidor`: tabla `mensajes_chat`. Cada mensaje guarda quién llevaba el pedido, y siempre se filtra por ese repartidor: si lo suelta, el siguiente empieza con el chat vacío, también para el cliente.
- `GET` y `POST …/pedidos/:id/chat` y `POST …/chat/leido`, en las rutas del cliente y del repartidor (backend/src/rutas/chat.js). Solo pedidos de la app en ASIGNADO o RECOGIDO. Hasta 500 caracteres por mensaje y 200 mensajes por pedido.
- Si el cliente escribe su clave de entrega, el mensaje no se envía: con ella el repartidor podría marcar la entrega antes de llegar. Al repartidor no se le revisa, para que no pueda probar claves.
- Sin señal, lo escrito se queda en la pantalla y se reintenta a mano sin duplicarse. No entra a la cola sin conexión: un mensaje que llega una hora después confunde.
- El administrador lo lee en Soporte solo si alguien reportó el pedido, y cada consulta queda en Auditoría. Se borra a los 30 días de escrito.
- El aviso push dice "Tienes un mensaje", sin el texto. El repartidor ve en su lista cuántos le faltan por leer, porque con la app abierta el aviso no suena.
- Avisos corregidos: cada uno lleva su etiqueta y la pantalla que abre. Antes todos se tapaban entre sí y abrían Disponibles, también los del cliente.
- Además, la app nunca registraba el teléfono del cliente, así que ninguno de sus avisos le llegaba. Ahora se registra al abrir un pedido en curso.

## Entrega prioritaria y cupones

Fase 5 de las funciones del cliente, 13 de diciembre de 2026.

- Migración `prioridad_cupones`: tabla `cupones`, `pedidos.cargoPrioridad`, `pedidos.descuentoCupon`, `pedidos.cuponId` y `parametros.cargoPrioridad` ($10). Un CHECK los limita a pedidos de la app.
- Ejemplo: $240 en productos a 2 km, cuota de $5, propina de $10, prioridad de $10 y cupón de $50. El cliente paga $245, el repartidor gana $47 y el negocio recibe $216. Pedimo pierde $18: ganaba $32 y pagó $50.
- En efectivo el repartidor cobra $50 menos, y Pedimo le abona $42 en su cuenta (comisión de $3 y cuota de $5, menos el cupón). Con tarjeta le debe sus $47 y el cupón no lo toca. Su capital se calcula igual que antes.
- El cupón cubre como máximo productos y envío (backend/src/calculos/cupon.js). Su mínimo cuenta los productos sin el descuento de la promoción, y se puede usar junto con ella.
- Los usos se cuentan con la fila del cupón bloqueada: dos clientes a la vez no comparten el último. El cancelado o rechazado lo devuelve, salvo el de tarjeta que se cobró por causa del cliente o que falta resolver.
- El administrador los crea en Cupones, con usos en total obligatorios, y ve lo más que pueden costar. Después solo cambia fecha final, mínimo y usos, o lo pausa.
- Si el cupón cubre todo, se pide en efectivo: no se puede cobrar $0 con tarjeta.
- Avisos corregidos: la app del negocio nunca registraba su teléfono, así que "Pedido por aceptar" no le llegaba. Ahora se registra al entrar. Falta probarlo en un teléfono real.

## Pedidos programados para el mismo día

Fase 6 de las funciones del cliente, 13 de diciembre de 2026. David decidió que sea solo para hoy: no se puede programar para el día siguiente.

- Migración `pedidos_programados`: `pedidos.programadoPara` y `pedidos.ofrecidoEn`. Un CHECK los limita a pedidos de la app. El día del pedido es el mismo, así que ventas y cortes no cambian.
- Horas cada 30 minutos, desde una hora después de pedir y de que el negocio abre, hasta que cierra. Si el negocio tarda más de 45 minutos en preparar, la anticipación es su preparación más 15 minutos. Las calcula el servidor (`horasParaProgramar` en backend/src/horario.js).
- No se puede si el negocio apagó su tienda, no tiene horario o hoy ya no alcanza. Uno que cierra pasada la medianoche solo ofrece horas hasta las 23:30.
- El negocio responde en cuanto llega, sin elegir minutos: debe tenerlo listo 15 minutos antes de la entrega. Si estaba cerrado, su plazo cuenta desde que abre.
- Se ofrece a los repartidores 45 minutos antes (backend/src/programados.js); lo hace el ciclo de cada minuto. Hasta entonces no lo ven ni lo pueden tomar, y los plazos de 5 y 20 minutos no corren.
- El cliente lo cancela gratis hasta que se ofrece, aunque el negocio ya lo haya aceptado. Al negocio se le avisa.
- El precio, la promoción y el cupón son los del momento de pedir.

## Recoger en el local y lo recibe otra persona

Fase 7 y última de las funciones del cliente, 13 de diciembre de 2026. Las dos exigen tarjeta: no se ven mientras Mercado Pago esté apagado. Se prueban con `PEDIMO_PAGOS=simulado`.

- Migración `recoger_y_receptor`: `pedidos.tipoEntrega` (ENVIO o RECOGER), `pedidos.listoEn`, `pedidos.receptorNombre`, `pedidos.receptorTelefono` y `restaurantes.aceptaRecoger`, apagado por defecto. Los CHECK impiden uno de recoger en efectivo, con repartidor o con cargos de envío.
- Recoger: el pedido va de PENDIENTE a ENTREGADO (backend/src/recoger.js). No sale en Disponibles, no se avisa a los repartidores ni se cancela por falta de uno.
- Ejemplo: $300 en productos. El cliente paga $305, el negocio recibe $270 en su corte y Pedimo gana $35, menos la comisión de la tarjeta.
- El negocio avisa que está listo y lo entrega con la clave del cliente. Comparte los 3 intentos del repartidor y el desbloqueo del administrador.
- Si nadie pasa en 60 minutos desde que está listo, el negocio lo reporta. El administrador elige: causa del cliente (no se le devuelve y Pedimo conserva $35) o causa sin aclarar (se devuelven $305 y Pedimo absorbe $270). El negocio cobra en los dos casos; si la culpa fue suya, se le registra un reclamo.
- No se puede programar la hora de recoger: es lo antes posible, con el negocio abierto.
- Otra persona: el repartidor ve el nombre y el teléfono de quien recibe después de tomar el pedido. El negocio no los ve. El cliente conserva la clave, y la pantalla le recuerda compartirla.

## Validaciones, identidad y funciones que faltaban

Cuatro fases, 13 de diciembre de 2026. Reglas, archivos y pendientes externos en docs/plan-validaciones.md.

- Migraciones `validaciones_pedidos_documentos`, `eliminar_cuenta`, `productos_restringidos_selfie` y `favoritos_existencias_agotados`. Solo agregan.
- Al quitar lo agotado, los montos del pedido se guardan ya sin eso y `pedidos.quitados` conserva qué se quitó. Lo que toca de la tarjeta va en `pagos.quitado`, aparte de `montoDevuelto`: una cancelación o un reembolso posteriores suman las dos y no devuelven de más.
- Las devoluciones parciales de un mismo pago van una por una, en memoria: otro motivo para usar un solo proceso de Node.

## Pendientes antes del piloto

- **Antes de encender Mercado Pago:** que los repartidores acepten por escrito el descuento de productos por una falla suya, y que un abogado revise ese texto y el aviso de no devolución que ve el cliente al pagar con tarjeta. Mientras no esté, usar "Accidente o causa sin aclarar" en lugar de "Falla del repartidor".
- Probar con una cuenta de prueba de Mercado Pago: pago, rechazo, otra tarjeta y devolución. Hasta ahora solo se ha probado simulado.
- Al encender Mercado Pago se puede recoger en el local y pedir para otra persona: que el abogado revise también el aviso de no devolución a quien no pasa por su pedido, y el uso de los datos de quien recibe.

- Tiempo real: en el hosting, usar un solo proceso de Node y comprobar que el proxy no retiene la respuesta ni corta conexiones con menos de 25 s de inactividad. Probarlo también en la app de Android.
- Avisos: copiar la clave de Firebase al servidor publicado y probarlos en los teléfonos de los repartidores, sobre todo Xiaomi, Huawei y Oppo.
- App de Android: publicar con HTTPS, crear y respaldar la llave de firma, y probar en un teléfono real (docs/app-android.md).
- Soporte: definir el teléfono y el horario en `frontend/.env` y volver a compilar. Decidir cuánto tiempo se guardan los reportes.
- WhatsApp: crear la cuenta de Meta, aprobar las tres plantillas y probar un envío real de cada una. Sin esto nadie puede registrarse. Solo se ha probado simulado (docs/whatsapp.md).
- Decidir si la comida pagada por anticipado genera comisión del restaurante. Hoy la genera igual que las demás.
- El pago anticipado solo se puede marcar por la API: la pantalla del restaurante no lo ofrece.
- Seguimiento: enviar la ubicación con la pantalla apagada requiere un servicio en primer plano en Android (plugin de Capacitor); hoy solo con la app abierta.
- Límite por IP al entrar y al pedir códigos: hecho. Falta poner en `PEDIMO_PROXIES` cuántos proxies hay en el hosting. Con menos de los reales, todos comparten un solo límite; con más, se puede falsificar la IP para evadirlo.
  - Desde el 14 de diciembre de 2026, 5 fallos bloquean la cuenta 15 minutos solo para esa conexión; para todas, a los 20. Desde 4 conexiones todavía se puede impedir que alguien entre.
  - Códigos de WhatsApp: 30 al día por conexión, además de 10 por hora. El máximo de 100 al día para todos se agota con 4 conexiones.
- Textos y fechas: un emoji partido al recortar, un año fuera de 1000 a 2199, un id mayor al máximo o una dirección mal escrita ya no dan error 500 (`backend/src/entrada.js`, `sincronizacion.js`, `app.js`). Un texto nuevo se lee con `leerTexto` y una fecha con `leerDia`.
- Dependencias: `overrides` en los dos `package.json` para las versiones corregidas de `effect`, `deepmerge-ts` y `tar`. Quitarlos cuando Prisma y Capacitor ya las pidan.
- Firebase: limitar en Google Cloud la clave de `google-services.json` a `com.pedimo.app`.
- Con cuentas verificadas podría llenar el tope de 100 solicitudes pendientes. Con fotos, ese tope ocupa hasta 250 MB.
- Aviso de privacidad (`#/privacidad`): es un borrador. Falta la revisión del abogado y el nombre, domicilio y contacto del responsable. No recibir documentos reales antes.
- Alcohol: apagado en Reglas hasta que lo revise el abogado. Antes de encenderlo, subir `PEDIMO_APP_VERSION_MINIMA`. Los medicamentos con receta no se venden.
- Google Play: poner la dirección de `#/eliminar-cuenta` en el formulario de seguridad de datos.
- Cambiar de bicicleta a motocicleta no se puede desde la app.
- Decidir cuánto tiempo se guardan las solicitudes rechazadas y las cuentas que nunca envían una. Hoy solo se borran las fotos: los datos escritos, el teléfono y el motivo se conservan.
- Editar los porcentajes generales y el pago mínimo (documento, sección 5.3).
- Probar en un teléfono real con HTTPS, que el service worker necesita. Incluye enviar un enlace de acceso por WhatsApp: con `localhost` no abre en otro teléfono.
- Borrar los datos de prueba de `pedimo`: restaurante 1 y repartidor 2, con sus pedidos.
- Eliminar el respaldo de Auditoría (`PediMo_respaldos`, fuera del repositorio): contiene claves de entrega y datos de clientes.
- Eliminar también los respaldos de `pedimo` anteriores a la migración de la INE, como `pedimo_antes_credenciales_20261206224758.dump` en `PediMo_respaldos`: contienen INE completas, datos de clientes y claves de entrega.
- Limpiar el WAL de PostgreSQL: borrar la columna `ine` y ejecutar VACUUM FULL no quita la INE del WAL ya escrito. Tras un CHECKPOINT, PostgreSQL recicla esos archivos poco a poco; revisar también si hay copias archivadas. No borrar archivos de `pg_wal` a mano.
