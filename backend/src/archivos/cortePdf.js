// Comprobante de un corte guardado, en PDF tamaño carta. Los montos son los del corte: aquí no se calcula nada.
// No es una factura, y lo dice.

const PDFDocument = require("pdfkit");
const { aPesos } = require("../calculos/dinero");
const { fechaLarga } = require("../semana");

const MARGEN = 50;
const ANCHO = 612 - MARGEN * 2; // carta
const COLUMNAS = [["Pedido", 0, 80, "left"], ["Día", 80, 232, "left"], ["Venta", 312, 100, "right"], ["Comisión", 412, 100, "right"]];

const pesos = (centavos) => `$${aPesos(centavos)}`;
const dia = (texto) => fechaLarga(new Date(`${texto}T00:00:00.000Z`));

/**
 * @param negocio { nombre }
 * @param corte lo que devuelve consultarCorte().datos, ya guardado
 * @param pedidos los que cobró: [{ id, dia: "AAAA-MM-DD", montoComidaCentavos, comisionCentavos }]
 * @returns Promise<Buffer>
 */
function cortePdf({ negocio, corte, pedidos, emitido }) {
  const doc = new PDFDocument({ size: "LETTER", margin: MARGEN, info: { Title: `Corte de ${negocio.nombre}`, Author: "Pedimo", CreationDate: emitido } });
  const partes = [];
  const listo = new Promise((resolver, rechazar) => {
    doc.on("data", (p) => partes.push(p));
    doc.on("end", () => resolver(Buffer.concat(partes)));
    doc.on("error", rechazar);
  });

  /** Un renglón con sus columnas a la misma altura; abre otra página si no cabe. */
  function renglon(celdas, columnas, negrita = false) {
    doc.font(negrita ? "Helvetica-Bold" : "Helvetica").fontSize(10);
    if (doc.y + 18 > doc.page.height - MARGEN) doc.addPage();
    const { y } = doc;
    celdas.forEach((texto, i) => {
      const [, x, width, align] = columnas[i];
      doc.text(texto, MARGEN + x, y, { width, align, lineBreak: false });
    });
    doc.x = MARGEN;
    doc.y = y + 18;
  }
  const monto = (nombre, centavos, negrita) => renglon([nombre, pesos(centavos)], [["", 0, 380, "left"], ["", 380, ANCHO - 380, "right"]], negrita);
  const titulo = (texto) => doc.moveDown(0.8).font("Helvetica-Bold").fontSize(12).text(texto, MARGEN).moveDown(0.4);

  doc.font("Helvetica-Bold").fontSize(18).text("Pedimo").fontSize(13).text("Corte semanal").moveDown(0.5);
  doc.font("Helvetica").fontSize(10).text(negocio.nombre).text(`Del ${dia(corte.periodoInicio)} al ${dia(corte.periodoFin)}`);
  doc.text(corte.estado === "PAGADO" ? "Pagado" : `Pendiente. Plazo de pago: ${dia(corte.plazoPago)}`);

  titulo("Resumen");
  monto(`Ventas (${corte.entregados.pedidos})`, corte.entregados.montoComidaCentavos);
  monto("Comisión de la semana", corte.comisionCentavos);
  if (corte.ivaCentavos > 0) monto("IVA de la comisión", corte.ivaCentavos);
  if (corte.cargosCentavos > 0) monto("Reembolsos a clientes", corte.cargosCentavos);
  if (corte.retencionIsrCentavos > 0) monto("Retención de ISR", corte.retencionIsrCentavos);
  if (corte.retencionIvaCentavos > 0) monto("Retención de IVA", corte.retencionIvaCentavos);
  if (corte.compensacionesCentavos > 0) monto("Pedidos sin repartidor que te cubre Pedimo", corte.compensacionesCentavos);
  if (corte.descuentosCentavos > 0) monto("Descuentos por reclamos", corte.descuentosCentavos);
  if (corte.saldoAnteriorCentavos > 0) monto("Saldo a favor del corte anterior", corte.saldoAnteriorCentavos);
  if (corte.comidaTarjetaCentavos > 0) monto("Productos pagados con tarjeta (los cobró Pedimo)", corte.comidaTarjetaCentavos);
  if (corte.pagoAlNegocioCentavos > 0) monto("Pedimo paga al negocio", corte.pagoAlNegocioCentavos, true);
  else monto("El negocio paga a Pedimo", corte.aPagarCentavos, true);
  if (corte.saldoAFavorCentavos > 0) monto("Saldo a favor del negocio", corte.saldoAFavorCentavos);

  titulo("Pedidos");
  renglon(COLUMNAS.map(([nombre]) => nombre), COLUMNAS, true);
  for (const p of pedidos) renglon([String(p.id), dia(p.dia), pesos(p.montoComidaCentavos), pesos(p.comisionCentavos)], COLUMNAS);

  doc.moveDown(1).font("Helvetica").fontSize(9).text("Este comprobante no es una factura.", MARGEN, doc.y, { width: ANCHO });
  doc.end();
  return listo;
}

module.exports = { cortePdf };
