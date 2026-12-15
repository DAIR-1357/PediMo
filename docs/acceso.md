# Entrar a Pedimo

Todos entran con Google o con correo y contraseña. El administrador, solo con correo y contraseña. El teléfono ya no sirve para entrar: se verifica con un código de WhatsApp cuando hace falta llamar a la persona.

| Quién | Cómo crea su acceso | Cuándo verifica su teléfono |
|---|---|---|
| Cliente | Google, o correo, código y contraseña | Una vez, antes de su primer pedido |
| Quien quiere unirse | Igual | Antes de enviar su solicitud |
| Alta por el administrador, o empleado | Con el enlace que recibe por WhatsApp | El enlace lo comprueba |
| Administrador | `npm run crear-admin` | No se le pide |

- Una persona puede tener cuenta de cliente y de trabajo con el mismo correo o el mismo Google. Son cuentas separadas.
- Olvidó su contraseña: pide un código a su correo y crea otra. Se cierran sus demás sesiones. El administrador usa `npm run crear-admin -- --cambiar`.
- Si entra con Google y ya tenía cuenta con ese correo, se unen solo si el correo es de Gmail o de un dominio de Google Workspace. Con otros correos se le pide su contraseña: Google no garantiza que el correo siga siendo suyo.
- Con `PEDIMO_WHATSAPP=apagado`, un cliente nuevo puede crear su cuenta, pero no puede pedir.

## Google

En [Google Cloud](https://console.cloud.google.com/), en el mismo proyecto de Firebase o en otro:

1. Pantalla de consentimiento: tipo externo, nombre Pedimo, logo, correo de soporte, dominio y enlace al aviso de privacidad (`https://DOMINIO/#/privacidad`). Solo se usan los permisos básicos (`openid`, `email`, `profile`). Publicarla: en modo de prueba solo entran los usuarios de la lista.
2. Credenciales > Crear > ID de cliente de OAuth > **Aplicación web**. En "Orígenes autorizados de JavaScript": `https://DOMINIO`, `http://localhost` y `http://localhost:5173`. No lleva URI de redirección.
3. Copiar ese ID en `PEDIMO_GOOGLE_CLIENTE_ID` de `backend/.env` y reiniciar. No es secreto. Las pantallas lo reciben del servidor: no hay que compilar otra vez. Vacío, el botón no aparece.
4. Para la app, crear también un ID de cliente de tipo **Android** por cada firma, con el paquete `com.pedimo.app` y su SHA-1:
   - depuración y la llave propia: `cd frontend/android && .\gradlew signingReport`
   - la de Google Play: Play Console > Integridad de la app > Firma de apps.

   Esos ID no se copian a ningún lado: Google los usa para reconocer la app. Sin el de la firma instalada, el selector de cuentas se cierra con un error.

## Correo

Variables en `backend/.env`:

| `PEDIMO_CORREO` | Qué hace |
|---|---|
| `apagado` | No se crean cuentas con correo ni se recuperan contraseñas. Es el valor por defecto. |
| `simulado` | Solo desarrollo: el código se escribe en la consola del servidor. |
| `smtp` | Envía de verdad. Necesita `PEDIMO_SMTP_HOST`, `_USUARIO`, `_CONTRASENA` y `_REMITENTE`. El puerto es 587 si no se indica. |

Si falta una variable, el servidor no arranca y dice cuál.

- Con dominio propio, agregar en el DNS los registros SPF y DKIM que da el proveedor. Sin ellos, los códigos llegan a correo no deseado o no llegan.
- Una cuenta personal de Gmail sirve para probar, con una contraseña de aplicación, pero tiene un límite diario bajo.
- El código sirve 10 minutos y 5 intentos. Se puede pedir uno por minuto y 5 al día por correo, y 300 al día en total. Los límites están en `backend/src/codigos.js`.
- Ni el correo ni el código quedan en los registros del servidor.

## Cuentas anteriores

La migración no borra cuentas, pero las que solo tenían teléfono ya no pueden entrar:

1. Administrador: `npm run crear-admin -- --cambiar`. Pide correo y contraseña.
2. Las demás: `npm run asignar-correo` les pone un correo según su teléfono y conserva su contraseña. También sirve enviarles otro enlace desde el panel.

## Probar sin credenciales

Con `PEDIMO_CORREO=simulado` y `PEDIMO_WHATSAPP=simulado`, todos los códigos salen en la consola del servidor. El botón de Google sí necesita un ID de cliente real.
