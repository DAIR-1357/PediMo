// Configuración del correo y envío del código por SMTP, sin red.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leerCorreos } = require("../src/correo/configuracion");
const { crearEnvioCorreo } = require("../src/correo/smtp");
const { ErrorEntrada, leerCorreo } = require("../src/entrada");

const SMTP = { PEDIMO_CORREO: "smtp", PEDIMO_SMTP_HOST: "smtp.ejemplo.com", PEDIMO_SMTP_USUARIO: "u", PEDIMO_SMTP_CONTRASENA: "secreta", PEDIMO_SMTP_REMITENTE: "Pedimo <hola@pedimo.mx>" };

test("configuración: apagado por omisión, simulado solo en desarrollo, smtp completo", () => {
  assert.deepEqual(leerCorreos({}), { modo: "apagado", problema: null });
  assert.equal(crearEnvioCorreo(leerCorreos({})), null);
  assert.equal(leerCorreos({ PEDIMO_CORREO: "simulado" }).problema, null);
  assert.match(leerCorreos({ PEDIMO_CORREO: "simulado", NODE_ENV: "production" }).problema, /desarrollo/);
  assert.match(leerCorreos({ PEDIMO_CORREO: "otro" }).problema, /debe ser/);
  assert.match(leerCorreos({ PEDIMO_CORREO: "smtp" }).problema, /HOST.*USUARIO.*CONTRASENA.*REMITENTE/);
  assert.match(leerCorreos({ ...SMTP, PEDIMO_SMTP_PUERTO: "abc" }).problema, /PUERTO/);
  assert.deepEqual([leerCorreos(SMTP).problema, leerCorreos(SMTP).puerto], [null, 587]);
});

test("smtp: siempre cifrado, manda el código y sus errores no llevan la dirección", async () => {
  for (const [puerto, secure] of [["587", false], ["465", true]]) {
    let opciones;
    const enviados = [];
    const crearTransporte = (o) => ((opciones = o), { sendMail: async (m) => enviados.push(m) });
    await crearEnvioCorreo(leerCorreos({ ...SMTP, PEDIMO_SMTP_PUERTO: puerto }), { crearTransporte })({ correo: "ana@correo.com", codigo: "012345" });
    assert.deepEqual([opciones.secure, opciones.requireTLS], [secure, !secure]);
    assert.equal(enviados[0].to.address, "ana@correo.com");
    assert.match(enviados[0].subject, /012345/);
    assert.match(enviados[0].text, /012345/);
  }
  const crearTransporte = () => ({ sendMail: async () => Promise.reject(Object.assign(new Error("550 ana@correo.com no existe"), { responseCode: 550 })) });
  await assert.rejects(crearEnvioCorreo(leerCorreos(SMTP), { crearTransporte })({ correo: "ana@correo.com", codigo: "1" }), { name: "ErrorEnvio", message: "SMTP 550" });
});

test("leerCorreo: minúsculas y sin espacios; rechaza lo que no es un solo correo", () => {
  assert.equal(leerCorreo("  Ana.Lopez+pedidos@Correo.COM "), "ana.lopez+pedidos@correo.com");
  for (const malo of [undefined, null, 5, "", "ana", "ana@", "@correo.com", "ana@correo", "a b@correo.com", "a@b.com,c@d.com", "ana@correo.com\nBcc: x@y.com", "<a@b.com>", `${"a".repeat(65)}@b.com`, `a@${"b".repeat(250)}.com`]) {
    assert.throws(() => leerCorreo(malo), ErrorEntrada, String(malo));
  }
});
