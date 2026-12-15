import { useState } from 'react'
import Aviso from '../componentes/Aviso.jsx'
import Datos from '../componentes/Datos.jsx'
import Identidad from '../componentes/Identidad.jsx'
import Secciones from '../componentes/Secciones.jsx'
import { formatoFecha } from '../formato.js'
import { textoVehiculo } from '../solicitud.js'
import CampoFoto from './CampoFoto.jsx'
import FotoRemota from './FotoRemota.jsx'
import { useAccion } from './useAccion.js'

const CAMPOS = {
  MOTOCICLETA: [['marca', 'Marca'], ['modelo', 'Modelo'], ['color', 'Color']],
  BICICLETA: [['marca', 'Marca (opcional)'], ['color', 'Color']],
}

const etiquetaDe = (tipo, tipoVehiculo) => (tipo === 'ROSTRO' ? 'Tu rostro' : `Tu ${textoVehiculo(tipoVehiculo).toLowerCase()}`)

/**
 * Fotos y características del vehículo. La primera vez las fotos son obligatorias; después, la que no se cambia se conserva.
 * @param guardar recibe { marca?, modelo?, color?, fotos }
 */
function FormularioPerfil({ perfil, textoGuardar, guardar, alCancelar }) {
  const [fotos, setFotos] = useState({})
  const { ocupado, error, ejecutar } = useAccion()
  const { tipoVehiculo } = perfil
  const tipos = tipoVehiculo ? ['ROSTRO', 'VEHICULO'] : ['ROSTRO'] // las altas manuales no tienen vehículo registrado
  const campos = CAMPOS[tipoVehiculo] ?? []

  function enviar(evento) {
    evento.preventDefault()
    const valores = Object.fromEntries(new FormData(evento.currentTarget))
    ejecutar(async () => {
      // Antes de subir las fotos, para no enterarse después de que faltaba algo.
      for (const tipo of tipos) {
        if (!fotos[tipo] && !perfil.fotos.some((f) => f.tipo === tipo)) throw new Error(`Falta la foto: ${etiquetaDe(tipo, tipoVehiculo)}`)
      }
      for (const [nombre, texto] of campos) {
        if (valores[nombre].trim() === '' && !texto.includes('opcional')) throw new Error(`Falta: ${texto}`)
      }
      await guardar({ ...valores, fotos: Object.entries(fotos).map(([tipo, imagen]) => ({ tipo, imagen })) })
    })
  }

  return (
    <form className="formulario" aria-label="Perfil" onSubmit={enviar} noValidate>
      {tipos.map((tipo) => (
        <CampoFoto
          key={tipo}
          id={`foto-${tipo}`}
          etiqueta={etiquetaDe(tipo, tipoVehiculo)}
          frontal={tipo === 'ROSTRO'}
          imagen={fotos[tipo]}
          alCambiar={(imagen) => setFotos((f) => ({ ...f, [tipo]: imagen }))}
        />
      ))}
      {campos.map(([nombre, texto]) => (
        <div key={nombre} className="campo">
          <label htmlFor={nombre}>{texto}</label>
          <input id={nombre} name={nombre} defaultValue={perfil[nombre] ?? ''} maxLength={40} autoComplete="off" />
        </div>
      ))}
      {perfil.fotos.some((f) => f.tipo === 'ROSTRO') && <p className="nota">Si cambias la foto de tu rostro, la revisamos antes. Mientras, se queda la actual.</p>}
      {error && <p className="texto-error" role="alert">{error}</p>}
      <button type="submit" className="boton" disabled={ocupado}>{ocupado ? 'Guardando…' : textoGuardar}</button>
      {alCancelar && <button type="button" className="boton boton-secundario" onClick={alCancelar}>Volver</button>}
    </form>
  )
}

/** Primera vez que entra, antes de ver pedidos. */
export function CompletarPerfil({ perfil, guardar }) {
  return (
    <section className="tarjeta" aria-label="Completa tu perfil">
      <h2>Hola, {perfil.nombre}</h2>
      <p>Completa tu perfil para empezar a recibir pedidos. Quítate el casco y los lentes para la foto de tu rostro.</p>
      <FormularioPerfil perfil={perfil} textoGuardar="Guardar y ver pedidos" guardar={guardar} />
    </section>
  )
}

/** Una sección sin datos no aparece: en bicicleta no hay documentos y las altas manuales no tienen vehículo. */
function seccionesDe(perfil, obtenerFoto) {
  const { telefono, tipoVehiculo, marca, modelo, color, placas, licenciaVence, seguroVence, fotos } = perfil
  const secciones = [['datos', 'Datos', <Datos filas={[['Teléfono', telefono]]} />]]
  if (tipoVehiculo) {
    const filas = [['Tipo', textoVehiculo(tipoVehiculo)], ['Marca', marca], ['Modelo', modelo], ['Color', color], ['Placas', placas]]
    secciones.push(['vehiculo', 'Vehículo', <Datos filas={filas} />])
  }
  if (licenciaVence || seguroVence) {
    const filas = [
      ['Vence tu licencia', licenciaVence && formatoFecha(licenciaVence)],
      ['Vence tu seguro', seguroVence && formatoFecha(seguroVence)],
    ]
    secciones.push(['documentos', 'Documentos', <Datos filas={filas} />])
  }
  if (fotos.length > 0) {
    secciones.push(['fotos', 'Fotos', (
      <div className="fotos">
        {fotos.map((f) => <FotoRemota key={f.id} foto={f} etiqueta={etiquetaDe(f.tipo, tipoVehiculo)} obtener={obtenerFoto} />)}
      </div>
    )])
  }
  return secciones
}

/** Pantalla "Mi perfil" del repartidor. */
export default function Perfil({ perfil, resumen, guardar, obtenerFoto }) {
  const [editando, setEditando] = useState(false)
  return (
    <section className="tarjeta" aria-label="Mi perfil">
      <Identidad nombre={perfil.nombre} resumen={resumen} Nombre="h2" />
      {perfil.cambioRostro?.estado === 'PENDIENTE' && <Aviso>Estamos revisando tu foto nueva. Mientras, se queda la actual.</Aviso>}
      {perfil.cambioRostro?.estado === 'RECHAZADA' && <Aviso tipo="error">No aceptamos tu foto nueva: {perfil.cambioRostro.motivoRechazo}</Aviso>}
      {editando ? (
        <FormularioPerfil
          perfil={perfil}
          textoGuardar="Guardar perfil"
          guardar={async (datos) => {
            await guardar(datos)
            setEditando(false)
          }}
          alCancelar={() => setEditando(false)}
        />
      ) : (
        <>
          <Secciones etiqueta="Secciones del perfil" secciones={seccionesDe(perfil, obtenerFoto)} />
          <button type="button" className="boton" onClick={() => setEditando(true)}>Editar perfil</button>
          <p className="nota">Para cambiar otros datos, habla con el administrador.</p>
        </>
      )}
    </section>
  )
}
