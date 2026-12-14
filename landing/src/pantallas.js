// Pantallas de ejemplo, inspiradas en las de frontend/src/pantallas. Son decorativas (aria-hidden): el texto está en index.html.

const estrella = (llena) => `<svg viewBox="0 0 24 24" class="${llena ? '' : 'no'}"><path d="M12 2.5l2.9 6.2 6.8.8-5 4.6 1.3 6.7L12 17.5l-6 3.3 1.3-6.7-5-4.6 6.8-.8z"/></svg>`
const estrellas = (n) => `<div class="est">${[1, 2, 3, 4, 5].map((i) => estrella(i <= n)).join('')}</div>`
const etapas = (hechas) => `<div class="etapas">${['Aceptado', 'En preparación', 'En camino', 'Entregado'].map((t, i) => `<span class="${i < hechas ? 'on' : ''}">${t}</span>`).join('')}</div>`
const CALLE = 'M60 250 C60 205 92 206 118 190 S126 122 160 110 S214 96 224 62'

export const PASOS = [
  `<h4>¿Qué se te antoja?</h4><div class="busca">Buscar negocios o productos</div>
   <div class="fichas"><span class="on">Todo</span><span>Comida</span><span>Farmacia</span><span>Tienda</span></div>
   <div class="tj"><img class="foto" src="/fotos/tacos-480.webp" alt="" loading="lazy"><div class="fl"><b>Tacos La Esquina</b><span class="ok">Abierto</span></div><small>25–35 min · Envío desde $20</small></div>
   <div class="tj"><img class="foto" src="/fotos/pan-480.webp" alt="" loading="lazy"><div class="fl"><b>Pan de Casa</b><span class="ok">Abierto</span></div><small>20–30 min · Envío desde $20</small></div>`,
  `<h4>Tu pedido</h4><p>Tacos La Esquina</p>
   <div class="tj">${etapas(2)}<small>Listo como a las 8:20</small></div>
   <div class="tj"><div class="fl"><span>1 Orden de tacos</span><b>$65</b></div><div class="fl"><span>1 Agua de jamaica</span><b>$20</b></div><div class="fl"><span>Envío</span><b>$25</b></div><div class="fl"><span>Cuota de servicio</span><b>$5</b></div></div>
   <div class="tj"><div class="fl"><span>Pagas en efectivo</span><span class="total">$115</span></div></div>`,
  `<svg class="mapa" viewBox="0 0 280 400" preserveAspectRatio="xMidYMid slice"><rect width="280" height="400" fill="#dfeaf7"/>
   <path d="M-10 300 C80 280 90 330 290 290 V420 H-10z" fill="#cfe3d2"/>
   <g stroke="#fff" stroke-linecap="round" fill="none"><path d="M60-10V410M160-10V410M-10 250H290M-10 110H290M224-10V410" stroke-width="13"/><path d="M-10 180H290M110-10V410M-10 330H290M-10 50H290" stroke-width="7"/></g>
   <path class="ruta" d="${CALLE}" pathLength="100" fill="none" stroke="#0785f9" stroke-width="8" stroke-linecap="round"/>
   <g transform="translate(224 62)"><circle r="17" fill="#071f50"/><path d="M-8 1 0-7 8 1M-5.5-1V7H5.5V-1" fill="none" stroke="#fff" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/></g>
   <g class="viajero" style="offset-path:path('${CALLE}');offset-distance:55%;offset-rotate:0deg"><circle r="19" fill="#fff"/><circle r="14.5" fill="#0562cf"/><g fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round"><circle cx="-6" cy="4" r="3"/><circle cx="6" cy="4" r="3"/><path d="M-6 4-2-3H3L6 4"/></g></g></svg>
   <div class="hoja"><h4>Ya casi llega</h4><p>Tu repartidor viene en camino con tu pedido.</p><div class="bt sec">Escribirle por chat</div></div>`,
  `<h4>Tu clave de entrega</h4><p>Dísela al repartidor cuando tengas tu pedido en la mano.</p>
   <div class="tj centro"><div class="num"><b>4</b><b>8</b><b>2</b><b>7</b></div></div>
   <div class="tj">${etapas(3)}</div>
   <div class="tj"><div class="fl"><span>Pagas en efectivo</span><span class="total">$115</span></div></div>`,
]

export const PANTALLAS = {
  opciones: `<img class="foto alta" src="/fotos/hamburguesa-480.webp" alt="" loading="lazy"><h4>Hamburguesa con papas</h4><p>Elige tamaño</p><div class="tj ops"><div class="on">Sencilla</div><div>Doble<b>+$25</b></div></div><p>Extras</p><div class="tj ops"><div class="on">Queso<b>+$10</b></div><div>Tocino<b>+$15</b></div></div><div class="bt">Agregar · $95</div>`,
  programar: `<h4>¿Cuándo lo quieres?</h4><div class="tj ops"><div>Lo antes posible</div><div class="on">Programar para hoy</div></div><p>Elige la hora</p><div class="fichas"><span>2:00 p.m.</span><span>2:30 p.m.</span><span class="on">3:00 p.m.</span><span>3:30 p.m.</span><span>4:00 p.m.</span><span>4:30 p.m.</span></div><div class="tj"><b>Hoy a las 3:00 p.m.</b><small>El negocio lo prepara a tiempo y buscamos repartidor un poco antes.</small></div><div class="bt">Continuar</div>`,
  chat: `<h4>Tu repartidor</h4><p>Lleva tu pedido</p><div class="glb">Hola, ya recogí tu pedido.</div><div class="glb yo">¡Gracias! Es la casa azul, frente a la cancha.</div><div class="glb">Ya la ubiqué. Llego en 5 minutos.</div><div class="glb yo">Aquí te espero en la puerta.</div><div class="busca">Escribe un mensaje</div>`,
  calificar: `<h4>¿Cómo estuvo?</h4><p>Tu pedido ya se entregó</p><div class="tj centro"><b>Tacos La Esquina</b>${estrellas(5)}</div><div class="tj centro"><b>Tu repartidor</b>${estrellas(4)}</div><div class="busca">Todo llegó caliente y completo.</div><div class="bt">Enviar calificación</div>`,
}

const palomita = '<svg class="hecho" viewBox="0 0 48 48"><circle cx="24" cy="24" r="24"/><path d="M14 25l7 7 14-15"/></svg>'
const productos = '<div class="tj"><b>2 Orden de tacos</b><b>1 Agua de jamaica</b><small>Nota: sin cebolla, por favor</small></div>'
const fotoTacos = '<img class="foto alta" src="/fotos/tacos-480.webp" alt="" loading="lazy">'

/** Los tres momentos de cada sección, en el mismo orden que sus pasos en index.html. */
export const MUESTRAS = {
  negocio: [
    `<h4>Pedido nuevo</h4><p>Responde en menos de 10 minutos</p><div class="tj"><div class="fl"><span>2 Orden de tacos</span><b>$130</b></div><div class="fl"><span>1 Agua de jamaica</span><b>$20</b></div><small>Nota: sin cebolla, por favor</small><div class="fl"><b>Productos</b><span class="total">$150</span></div></div><p>Estará listo en</p><div class="fichas"><span>15 min</span><span class="on">20 min</span><span>30 min</span></div><div class="bt">Aceptar pedido</div><div class="bt sec">No puedo atenderlo</div>`,
    `<h4>En preparación</h4><p>Listo como a las 8:20</p>${fotoTacos}${productos}<div class="bt">Ya está listo</div>`,
    `<h4>Ya vienen por él</h4><p>El repartidor está por llegar a tu negocio.</p><div class="tj centro">${palomita}<b>Pedido listo</b><small>2 Orden de tacos<br>1 Agua de jamaica</small></div><div class="tj"><div class="fl"><span>El repartidor te paga</span><span class="total">$150</span></div></div>`,
  ],
  repartidor: [
    `<h4>Disponibles</h4><div class="tj"><div class="fl"><b>Tacos La Esquina</b><span class="ok">Prioritario</span></div><small>Entrega a 2 km</small><div class="fl"><span>Ganas</span><span class="total">$47</span></div><div class="bt">Tomar pedido</div></div><div class="tj"><div class="fl"><b>Farmacia del Centro</b></div><small>Entrega a 1 km</small><div class="fl"><span>Ganas</span><span class="total">$18</span></div><div class="bt sec">Tomar pedido</div></div>`,
    `<h4>Recoge el pedido</h4><p>Tacos La Esquina</p>${fotoTacos}${productos}<div class="tj"><div class="fl"><span>Pagas al negocio</span><span class="total">$150</span></div></div><div class="bt">Ya lo recogí</div>`,
    `<h4>¡Entregado!</h4><p>Buen trabajo. Ya puedes tomar otro.</p><div class="tj centro">${palomita}<b>Ganaste</b><span class="total">$47</span><small>Con todo y propina</small></div><div class="bt">Ver más pedidos</div>`,
  ],
}
