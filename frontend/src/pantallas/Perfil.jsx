import { useState } from 'react'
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

/** Perfil del repartidor en Configuración. */
export default function Perfil({ perfil, guardar, obtenerFoto }) {
  const [editando, setEditando] = useState(false)
  if (editando) {
    return (
      <FormularioPerfil
        perfil={perfil}
        textoGuardar="Guardar perfil"
        guardar={async (datos) => {
          await guardar(datos)
          setEditando(false)
        }}
        alCancelar={() => setEditando(false)}
      />
    )
  }
  const { tipoVehiculo, marca, modelo, color, placas, licenciaVence, seguroVence } = perfil
  return (
    <>
      <p><strong>{perfil.nombre}</strong></p>
      <p>Teléfono: {perfil.telefono}</p>
      {tipoVehiculo && <p>{[textoVehiculo(tipoVehiculo), marca, modelo, color].filter(Boolean).join(', ')}</p>}
      {placas && <p>Placas: {placas}</p>}
      {licenciaVence && <p>Vence tu licencia: {formatoFecha(licenciaVence)}</p>}
      {seguroVence && <p>Vence tu seguro: {formatoFecha(seguroVence)}</p>}
      <div className="fotos">
        {perfil.fotos.map((f) => <FotoRemota key={f.id} foto={f} etiqueta={etiquetaDe(f.tipo, tipoVehiculo)} obtener={obtenerFoto} />)}
      </div>
      <button type="button" className="boton" onClick={() => setEditando(true)}>Editar perfil</button>
      <p className="nota">Para cambiar otros datos, habla con el administrador.</p>
    </>
  )
}
