import { urlCatalogo } from '../../imagenes.js'
import CampoFoto from '../CampoFoto.jsx'
import Confirmacion from '../admin/Confirmacion.jsx'

/** Foto pública que se guarda al elegirla. @param guardar recibe el JPEG en base64, o null para quitarla */
export default function FotoCatalogo({ id, etiqueta, ruta, guardar }) {
  return (
    <>
      <CampoFoto id={id} etiqueta={etiqueta} url={urlCatalogo(ruta)} alCambiar={guardar} />
      {ruta && (
        <Confirmacion
          key={ruta}
          textoAbrir="Quitar foto"
          pregunta="Los clientes dejarán de verla."
          textoConfirmar="Confirmar: quitar"
          alConfirmar={() => guardar(null)}
        />
      )}
    </>
  )
}
