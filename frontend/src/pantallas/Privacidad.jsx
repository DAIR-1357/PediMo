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
      <p>A clientes: nombre, teléfono y dirección de entrega, que nos da el negocio al registrar el pedido.</p>
      <p>Si un repartidor o un negocio reporta un problema a soporte, guardamos lo que escribió y la respuesta.</p>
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
      <p>Para comprobar que el teléfono es tuyo, al crear tu cuenta te enviamos un código por WhatsApp, de Meta, que recibe tu número.</p>
      <p>
        Los avisos al cliente se envían por WhatsApp, de Meta, que recibe su teléfono, su nombre y el resumen del pedido. La clave de
        entrega no va en el mensaje: se ve en la página que abre su botón.
      </p>
      <p>
        Los avisos de pedido nuevo en la app de repartidores se envían con Firebase, de Google, que recibe un identificador del
        teléfono, el nombre del negocio y la ganancia. No llevan datos del cliente.
      </p>
      <p>
        Mientras un repartidor lleva un pedido, su teléfono envía su ubicación cada 15 segundos. Solo la ve en el mapa el cliente
        que hizo ese pedido desde su cuenta; quien abre el enlace de WhatsApp solo ve si ya casi llega. Guardamos únicamente
        la última ubicación, sin historial de recorridos, y la borramos al entregar o a los 2 minutos sin recibir otra.
      </p>
      <p>El mapa es de OpenStreetMap: al mostrarlo, tu navegador le pide las imágenes de la zona que ves.</p>
      <h3>Tus derechos</h3>
      <p>Puedes pedir ver, corregir o borrar tus datos, u oponerte a su uso, con el medio de contacto del responsable.</p>
      <a className="volver" href="#/"><Icono nombre="volver" />Ir al inicio</a>
    </article>
  )
}
