# Mensajes de WhatsApp

Pedimo envía dos tipos: los avisos de pedido al cliente y el código que comprueba el teléfono: del cliente, antes de su primer pedido, y de quien quiere unirse, antes de su solicitud. Para entrar no se usa (docs/acceso.md).

El cliente recibe dos mensajes de Pedimo: al registrarse su pedido y cuando un repartidor lo toma. El botón de cada uno abre una página con el pedido y la clave de entrega. El negocio no ve la clave.

Solo en los pedidos que registra el negocio: ese cliente no tiene la app. Quien pide desde la app no recibe WhatsApp; recibe avisos push (backend/src/avisos/avisarCliente.js).

La clave no va en el texto porque Meta solo acepta códigos de verificación en plantillas de autenticación, que no admiten datos del pedido.

## Modos

Se elige con `PEDIMO_WHATSAPP` en `backend/.env`. Hay que reiniciar el servidor al cambiarlo.

| Modo | Qué hace |
|---|---|
| `apagado` (o sin definir) | El negocio ve la clave y se la dicta al cliente, como antes. Nadie puede registrarse: la pantalla dice que está cerrado. |
| `simulado` | Solo desarrollo. No envía nada: escribe el enlace del cliente y los códigos en la consola del servidor. |
| `meta` | Envía por WhatsApp. Cada mensaje tiene costo. |

El modo se aplica a los pedidos nuevos. Los registrados en `apagado` conservan la clave a la vista del negocio.

## Alta en Meta

Los nombres de los menús de Meta pueden cambiar.

1. Conseguir un número exclusivo para Pedimo que reciba SMS o llamadas.
2. Crear una cuenta en business.facebook.com y una app con WhatsApp en developers.facebook.com.
3. Probar primero con el número de prueba que da Meta, enviando a un teléfono propio.
4. Registrar el número de Pedimo y una forma de pago.
5. Crear las tres plantillas de abajo y esperar su aprobación.
6. Crear un usuario del sistema con permiso `whatsapp_business_messaging` y generar un token sin vencimiento. El token temporal de la consola deja de servir en poco tiempo.
7. Completar `backend/.env`:
   - `PEDIMO_WHATSAPP_TOKEN`: el token del paso 6.
   - `PEDIMO_WHATSAPP_ID_NUMERO`: el identificador del número, no el teléfono.
   - `PEDIMO_WHATSAPP_SECRETO_APP`: el secreto de la app.
   - `PEDIMO_WHATSAPP_TOKEN_WEBHOOK`: un texto largo al azar que eliges tú.
   - `PEDIMO_WHATSAPP=meta`
8. Con el servidor publicado en HTTPS, configurar el webhook `https://DOMINIO/api/whatsapp/webhook` con el mismo texto del paso anterior y suscribirlo a `messages`. Sin él, los mensajes salen pero se quedan en "Enviado": nunca dicen "Entregado" ni "No llegó".
9. Verificar el negocio. Una cuenta nueva puede escribir a 250 personas distintas en 24 horas; verificada, a 2,000.

## Plantillas

Las de pedidos son de categoría utilidad y la del código, de autenticación. Idioma: español (México), `es_MX`. El nombre y el orden de los datos deben ser exactamente estos; el código está en `backend/src/mensajes/textos.js`.

### `pedido_registrado`

> Hola, {{1}}. {{2}} registró tu pedido {{3}} en Pedimo: {{4}}. Pagarás {{5}} al recibirlo. Abre tu pedido para ver los datos que te pedirá el repartidor.

Ejemplos: Ana, Tacos Lupita, 125, "2 × Orden de tacos, 1 × Refresco", $150.00.

### `pedido_con_repartidor`

> {{1}} llevará tu pedido {{2}} de {{3}}. Abre tu pedido para ver los detalles de la entrega.

Ejemplos: Juan Pérez, 125, Tacos Lupita.

### Botón de las dos de pedidos

- Tipo: visitar sitio web, con URL dinámica.
- Texto: `Ver mi pedido`
- URL: `https://DOMINIO/#/pedido/{{1}}`

El texto evita la palabra "clave" para no parecer un código de verificación. Por confirmar al crearlas: que Meta acepte la categoría y el `#` de la URL. Si no acepta el `#`, hace falta una ruta que redirija.

### `codigo_verificacion`

- Categoría: autenticación. El texto lo pone Meta; el único dato es el código.
- Botón: copiar código.
- Vencimiento: 10 minutos, si Meta lo pide.

Por confirmar al crearla: qué requisitos pide Meta a la cuenta para usar plantillas de autenticación.

## Código para verificar el teléfono

- Vence en 10 minutos y admite 5 intentos. Solo sirve el último enviado.
- Se puede pedir uno por minuto y 5 al día por teléfono, y 100 al día en total. Los que fallan también cuentan. Los límites están en `backend/src/codigos.js`.
- El tope total cuida el costo y el límite diario de Meta, que se comparte con los avisos de pedidos.
- Se envía al momento, sin la cola. Si Meta lo rechaza, la persona ve el error y la consola del servidor muestra la razón, sin el teléfono.
- Si Meta lo acepta pero no lo entrega, Pedimo no se entera: la pantalla pide revisar el número y ofrece enviar otro.
- Sin WhatsApp no se puede verificar el teléfono: un cliente no puede pedir en la app, y quien quiere unirse necesita un alta manual del administrador.

## Si el mensaje de un pedido no llega

1. El negocio abre el pedido y ve "No llegó". Confirma el número con el cliente.
2. Si está mal, usa "Corregir teléfono". El cliente recibe una clave nueva, y la anterior y su enlace dejan de servir.
3. Si está bien, usa "Reenviar": espera de 1 minuto y máximo 5 envíos más por pedido, contando las correcciones.
4. Si el cliente no tiene WhatsApp, el administrador usa "Ver clave para dictarla" en Pedidos y lo llama. Queda en Auditoría con su motivo.

Las fallas pasajeras de Meta se reintentan solas hasta 5 veces, durante unos 18 minutos. La razón de cada falla queda en `mensajes_cliente.error`.

## Límites

- El negocio podría escribir su propio teléfono y recibir la clave. Las correcciones quedan en Auditoría.
- Quien tenga el enlace ve la clave. Deja de mostrarla al terminar el pedido y se cierra 24 horas después.
- Si la respuesta de Meta se pierde, el cliente puede recibir el mismo mensaje dos veces.
- El tiempo estimado que piden los requerimientos no se incluye: el sistema no lo calcula.
