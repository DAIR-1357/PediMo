# Pedimo

Reparto a domicilio para pueblos (Atliaca): comida y cualquier otro negocio.
En pantallas y mensajes se dice "negocio"; en código, tablas y rutas se llama `restaurante`.
Fuente de verdad: docs/Pedimo_Requerimientos.docx. Consulta solo la sección necesaria.

## Stack y comandos

- Backend: Node.js, Express, Prisma 6 (prisma-client-js), PostgreSQL 16. Carpeta: backend/
- Frontend: React + Vite (PWA). Carpeta: frontend/
- Pruebas backend: cd backend && npm test
- Servidor: cd backend && npm run dev

## Reglas de negocio

- Repartidor paga la comida al restaurante y cobra al cliente el total al entregar.
- Comisión del negocio, de cualquier giro: 10% del monto de los productos, se paga en corte semanal (domingo, plazo martes).
- Comisión de envío de la plataforma: 10% de la tarifa. Repartidor recibe 90%, mínimo $15.
- Pedido de la app: suma una cuota de servicio fija para Pedimo ($5, se cambia en Reglas) y una propina opcional, completa para el repartidor. Los que registra el negocio no llevan ninguna.
- Entrega prioritaria: opcional, solo en la app. $10 que se cambian en Reglas (en 0 no se ofrece), completos para el repartidor. El pedido sale primero en la lista.
- Cupones: los crea el administrador y los paga Pedimo, solo en la app y uno por pedido. Descuentan productos y envío, o solo el envío; nunca cuota, propina ni prioridad. El negocio y el repartidor cobran completo: en efectivo, Pedimo se lo abona al repartidor en su cuenta. Cancelado o rechazado, el uso se devuelve.
- Pedido programado: solo en la app y solo para el mismo día, cada media hora, con una hora de anticipación y dentro del horario del negocio. Se puede pedir con el negocio cerrado: sus 10 minutos para responder cuentan desde que abre. Se ofrece a los repartidores 45 minutos antes; ahí empiezan sus plazos. El cliente lo cancela gratis hasta ese momento.
- Cancelar con cargo: solo en la app y con tarjeta, ya aceptado y antes de que el repartidor lo recoja (en el local, antes de que esté listo). El cliente paga 50% de los productos, que se cambia en Reglas y se guarda en cada pedido, y la cuota completa; si un repartidor ya lo tomó, también el envío, y él cobra su parte. Propina y prioridad se devuelven. El negocio cobra esa parte menos su comisión. Antes de aceptar es gratis; en efectivo, ya aceptado, no se puede.
- Recoger en el local: solo en la app, con tarjeta y si el negocio lo activa en Tienda. Sin envío, propina, prioridad ni hora programada; lleva cuota de servicio y la misma comisión del negocio. El negocio avisa que está listo y lo entrega con la clave. Si nadie llega en 60 minutos, lo reporta y el administrador decide la causa. El negocio cobra igual, salvo que sea su falla: ahí se devuelve todo al cliente y no cobra ni paga comisión. Mientras no se decide, no entra al corte.
- Lo recibe otra persona: solo a domicilio y con tarjeta. El repartidor ve su nombre y teléfono; la clave y el chat son de quien lo pidió.
- Pedido mínimo: lo fija cada negocio en Tienda. Solo cuenta productos, a su precio sin descuento, y solo aplica en la app.
- Promociones: las crea y las paga el negocio, de 5 a 70%, solo en la app. No se acumulan: gana la mayor. La comisión se calcula sobre el precio con descuento.
- Opciones por producto: las define el negocio en Menú, solo para la app. Su cargo extra es parte del precio del producto (comisión, mínimo y capital), pero la promoción no lo descuenta.
- Máximo 2 pedidos simultáneos por repartidor, sin rebasar su capital ($500 por defecto). Tarjeta y pago anticipado no usan capital.
- Pedido que nadie acepta: si el negocio no responde en 10 minutos se rechaza, y con 2 seguidos se cierra su tienda en la app. Si ningún repartidor lo toma, se avisa a los 5 minutos y, si es de la app, se cancela sin costo a los 20. No se asigna a la fuerza: solo a quien encendió el modo automático. Si un repartidor lo suelta antes de recogerlo, regresa a la lista y los plazos empiezan otra vez. Los 10 y los 20 se cambian en Reglas. Si se cancela porque nadie lo tomó, Pedimo abona al negocio en su corte un porcentaje de los productos, de Reglas (empieza en 0).
- Cliente nuevo de la app (menos de 2 pedidos entregados): máximo $300 en productos en efectivo y un pedido en efectivo a la vez. Se configura en el panel, en Reglas.
- Cliente de la app que no paga en efectivo: queda bloqueado hasta que el administrador lo desbloquea.
- Reporte del cliente: desde un pedido suyo, con hasta 3 fotos. El administrador responde y puede devolverle dinero. Las fotos se borran 30 días después de resolverlo.
- Reembolso: uno por reporte, solo de un pedido que el cliente pagó y sin pasar de lo que pagó. El administrador elige quién lo paga: el negocio en su corte, el repartidor en su cuenta (a los dos, solo productos y envío) o Pedimo. Va a la tarjeta hasta lo que se cobró en ella; lo demás, a su saldo. Un reclamo es lo contrario: le abona al negocio.
- Saldo del cliente: se usa solo en su siguiente pedido, se puede quitar y no vence. Es forma de pago, no descuento: no cambia comisión, mínimo ni capital. En efectivo, Pedimo se lo abona al repartidor. Con tarjeta siempre quedan $10 por cobrar. Cancelado o rechazado, regresa.
- Calificaciones: el cliente califica negocio y repartidor una vez, hasta 7 días después de la entrega. Solo es público el promedio del negocio, desde 5; lo demás lo ve el administrador. El dueño lee los comentarios desde 5 calificaciones, sin nombre, pedido ni día; nunca los escritos antes de que se avisara al cliente.
- Tienda: se pausa 15, 30 o 60 minutos, o por hoy, y se abre sola. Las fechas especiales mandan sobre el horario semanal.
- Repartidor y negocio: desde que lo toma, el negocio ve dónde viene y ambos ven un código corto para reconocerse, que no bloquea nada y cambia si otro repartidor lo toma. El aviso de "listo" a domicilio es opcional, solo al repartidor, y no mueve plazos.
- Empleados del negocio: los crea el dueño (hasta 10). Atienden pedidos, marcan agotados, imprimen, y abren, cierran o pausan. No ven ventas, comisión, cortes ni facturas. Lo que no está en backend/src/empleados.js se les niega.
- Impuestos del corte: apagados hasta que los confirme el contador. El IVA se suma a la comisión (menos reclamos). ISR e IVA se retienen solo de ventas con tarjeta, según tenga RFC; a empresas no. Cada corte usa las tasas que había al empezar su lunes.
- Facturas: el dueño pide la de un corte ya hecho, por la comisión menos los descuentos de reclamos. Pedimo no timbra: el administrador la hace aparte y sube PDF y XML.
- Chat del cliente con su repartidor: solo pedidos de la app, desde que lo toma hasta que termina. Si otro repartidor toma el pedido, no lee lo anterior. El administrador lo lee solo si hay un reporte. Se borra a los 30 días.
- Aceptar en automático: lo enciende el repartidor y solo se le asigna si no lleva ninguno. Tiene 3 minutos para confirmar; si no, el pedido regresa a la lista, se apaga su modo y los plazos no empiezan otra vez. Sin confirmar, cancelar con cargo no cobra el envío ni se lo paga. Nunca recibe uno que ya soltó. A mano o en automático, se toma con backend/src/tomarPedido.js.
- Cliente ausente: con el pedido recogido, el repartidor avisa, espera 10 minutos (se cambian en Reglas) y puede cancelar. En efectivo regresa los productos al negocio, no cobra el envío y el cliente de la app queda bloqueado; con tarjeta lo decide el administrador.
- Deuda del repartidor: al deber $300 (se cambia en Reglas, o en su ficha solo para él; en 0 no hay límite) no toma pedidos donde cobre efectivo. La paga en persona, por depósito con foto que aprueba el administrador, o con ficha de Oxxo de Mercado Pago. Si paga de más, queda a su favor.
- Bonos del repartidor: meta semanal y bono por invitar, en Reglas; en 0 están apagados, y así empiezan. Los paga Pedimo en su cuenta. Un cambio de la meta aplica desde el lunes siguiente.
- Emergencia: con un pedido activo, llama al 911 y avisa al panel con su ubicación, que se borra 30 días después de resolverse.
- Demanda: el repartidor ve niveles por hora y por negocio, nunca cantidades. El seguro de accidentes solo aparece con una póliza vigente capturada en Reglas.
- Acceso: con Google o con correo y contraseña; el administrador, solo con correo. El teléfono no sirve para entrar. Cliente y trabajo son cuentas separadas, aunque usen el mismo correo. La cuenta de Google se reconoce por su identificador, no por su correo. Configuración en docs/acceso.md.
- Teléfono verificado: por WhatsApp y una sola vez. El cliente, antes de su primer pedido; quien quiere unirse, antes de su solicitud. Lo necesitan el bloqueo, los cupones y "nadie toma su propio pedido": todo camino nuevo que cree pedidos de la app lo exige.
- Repartidor: 18 años cumplidos. En motocicleta, licencia y seguro vigentes: vencidos no se activa ni toma pedidos, pero termina los que lleva; los renueva en su perfil y los aprueba el administrador. En bicicleta no se piden.
- Pedido atorado: 30 minutos sin recoger o 60 sin entregar, de Reglas. Se avisa, y el administrador lo regresa a la lista, lo cancela o lo marca entregado.
- Nadie toma su propio pedido: ni el repartidor lo ve si el cliente o quien recibe tiene su teléfono.
- Bloqueo a mano: el administrador bloquea a un cliente con motivo. Ve sus pedidos, pero no puede pedir.
- Eliminar la cuenta: el cliente, al momento, sin nada pendiente; repartidor y negocio la piden y el administrador la cierra al saldar. Se borran sus datos, también en pedidos y auditoría; quedan montos, fechas y cortes. Una tabla nueva con datos personales se agrega a backend/src/eliminarCuenta.js.
- Selfie del repartidor: cada ciertos días, de Reglas; en 0 no se pide, y así empieza. La revisa una persona. Cambiar su foto de rostro también se aprueba.
- Alcohol: solo en la app, apagado en Reglas, y el administrador autoriza a cada negocio. Quien entrega confirma la edad antes de la clave. Si es menor se cancela como cliente ausente, sin bloquearlo. Medicamentos con receta no se venden.
- Existencias y horario por producto: opcionales, solo en la app. Se descuentan al pedir y regresan si se rechaza o cancela sin cargo antes de recogerlo: todo camino nuevo que cancele llama a regresarExistencias().
- Agotado en un pedido hecho: el cliente elige al pedir si lo quitan o cancelan (por defecto, cancelar). El negocio lo quita al aceptar. Bajan productos, comisión y total; envío, cuota, propina y prioridad no. La diferencia va a la tarjeta y lo demás a su saldo.
- Mensajes de contacto: llegan del formulario de la página pública, sin cuenta, con teléfono o correo. Se leen en el panel, en Mensajes, y se borran 90 días después de atenderlos.

## Reglas técnicas

- Dinero en centavos enteros o Decimal. Nunca floats para montos.
- Lógica de cálculo en backend/src/calculos/, funciones puras.
- Cambios de esquema con migración: npx prisma migrate dev --name <nombre>.
- No ejecutar prisma migrate reset ni borrar datos sin confirmación.
- Nunca leer ni mostrar .env ni contraseñas.
- Antes de terminar: npm test y npm run dev sin errores.

## Lectura económica

- No leas docs/ completo. Busca la sección con grep.
- No leas archivos generados ni dependencias.

## Idioma

- Mensajes, comentarios y nombres de negocio en español. Código técnico en inglés cuando sea habitual.
