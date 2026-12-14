// Factura de la comisión de un corte. El negocio la pide y el administrador la hace en otro sistema: aquí no se timbra
// ni se calculan impuestos. Se factura la comisión que sí se cobró: la del corte menos los descuentos por reclamos, y el IVA
// que se guardó en ese corte.

const { aCentavos } = require("./calculos/dinero");
const { ErrorEntrada, fechaISO, leerTexto } = require("./entrada");

const MAXIMO_ARCHIVO = 1024 * 1024;

/** Catálogo del SAT: los que puede tener un negocio. */
const REGIMENES = Object.freeze({
  601: "General de Ley Personas Morales",
  603: "Personas Morales con Fines no Lucrativos",
  606: "Arrendamiento",
  612: "Personas Físicas con Actividades Empresariales y Profesionales",
  616: "Sin obligaciones fiscales",
  621: "Incorporación Fiscal",
  625: "Actividades Empresariales por Plataformas Tecnológicas",
  626: "Régimen Simplificado de Confianza",
});
/** 12 caracteres: persona moral. 13: persona física. */
const RFC = /^[A-ZÑ&]{3,4}\d{6}[A-Z0-9]{3}$/;
const DE_MORAL = ["601", "603"];
const DE_AMBAS = ["626"];

function leerDatosFiscales(cuerpo) {
  const c = cuerpo ?? {};
  const rfc = leerTexto(c.rfc, "el RFC", 20).toUpperCase().replace(/[\s-]/g, "");
  if (!RFC.test(rfc)) throw new ErrorEntrada("Revisa el RFC: son 12 o 13 letras y números");
  const razonSocial = leerTexto(c.razonSocial, "el nombre o razón social", 200);
  const { regimen } = c;
  if (typeof regimen !== "string" || !Object.hasOwn(REGIMENES, regimen)) throw new ErrorEntrada("Elige tu régimen fiscal");
  if (!DE_AMBAS.includes(regimen) && DE_MORAL.includes(regimen) !== (rfc.length === 12)) {
    throw new ErrorEntrada("Ese régimen no corresponde a tu RFC: con 12 caracteres es de una empresa y con 13, de una persona");
  }
  const codigoPostal = typeof c.codigoPostal === "string" ? c.codigoPostal.trim() : "";
  if (!/^\d{5}$/.test(codigoPostal)) throw new ErrorEntrada("El código postal debe tener 5 dígitos");
  return { rfc, razonSocial, regimen, codigoPostal };
}

const montoFacturable = (corte) => Math.max(0, aCentavos(corte.comisionTotal) - aCentavos(corte.descuentos));

/** Sin los archivos. */
const CAMPOS_FACTURA = {
  id: true, estado: true, monto: true, iva: true, rfc: true, razonSocial: true, regimen: true, codigoPostal: true, solicitadaEn: true, listaEn: true,
  corte: { select: { periodoInicio: true, periodoFin: true } },
};

const presentarFactura = (f) => ({
  id: f.id,
  estado: f.estado,
  montoCentavos: aCentavos(f.monto), // sin IVA
  ivaCentavos: aCentavos(f.iva), // 0: ese corte no lo cobró
  semana: fechaISO(f.corte.periodoInicio),
  semanaFin: fechaISO(f.corte.periodoFin),
  rfc: f.rfc,
  razonSocial: f.razonSocial,
  regimen: f.regimen,
  regimenNombre: REGIMENES[f.regimen] ?? f.regimen,
  codigoPostal: f.codigoPostal,
  solicitadaEn: f.solicitadaEn.toISOString(),
  listaEn: f.listaEn?.toISOString() ?? null,
});

function leerArchivo(valor, nombre, esValido) {
  if (typeof valor !== "string" || valor === "") throw new ErrorEntrada(`Falta el ${nombre} de la factura`);
  const contenido = Buffer.from(valor, "base64");
  if (contenido.length > MAXIMO_ARCHIVO) throw new ErrorEntrada(`El ${nombre} pesa más de 1 MB`);
  if (contenido.toString("base64") !== valor || !esValido(contenido)) throw new ErrorEntrada(`Ese archivo no es el ${nombre} de una factura`);
  return contenido;
}

const esPdf = (b) => b.subarray(0, 5).toString("latin1") === "%PDF-";
const esXml = (b) => /^\uFEFF?\s*</.test(b.subarray(0, 200).toString("utf8")) && /<(\w+:)?Comprobante[\s>]/.test(b.toString("utf8"));

/** @returns { pdf, xml } sin cifrar. Solo evita subir otro archivo por error: no comprueba la factura ante el SAT. */
const leerArchivos = (cuerpo) => ({ pdf: leerArchivo(cuerpo?.pdf, "PDF", esPdf), xml: leerArchivo(cuerpo?.xml, "XML", esXml) });

module.exports = { REGIMENES, CAMPOS_FACTURA, leerArchivos, leerDatosFiscales, montoFacturable, presentarFactura };
