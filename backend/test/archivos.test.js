// CSV, ticket, descargas con vencimiento y lectura de datos fiscales, sin base.

const { describe, test } = require("node:test");
const assert = require("node:assert/strict");
const { aCsv } = require("../src/archivos/csv");
const { comandaHtml } = require("../src/archivos/comandaHtml");
const { cortePdf } = require("../src/archivos/cortePdf");
const { crearDescargas, MAX_ARCHIVOS, MAX_BYTES, VIGENCIA_MS } = require("../src/descargas");
const { leerArchivos, leerDatosFiscales } = require("../src/facturas");

test("el CSV abre con acentos, protege comas y comillas, y no ejecuta fórmulas", () => {
  assert.equal(aCsv([["Día", "a,b", 'di "ya"'], ["=1+1", "-5.00", "@x"]]), '\uFEFFDía,"a,b","di ""ya"""\r\n\'=1+1,-5.00,\'@x\r\n');
});

describe("ticket para la cocina", () => {
  const pedido = {
    id: 7, creadoEn: "2026-12-14T18:00:00.000Z", tipoEntrega: "ENVIO", programadoPara: null, listoEstimado: "2026-12-14T18:30:00.000Z", clienteNombre: "<script>alert(1)</script>",
    clienteTelefono: "7471112233", clienteDireccion: "Calle 2", metodoPago: "EFECTIVO", pagadoAnticipado: false, montoComidaCentavos: 9050, notas: "Sin <b>sal</b>",
    productos: [{ cantidad: 2, nombre: "Taco & más", notas: "bien \"dorado\"", opciones: [{ grupo: "Salsa", nombre: "Verde" }] }],
  };
  const negocio = { nombre: "Fonda" };

  test("escapa lo que escribe el cliente y no lleva su teléfono ni su dirección", () => {
    const { contenido, encabezados, nombre } = comandaHtml({ negocio, pedido, ancho: 58 });
    assert.equal(nombre, null);
    assert.doesNotMatch(contenido, /<script>alert|<b>|7471112233|Calle 2/);
    for (const texto of ["Pedido 7", "2 × Taco &amp; más", "Salsa: Verde", "bien &quot;dorado&quot;", "A DOMICILIO", "Listo a las 12:30", "$90.50", "58mm"]) assert.ok(contenido.includes(texto), texto);
    const [, nonce] = /script-src 'nonce-([^']+)'/.exec(encabezados["Content-Security-Policy"]);
    assert.ok(contenido.includes(`<script nonce="${nonce}">`));
  });

  test("dice si ya está pagado y si pasan por él", () => {
    const { contenido } = comandaHtml({ negocio, pedido: { ...pedido, metodoPago: "TARJETA", tipoEntrega: "RECOGER" }, ancho: 80 });
    assert.match(contenido, /YA PAGADO/);
    assert.match(contenido, /EL CLIENTE PASA POR ÉL/);
  });
});

test("el PDF del corte sale completo aunque tenga varias hojas", async () => {
  const pedidos = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, dia: "2026-12-07", montoComidaCentavos: 30000, comisionCentavos: 3000 }));
  const corte = {
    periodoInicio: "2026-12-07", periodoFin: "2026-12-13", plazoPago: "2026-12-15", estado: "PENDIENTE", entregados: { pedidos: 120, montoComidaCentavos: 3600000 },
    comisionCentavos: 360000, descuentosCentavos: 0, saldoAnteriorCentavos: 0, comidaTarjetaCentavos: 0, pagoAlNegocioCentavos: 0, aPagarCentavos: 360000, saldoAFavorCentavos: 0,
  };
  const pdf = await cortePdf({ negocio: { nombre: "Fonda Ñandú" }, corte, pedidos, emitido: new Date("2026-12-14T18:00:00Z") });
  assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pdf.toString("latin1").match(/\/Type \/Page\b/g).length, 4);
});

test("el enlace vence a los 5 minutos y la memoria tiene tope", () => {
  let reloj = new Date("2026-12-14T18:00:00Z");
  const descargas = crearDescargas({ ahora: () => reloj });
  const guardar = (contenido) => descargas.guardar({ nombre: "a", tipo: "t", contenido }).split("/").at(-1);
  const primero = guardar("uno");
  assert.equal(String(descargas.leer(primero).contenido), "uno");
  assert.equal(descargas.leer("otro"), null);
  const tokens = Array.from({ length: MAX_ARCHIVOS }, () => guardar("x"));
  assert.equal(descargas.leer(primero), null);
  assert.ok(descargas.leer(tokens[0]) && descargas.leer(tokens.at(-1)));
  const grande = guardar(Buffer.alloc(MAX_BYTES));
  assert.ok(descargas.leer(grande));
  assert.equal(descargas.leer(tokens.at(-1)), null);
  tokens.push(guardar("y"));
  assert.equal(descargas.leer(grande), null);
  reloj = new Date(reloj.getTime() + VIGENCIA_MS);
  assert.equal(descargas.leer(tokens.at(-1)), null);
});

test("los datos fiscales se normalizan y se revisan", () => {
  const datos = { rfc: " gome-850101 ab1 ", razonSocial: " Ana Gómez ", regimen: "612", codigoPostal: "41000" };
  assert.deepEqual(leerDatosFiscales(datos), { rfc: "GOME850101AB1", razonSocial: "Ana Gómez", regimen: "612", codigoPostal: "41000" });
  assert.equal(leerDatosFiscales({ ...datos, rfc: "FON850101AB1", regimen: "601" }).rfc, "FON850101AB1");
  for (const malo of [{ rfc: "GOME85" }, { rfc: "FON850101AB1" }, { regimen: "601" }, { regimen: "999" }, { regimen: "toString" }, { codigoPostal: "4100" }, { razonSocial: "" }]) {
    assert.throws(() => leerDatosFiscales({ ...datos, ...malo }), { name: "Error" }, JSON.stringify(malo));
  }
});

test("los archivos de la factura deben ser un PDF y un XML de comprobante", () => {
  const b64 = (t) => Buffer.from(t).toString("base64");
  const buenos = { pdf: b64("%PDF-1.4 x"), xml: b64('<?xml version="1.0"?><cfdi:Comprobante Total="1"/>') };
  assert.equal(leerArchivos(buenos).pdf.toString(), "%PDF-1.4 x");
  for (const malo of [{ pdf: undefined }, { pdf: buenos.xml }, { xml: buenos.pdf }, { xml: b64("<html></html>") }, { pdf: "%%%" }, { pdf: b64(`%PDF-${"x".repeat(1024 * 1024)}`) }]) {
    assert.throws(() => leerArchivos({ ...buenos, ...malo }), /Falta|archivo|pesa/);
  }
});
