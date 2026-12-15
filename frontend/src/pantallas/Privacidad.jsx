import Aviso from '../componentes/Aviso.jsx'
import Icono from '../componentes/Icono.jsx'

// BORRADOR. Antes de recibir documentos reales: revisión del abogado, y nombre, domicilio y contacto del responsable.
export default function Privacidad() {
  return (
    <article className="tarjeta">
      <h2>Aviso de privacidad</h2>
      <Aviso>Versión provisional, pendiente de revisión legal.</Aviso>
      <h3>Quién es responsable de tus datos</h3>
      <p>Pedimo, servicio de reparto en Atliaca, Guerrero. [Nombre, domicilio y medio de contacto del responsable: por completar]</p>
      <h3>Qué datos pedimos</h3>
      <p>
        A repartidores: nombre, fecha de nacimiento, teléfono, INE, foto de su rostro, y datos y fotos de su vehículo. En motocicleta,
        también placas, licencia y póliza del seguro.
      </p>
      <p>
        A negocios: nombre, giro, dirección, ubicación en el mapa, fotos del negocio, teléfono, y nombre e INE de la persona responsable.
      </p>
      <p>A clientes: nombre, teléfono y dirección de entrega. Nos los da el cliente en su cuenta, o el negocio al registrar el pedido.</p>
      <p>
        Para entrar a tu cuenta guardamos tu correo y tu contraseña cifrada. Si entras con Google, recibimos de Google tu nombre, tu correo y un
        identificador de tu cuenta. No recibimos tu contraseña de Google ni vemos tus mensajes o contactos.
      </p>
      <p>Si un cliente pide que otra persona reciba su pedido, guardamos el nombre y el teléfono de esa persona. Solo los ven quien lo pidió, el repartidor que lo lleva y el administrador.</p>
      <p>Si un repartidor, un negocio o un cliente reporta un problema a soporte, guardamos lo que escribió y la respuesta. El cliente puede agregar fotos.</p>
      <p>Si nos escribes desde el formulario de nuestra página, guardamos tu nombre, el teléfono o correo que nos diste y tu mensaje, para responderte. Solo los ve el administrador, y los borramos 90 días después de atenderte.</p>
      <p>Si un cliente califica un pedido, guardamos las estrellas y su comentario. Del negocio se publica solo el promedio, sin nombres. El negocio lee los comentarios, pero no le decimos de quién ni de qué pedido son; lo demás lo ve el administrador.</p>
      <p>De los empleados que un negocio da de alta guardamos su nombre, su teléfono y con qué entran.</p>
      <p>Si un repartidor renueva su licencia o su seguro, guardamos las fotos y la fecha del nuevo, y borramos las del anterior. Las de un documento rechazado las borramos a los 30 días.</p>
      <p>Podemos pedirle una selfie a un repartidor para confirmar que es quien se registró. La compara una persona con su foto de perfil, sin reconocimiento facial. La borramos 30 días después de revisarla.</p>
      <p>Si un pedido lleva alcohol, quien lo entrega revisa una identificación. Guardamos solo que la revisó y cuándo: ni foto ni número.</p>
      <p>Si un negocio pide facturas, guardamos su RFC, nombre o razón social, régimen y código postal fiscal. Solo los ven el dueño y el administrador, y los usamos para hacer la factura.</p>
      <p>Si un repartidor guarda su CLABE, la usamos solo para pagarle. Completa solo la ve el administrador.</p>
      <p>Si un repartidor manda el comprobante de un pago, guardamos su foto, el folio y el monto. Solo los ve el administrador.</p>
      <p>Si alguien se registra con el código de invitación de un repartidor, guardamos quién lo invitó. A quien invita solo le decimos cuántos se registraron, sin nombres.</p>
      <p>Si un cliente y su repartidor se escriben en el chat de un pedido, guardamos sus mensajes.</p>
      <h3>Para qué los usamos</h3>
      <p>
        Para comprobar tu identidad, tu mayoría de edad y que puedes conducir; crear tu cuenta; coordinar los pedidos y avisar de ellos al cliente, y aclarar pagos o
        incidentes.
      </p>
      <h3>Quién los ve y cuánto tiempo los guardamos</h3>
      <p>Las fotos se guardan cifradas. Las de INE, licencia y póliza solo las ve el administrador, y cada consulta queda registrada.</p>
      <p>
        Si tu solicitud se rechaza, guardamos tus fotos 30 días para que puedas corregirla sin tomarlas otra vez, y después las borramos.
        Si se aprueba, conservamos tus documentos mientras tengas cuenta y los borramos al darte de baja. Las copias de respaldo pueden tardar más en eliminarse.
      </p>
      <p>Las fotos de los comprobantes de pago las borramos 90 días después de revisarlas. El folio y el monto se conservan en su cuenta.</p>
      <p>Las fotos de un reporte solo las ve el administrador y las borramos 30 días después de resolverlo.</p>
      <p>Los mensajes del chat solo los ven el cliente y el repartidor que llevaba el pedido. El administrador puede leerlos si alguien reporta ese pedido, y cada consulta queda registrada. Los borramos a los 30 días.</p>
      <p>Para comprobar que el correo es tuyo, te enviamos un código con nuestro proveedor de correo, que recibe tu dirección.</p>
      <p>Para comprobar que el teléfono es tuyo, antes de tu primer pedido o de tu solicitud te enviamos un código por WhatsApp, de Meta, que recibe tu número.</p>
      <p>
        Los avisos al cliente se envían por WhatsApp, de Meta, que recibe su teléfono, su nombre y el resumen del pedido. La clave de
        entrega no va en el mensaje: se ve en la página que abre su botón.
      </p>
      <p>
        Los avisos en la app se envían con Firebase, de Google, que recibe un identificador del teléfono y el texto del aviso: el
        nombre del negocio, cómo va el pedido o que tienes un mensaje. A los repartidores, también la ganancia. No llevan datos del
        cliente ni lo que se escribe en el chat.
      </p>
      <p>
        Desde que un repartidor toma un pedido hasta que lo entrega, su teléfono envía su ubicación cada 15 segundos. La ve en el
        mapa el negocio mientras va por el pedido y, desde que lo recoge, solo el cliente que lo hizo desde su cuenta; quien abre el enlace de WhatsApp solo ve si ya casi llega. Guardamos únicamente
        la última ubicación, sin historial de recorridos, y la borramos al terminar sus pedidos o a los 2 minutos sin recibir otra.
      </p>
      <p>
        Si un repartidor toca su botón de emergencia, guardamos dónde estaba y su pedido para que Pedimo lo ayude. Solo lo ve el administrador, y borramos la
        ubicación 30 días después de resolver el reporte.
      </p>
      <p>Cuando el repartidor toca "Cómo llegar" se abre Google Maps, que recibe el punto o la dirección del negocio o de la entrega, sin el nombre ni el teléfono.</p>
      <p>El mapa es de OpenStreetMap: al mostrarlo, tu navegador le pide las imágenes de la zona que ves.</p>
      <h3>Tus derechos</h3>
      <p>Puedes pedir ver, corregir o borrar tus datos, u oponerte a su uso, con el medio de contacto del responsable.</p>
      <p>
        También puedes <a href="#/eliminar-cuenta">eliminar tu cuenta</a> desde tu perfil. Borramos tus datos personales y conservamos montos, fechas, cortes y facturas. Si tu
        cuenta estaba bloqueada, guardamos una huella cifrada de tu teléfono o de tu INE, solo para reconocerla si abres otra. Si usaste un
        cupón que sigue vigente, guardamos también esa huella de tu teléfono y cuántas veces lo usaste, hasta que el cupón termine.
      </p>
      <a className="volver" href="#/"><Icono nombre="volver" />Ir al inicio</a>
    </article>
  )
}
