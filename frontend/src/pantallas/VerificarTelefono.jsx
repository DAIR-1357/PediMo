import { useRef, useState } from 'react'
import Campo from '../componentes/Campo.jsx'
import { enlacePrivacidad } from '../plataforma.js'
import { Paso, PasoCodigo } from './PasosCodigo.jsx'

/**
 * Comprueba el teléfono con un código de WhatsApp. No sirve para entrar: es para poder llamar a la persona.
 * @param motivo por qué se pide
 * @param pedirCodigo (telefono) => Promise. @param verificar (telefono, codigo) => Promise: lo guarda en la cuenta
 * @param alTerminar el teléfono ya quedó guardado. @param alCancelar sin él, no se puede cerrar
 */
export default function VerificarTelefono({ motivo, pedirCodigo, verificar, alTerminar, alCancelar }) {
  const campo = useRef(null)
  const [telefono, setTelefono] = useState('')
  const [paso, setPaso] = useState(null) // { recienEnviado }: falta escribir el código

  function leer() {
    const numero = campo.current.value.trim()
    if (numero === '') throw new Error('Escribe tu teléfono')
    return numero
  }

  function seguir(numero, recienEnviado) {
    setTelefono(numero)
    setPaso({ recienEnviado })
  }

  if (paso) {
    return (
      <PasoCodigo
        enviadoA={`al WhatsApp ${telefono}`}
        ayuda="Revisa que el número sea correcto y tenga WhatsApp."
        textoCambiar="Cambiar número"
        recienEnviado={paso.recienEnviado}
        verificar={async (codigo) => {
          if (codigo.trim() === '') throw new Error('Escribe el código que te llegó por WhatsApp')
          await verificar(telefono, codigo)
          alTerminar()
        }}
        reenviar={() => pedirCodigo(telefono)}
        alCambiar={() => setPaso(null)}
      />
    )
  }
  return (
    <Paso
      titulo="Verifica tu teléfono"
      texto="Enviar código"
      enviar={async () => {
        const numero = leer()
        await pedirCodigo(numero)
        seguir(numero, true)
      }}
      pie={({ ocupado, ejecutar }) => (
        <>
          {/* Al abrir WhatsApp, algunos teléfonos vuelven a cargar esta página. */}
          <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={() => ejecutar(() => seguir(leer(), false))}>
            Ya tengo un código
          </button>
          {alCancelar && <button type="button" className="boton boton-secundario" disabled={ocupado} onClick={alCancelar}>Volver</button>}
        </>
      )}
    >
      <p>{motivo}</p>
      <Campo
        id="telefono-verificar" etiqueta="Teléfono con WhatsApp" ayuda="10 dígitos. Te enviaremos un código"
        ref={campo} type="tel" autoComplete="tel-national" defaultValue={telefono}
      />
      <p className="nota">
        Consulta cómo usamos tus datos en el <a href={enlacePrivacidad()} target="_blank" rel="noreferrer">aviso de privacidad</a>.
      </p>
    </Paso>
  )
}
