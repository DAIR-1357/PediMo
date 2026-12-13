// Ticket de un pedido para la cocina, en 58 u 80 mm. Es una página que se manda a imprimir sola: la impresora ya debe estar
// instalada en el equipo. Sin teléfono ni dirección del cliente: el papel se queda en la bolsa o en la basura.

const crypto = require("node:crypto");
const { aPesos } = require("../calculos/dinero");

const ANCHOS = Object.freeze([58, 80]); // mm

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const e = (texto) => String(texto).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const hora = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const diaHora = new Intl.DateTimeFormat("es-MX", { timeZone: "America/Mexico_City", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

function pago(p) {
  if (p.metodoPago === "TARJETA" || p.pagadoAnticipado) return "YA PAGADO";
  return `El repartidor te paga $${aPesos(p.montoComidaCentavos)}`;
}

function producto(p) {
  const opciones = p.opciones.map((o) => `<div class="detalle">${e(o.grupo ? `${o.grupo}: ${o.nombre}` : o.nombre)}</div>`).join("");
  return `<li><strong>${p.cantidad} × ${e(p.nombre)}</strong>${opciones}${p.notas ? `<div class="detalle nota">${e(p.notas)}</div>` : ""}</li>`;
}

/** @param pedido el de presentarPedido() en rutas/restaurante.js. @returns archivo para src/descargas.js */
function comandaHtml({ negocio, pedido: p, ancho }) {
  const nonce = crypto.randomBytes(16).toString("base64");
  const contenido = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Pedido ${p.id}</title>
<style nonce="${nonce}">
@page { margin: 0; } /* el tamaño del papel lo pone la impresora */
* { box-sizing: border-box; }
body { width: ${ancho}mm; margin: 0; padding: 3mm; font: ${ancho === 58 ? 12 : 14}px/1.35 Arial, sans-serif; color: #000; background: #fff; overflow-wrap: anywhere; }
h1 { margin: 2mm 0; font-size: 2em; line-height: 1.1; }
p { margin: 1mm 0; }
ul { margin: 2mm 0; padding: 2mm 0; list-style: none; border: solid #000; border-width: 1px 0; }
li { margin: 1.5mm 0; }
.detalle { padding-left: 4mm; }
.nota { font-weight: bold; }
button { margin-top: 4mm; padding: 3mm; width: 100%; font: inherit; }
@media print { button { display: none; } }
</style></head><body>
<p>${e(negocio.nombre)}</p>
<h1>Pedido ${p.id}</h1>
<p>${diaHora.format(new Date(p.creadoEn))}</p>
<p><strong>${p.tipoEntrega === "RECOGER" ? "EL CLIENTE PASA POR ÉL" : "A DOMICILIO"}</strong></p>
${p.programadoPara ? `<p><strong>Entregar a las ${hora.format(new Date(p.programadoPara))}</strong></p>` : ""}
${p.listoEstimado ? `<p><strong>Listo a las ${hora.format(new Date(p.listoEstimado))}</strong></p>` : ""}
<p>${e(p.clienteNombre)}</p>
<ul>${p.productos.map(producto).join("")}</ul>
${p.notas ? `<p class="nota">Notas: ${e(p.notas)}</p>` : ""}
<p>${pago(p)}</p>
<button type="button" id="imprimir">Imprimir</button>
<script nonce="${nonce}">document.getElementById("imprimir").onclick = () => print(); addEventListener("load", () => print());</script>
</body></html>`;
  return {
    nombre: null,
    tipo: "text/html; charset=utf-8",
    contenido,
    encabezados: { "Content-Security-Policy": `default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'` },
  };
}

module.exports = { ANCHOS, comandaHtml };
