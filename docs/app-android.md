# App de Android

La app es el mismo frontend dentro de Capacitor 9. La usan repartidores, negocios y administrador. La web sigue igual, menos los pedidos nuevos del repartidor cuando `PEDIMO_SOLO_APP=si`.

Funciona desde Android 8. Identificador: `com.pedimo.app`. No se puede cambiar después de publicar.

## Antes de la primera versión

1. Publicar el servidor y la web con HTTPS.
2. Crear `frontend/.env.app.local` (no se sube a git):

   ```
   VITE_API_URL=https://DOMINIO
   VITE_URL_WEB=https://DOMINIO
   VITE_URL_APP=https://ENLACE_DE_DESCARGA
   ```

   `VITE_URL_APP` va también en `frontend/.env`, para que la web muestre dónde descargarla.
3. Crear la llave de firma, fuera del repositorio. En Android Studio: Build > Generate Signed App Bundle or APK > Create new.
4. Crear `frontend/android/keystore.properties` (no se sube a git), con diagonales normales en la ruta:

   ```
   storeFile=C:/RUTA/pedimo.jks
   storePassword=
   keyAlias=
   keyPassword=
   ```
5. Guardar una copia de la llave y sus contraseñas fuera del equipo. Si se pierde, los APK ya repartidos no se pueden actualizar: habría que desinstalar, y se pierden los cambios sin enviar.

## Cada versión

1. En `frontend/android/app/build.gradle`, subir `versionCode` en 1 y cambiar `versionName`.
2. `cd frontend && npm run build:app`
3. `cd android` y, en PowerShell:

   ```
   $env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
   .\gradlew assembleRelease bundleRelease
   ```
4. Resultado en `android/app/build/outputs/`:
   - `apk/release/app-release.apk`: para instalar directo. Si dice `unsigned`, falta `keystore.properties` y no se puede instalar.
   - `bundle/release/app-release.aab`: para Google Play.

La app no se actualiza sola al publicar la web. Las versiones viejas siguen llamando al servidor: no quitar ni cambiar rutas que usen. Para pedir que actualicen, subir `PEDIMO_APP_VERSION_MINIMA` al `versionCode` nuevo. Solo muestra un aviso.

## Avisos

Los de pedido nuevo llegan por Firebase a los repartidores activos, disponibles, con perfil completo y con menos de 2 pedidos, si entraron desde la app y permiten las notificaciones. El texto lleva el negocio y la ganancia, sin datos del cliente.

Al cliente le llegan los de su pedido y los mensajes de su repartidor. Se registra y pide permiso al abrir un pedido en curso desde la app. El negocio se registra al entrar a la app: le llegan los pedidos por aceptar.

Cada aviso dice qué pantalla abre y a cuál reemplaza (`backend/src/avisos/destinos.js`).

1. `frontend/android/app/google-services.json`, descargado de Firebase. Va dentro de la app: no es secreto y debe ir en git, porque sin él la app falla al activarse.
2. Clave de la cuenta de servicio, **fuera del repositorio**, y su ruta en `PEDIMO_FIREBASE_CLAVE` de `backend/.env`. Esta sí es secreta. En el servidor publicado hay que copiarla por separado.
3. Al arrancar, el servidor dice `Avisos a repartidores: firebase`. Con `simulado` los escribe en la consola.

- Cada aviso reemplaza al anterior del mismo tipo o pedido y vuelve a sonar. Si el teléfono no tiene señal en 10 minutos, no llega.
- Si Firebase falla, el pedido se guarda igual y el aviso no se reintenta: el pedido sigue en Disponibles.
- Xiaomi, Huawei, Oppo y otras marcas pueden retrasarlos para ahorrar batería: hay que quitar esa restricción para Pedimo en los ajustes.
- En un emulador que abre desde una instantánea vieja no llegan hasta activar y quitar el modo avión.

## Entrar con Google

Usa el selector de cuentas de Android, con el complemento `@capgo/capacitor-social-login`. En `capacitor.config.json` solo está encendido Google. Necesita un ID de cliente de tipo Android por cada firma: ver docs/acceso.md. Sin él, el correo y la contraseña siguen funcionando.

En un emulador hace falta una imagen con Google Play y una cuenta de Google iniciada.

## Encender el límite de la web

En este orden; al revés, nadie podría tomar pedidos:

1. Repartir la app y confirmar que todos los repartidores entraron con ella.
2. Poner `PEDIMO_SOLO_APP=si` en el servidor y reiniciarlo.

Todavía no hay app de iPhone: un repartidor con iPhone no podría tomar pedidos.

El origen de la sesión lo declara el cliente. Frena el uso normal desde la web, pero no a quien sepa imitar a la app. Impedirlo necesita Play Integrity.

## Probar en este equipo

1. Backend con `npm run dev`.
2. En PowerShell, desde `frontend`: `$env:VITE_API_URL="http://localhost:3000"; $env:VITE_URL_WEB="http://localhost:5173"; npm run android`
3. Con el emulador o el teléfono conectado: `adb reverse tcp:3000 tcp:3000`
4. Ejecutar desde Android Studio.

Si Gradle dice `SDK location not found`, crear `frontend/android/local.properties` (no se sube a git) con `sdk.dir=C:/Users/USUARIO/AppData/Local/Android/Sdk`. Android Studio lo crea solo al abrir el proyecto.

Si `adb devices` dice `unauthorized`, reiniciarlo con `adb kill-server` y aceptar el permiso en el teléfono.

## Diferencias con la web

- Las fotos de documentos se eligen de la galería: hay que tomarlas antes. La del rostro sí abre la cámara.
- El administrador vuelve a escribir su contraseña cada vez que Android cierra la app.
- Las sesiones y los datos guardados no van al respaldo de Google.

## Publicar

- Google Play: cuenta de desarrollador (pago único). Una cuenta personal nueva necesita 12 probadores durante 14 días seguidos.
- APK directo: Google extenderá en 2027 la verificación del desarrollador a las apps de fuera de la tienda. Conviene verificarse antes.
