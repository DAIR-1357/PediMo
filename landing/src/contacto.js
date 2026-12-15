// Formulario de contacto. Lo recibe el backend (POST /api/contacto) y se lee en el panel, en Mensajes.

const ESPERA_MS = 15_000
const CAMPOS = ['nombre', 'telefono', 'correo', 'motivo', 'mensaje']
const $ = (id) => document.getElementById(id)

/** Lo mismo que exige el servidor, para avisar antes. @returns { campo: mensaje } */
function revisar({ nombre, telefono, correo, mensaje }) {
  const errores = {}
  if (!nombre) errores.nombre = 'Escribe tu nombre'
  if (telefono && !/^(?:521?)?\d{10}$/.test(telefono.replace(/[\s().+-]/g, ''))) errores.telefono = 'Debe tener 10 dígitos'
  if (correo && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(correo)) errores.correo = 'Revisa tu correo'
  if (!telefono && !correo) errores.telefono = 'Escribe tu teléfono o tu correo'
  if (!mensaje) errores.mensaje = 'Escribe tu mensaje'
  return errores
}

/** @param api dirección del servidor, sin diagonal al final */
export function activarFormulario(api) {
  const formulario = $('formulario')
  const enviado = $('enviado')
  const boton = formulario.querySelector('[type=submit]')
  const controles = (campo) => formulario.querySelectorAll(`[name=${campo}]`)

  function mostrar(campo, texto = '') {
    const p = $(`e-${campo}`)
    p.textContent = texto
    p.hidden = !texto
    if (campo !== 'general') for (const c of controles(campo)) c.setAttribute('aria-invalid', Boolean(texto))
  }
  function mostrarErrores(errores) {
    for (const campo of CAMPOS) mostrar(campo, errores[campo])
    const primero = CAMPOS.find((campo) => errores[campo])
    if (primero) controles(primero)[0].focus()
  }
  formulario.addEventListener('input', ({ target }) => {
    if (CAMPOS.includes(target.name)) mostrar(target.name)
    if (target.name === 'correo' && target.value) mostrar('telefono')
  })

  formulario.addEventListener('submit', async (e) => {
    e.preventDefault()
    const datos = Object.fromEntries([...new FormData(formulario)].map(([k, v]) => [k, v.trim()]))
    const errores = revisar(datos)
    mostrar('general')
    mostrarErrores(errores)
    if (Object.keys(errores).length > 0) return
    boton.disabled = true
    boton.textContent = 'Enviando…'
    try {
      const r = await fetch(`${api}/api/contacto`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(datos), signal: AbortSignal.timeout(ESPERA_MS),
      })
      const respuesta = await r.json().catch(() => null)
      if (r.ok && respuesta?.ok) {
        formulario.reset()
        formulario.hidden = true
        enviado.hidden = false
        enviado.focus({ preventScroll: true })
      } else if (CAMPOS.includes(respuesta?.campo)) mostrarErrores({ [respuesta.campo]: respuesta.error })
      else mostrar('general', r.status < 500 && respuesta?.error ? respuesta.error : 'No pudimos enviar tu mensaje. Intenta de nuevo en un momento.')
    } catch {
      mostrar('general', 'No hay conexión con Pedimo. Tu mensaje sigue aquí: revisa tu señal e intenta de nuevo.')
    } finally {
      boton.disabled = false
      boton.textContent = 'Enviar mensaje'
    }
  })

  $('otro-mensaje').addEventListener('click', () => {
    enviado.hidden = true
    formulario.hidden = false
    $('c-nombre').focus()
  })
  formulario.hidden = false
}
