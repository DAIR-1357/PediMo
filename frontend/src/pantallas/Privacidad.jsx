// BORRADOR. Antes de recibir documentos reales: revisión del abogado, y nombre, domicilio y contacto del responsable.
export default function Privacidad() {
  return (
    <article className="tarjeta">
      <h2>Aviso de privacidad</h2>
      <p className="aviso aviso-alerta">Versión provisional, pendiente de revisión legal.</p>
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
      <h3>Para qué los usamos</h3>
      <p>
        Para comprobar tu identidad, tu mayoría de edad y que puedes conducir; crear tu cuenta; coordinar los pedidos y avisar de ellos al cliente, y aclarar pagos o
        incidentes.
      </p>
      <h3>Quién los ve y cuánto tiempo los guardamos</h3>
      <p>Las fotos se guardan cifradas. Las de INE, licencia y póliza solo las ve el administrador, y cada consulta queda registrada.</p>
      <p>
        Si tu solicitud se rechaza, borramos tus fotos en ese momento. Si se aprueba, conservamos tus documentos mientras tengas cuenta y
        los borramos al darte de baja. Las copias de respaldo pueden tardar más en eliminarse.
      </p>
      <p>
        Los avisos al cliente se envían por WhatsApp, de Meta, que recibe su teléfono, su nombre y el resumen del pedido. La clave de
        entrega no va en el mensaje: se ve en la página que abre su botón.
      </p>
      <p>El mapa es de OpenStreetMap: al mostrarlo, tu navegador le pide las imágenes de la zona que ves.</p>
      <h3>Tus derechos</h3>
      <p>Puedes pedir ver, corregir o borrar tus datos, u oponerte a su uso, con el medio de contacto del responsable.</p>
      <a className="volver" href="#/solicitud">Ir a la solicitud</a>
    </article>
  )
}
