// Configuración, textos y llamada a Meta, sin base ni red.

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { leerMensajes } = require("../src/mensajes/configuracion");
const { armarMensaje, resumirProductos } = require("../src/mensajes/textos");
const { crearEnvioCodigo, crearEnvioMeta, crearEnvioSimulado } = require("../src/mensajes/whatsapp");

const META = {
  PEDIMO_WHATSAPP: "meta",
  PEDIMO_WHATSAPP_TOKEN: "t",
  PEDIMO_WHATSAPP_ID_NUMERO: "1",
  PEDIMO_WHATSAPP_SECRETO_APP: "s",
  PEDIMO_WHATSAPP_TOKEN_WEBHOOK: "w",
};

test("leerMensajes: apagado si no se define; meta exige todo; simulado no se permite en producción", () => {
  for (const env of [{}, { PEDIMO_WHATSAPP: "" }, { PEDIMO_WHATSAPP: "apagado" }]) {
    assert.deepEqual(leerMensajes(env), { modo: "apagado", problema: null });
  }
  assert.match(leerMensajes({ PEDIMO_WHATSAPP: "Meta" }).problema, /debe ser/);
  assert.equal(leerMensajes(META).problema, null);
  for (const nombre of Object.keys(META).slice(1)) {
    assert.match(leerMensajes({ ...META, [nombre]: " " }).problema, new RegExp(`falta: ${nombre}$`));
  }
  assert.equal(leerMensajes({ PEDIMO_WHATSAPP: "simulado" }).problema, null);
  assert.match(leerMensajes({ PEDIMO_WHATSAPP: "simulado", NODE_ENV: "production" }).problema, /desarrollo/);
});

const producto = (cantidad, nombre) => ({ cantidad, producto: { nombre } });
const PEDIDO = {
  id: 125,
  clienteNombre: "Ana\n  Ruiz",
  claveEntrega: "QZ7K-CLAVE",
  restaurante: { nombre: "Tacos\tLupita" },
  repartidor: { nombre: "Juan Pérez" },
  productos: [producto(2, "Taco"), producto(1, "Refresco")],
  montoComida: "300.00",
  tarifaCliente: "30.00",
  pagoRepartidor: "27.00",
  comisionEnvio: "3.00",
  cuotaServicio: "0.00",
  propina: "0.00",
  cargoPrioridad: "0.00",
  descuentoCupon: "0.00",
  saldoUsado: "0.00",
  pagadoAnticipado: false,
};

test("armarMensaje: parámetros en el orden de la plantilla, en una línea y sin la clave", () => {
  assert.deepEqual(armarMensaje("REGISTRO", PEDIDO), {
    plantilla: "pedido_registrado",
    parametros: ["Ana Ruiz", "Tacos Lupita", "125", "2 × Taco, 1 × Refresco", "$330.00"],
  });
  assert.equal(armarMensaje("REGISTRO", { ...PEDIDO, pagadoAnticipado: true }).parametros[4], "$30.00");
  assert.deepEqual(armarMensaje("REPARTIDOR", PEDIDO), {
    plantilla: "pedido_con_repartidor",
    parametros: ["Juan Pérez", "125", "Tacos Lupita"],
  });
});

test("resumirProductos: corta en un producto completo y nunca pasa del máximo", () => {
  const productos = [producto(2, "Taco"), producto(1, "Refresco"), producto(3, "Agua")];
  assert.equal(resumirProductos(productos, 20), "2 × Taco y más");
  assert.equal(resumirProductos([producto(1, "x".repeat(50))], 20), `1 × ${"x".repeat(10)} y más`);
});

const ENVIO = { idMensaje: 9, telefono: "7471234567", token: "TOKEN", plantilla: "p", parametros: ["a"] };
const metaQue = (status, datos) => crearEnvioMeta({ token: "secreto", idNumero: "55" }, { fetch: async () => new Response(datos, { status }) });

test("crearEnvioMeta: manda la plantilla al número de México, con el token solo en el botón", async () => {
  let peticion;
  const enviar = crearEnvioMeta(
    { token: "secreto", idNumero: "55" },
    { fetch: async (url, opciones) => ((peticion = { url, ...opciones }), Response.json({ messages: [{ id: "wamid.1" }] })) }
  );
  assert.deepEqual(await enviar(ENVIO), { idMeta: "wamid.1" });
  assert.match(peticion.url, /^https:\/\/graph\.facebook\.com\/v[\d.]+\/55\/messages$/);
  assert.equal(peticion.headers.Authorization, "Bearer secreto");
  const cuerpo = JSON.parse(peticion.body);
  assert.equal(cuerpo.to, "527471234567");
  assert.equal(cuerpo.biz_opaque_callback_data, "9");
  assert.deepEqual(cuerpo.template.components, [
    { type: "body", parameters: [{ type: "text", text: "a" }] },
    { type: "button", sub_type: "url", index: "0", parameters: [{ type: "text", text: "TOKEN" }] },
  ]);
});

test("crearEnvioMeta: distingue fallas definitivas de pasajeras y no copia el detalle de Meta", async () => {
  const error = (code) => JSON.stringify({ error: { code, message: "datos de 7471234567" } });
  const casos = [
    [400, error(132001), "Meta 400, código 132001", true],
    [400, error(130429), "Meta 400, código 130429", false],
    [401, error(190), "Meta 401, código 190", false], // se arregla cambiando el token
    [500, "no es JSON", "Meta 500", false],
    [200, "{}", "Meta 200", false],
  ];
  for (const [status, datos, message, definitivo] of casos) await assert.rejects(metaQue(status, datos)(ENVIO), { message, definitivo });
  const sinRed = crearEnvioMeta({}, { fetch: async () => { throw new TypeError("sin red"); } });
  await assert.rejects(sinRed(ENVIO), { message: "Sin respuesta de Meta", definitivo: false });
});

test("crearEnvioSimulado: escribe el enlace del cliente", async () => {
  const lineas = [];
  await crearEnvioSimulado({ urlApp: "http://localhost:5173" }, { escribir: (t) => lineas.push(t) })(ENVIO);
  assert.match(lineas.join("\n"), /http:\/\/localhost:5173\/#\/pedido\/TOKEN$/);
});

test("crearEnvioCodigo: apagado no hay; simulado lo escribe; Meta recibe el código en el texto y en el botón", async () => {
  assert.equal(crearEnvioCodigo({ modo: "apagado" }), null);
  const lineas = [];
  await crearEnvioCodigo({ modo: "simulado" }, { escribir: (l) => lineas.push(l) })({ telefono: "7471112233", codigo: "012345" });
  assert.match(lineas[0], /7471112233: 012345/);

  let cuerpo;
  const fetch = async (url, opciones) => {
    cuerpo = JSON.parse(opciones.body);
    return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }));
  };
  await crearEnvioCodigo({ modo: "meta", token: "t", idNumero: "1" }, { fetch })({ telefono: "7471112233", codigo: "012345" });
  assert.deepEqual([cuerpo.to, cuerpo.template.name, "biz_opaque_callback_data" in cuerpo], ["527471112233", "codigo_verificacion", false]);
  assert.deepEqual(cuerpo.template.components.map((c) => c.parameters[0].text), ["012345", "012345"]);
});
