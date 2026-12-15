// Recorrido de los mensajes al cliente en pedimo_test, con un Meta falso.

const { test, describe, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { MAX_INTENTOS, procesarCola } = require("../../src/mensajes/cola");
const { MAX_REENVIOS } = require("../../src/mensajes/reenvio");
const { ErrorEnvio } = require("../../src/mensajes/whatsapp");
const { firmar } = require("../../src/rutas/webhookWhatsapp");
const { sembrar } = require("../ayudantes/reglas");
const { leerIne } = require("../../src/ine");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedido, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");

const DIA = "2026-12-04";
const MINUTO = 60_000;
const MENSAJES = { modo: "meta", problema: null, token: "t", idNumero: "1", secretoApp: "secreto-app", tokenWebhook: "token-webhook" };

describe("mensajes al cliente en pedimo_test", () => {
  let prisma;
  const servidores = [];
  let base;
  let baseApagada;
  let ahora;
  let restaurante;
  let producto;
  let repartidor;
  let enviados; // lo que recibió el Meta falso
  let alEnviar; // cada prueba puede cambiar su respuesta

  async function encender(mensajes) {
    const servidor = crearApp(prisma, { ahora: () => ahora, ...(mensajes ? { mensajes } : {}) }).listen(0);
    servidores.push(servidor);
    await new Promise((r) => servidor.once("listening", r));
    return `http://127.0.0.1:${servidor.address().port}/api`;
  }

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma);
    base = await encender(MENSAJES);
    baseApagada = await encender();
  });

  after(async () => {
    for (const s of servidores) await new Promise((r) => s.close(r));
    if (prisma) await prisma.$disconnect();
  });

  beforeEach(async () => {
    ahora = new Date("2026-12-04T18:00:00Z");
    enviados = [];
    alEnviar = () => ({ idMeta: `wamid.${enviados.length}` });
    await limpiarTablas(prisma);
    restaurante = await prisma.restaurante.create({ data: { nombre: "Fonda", direccion: "Centro 1", contacto: "555-0001" } });
    producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Guisado", precio: "150.00" } });
    repartidor = await prisma.repartidor.create({
      data: { nombre: "Juan Pérez", telefono: "7470000001", disponibleHasta: new Date("2100-01-01"), ...leerIne("PRUEBA000000000000") },
    });
  });

  async function llamar(metodo, ruta, cuerpo, encabezados = {}, origen = base) {
    const r = await fetch(origen + ruta, {
      method: metodo,
      headers: { ...encabezados, ...(cuerpo ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo && JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto), cache: r.headers.get("cache-control") };
  }
  const negocio = async (metodo, ruta, cuerpo, origen) =>
    llamar(metodo, `/restaurante${ruta}`, cuerpo, await autorizar(prisma, "RESTAURANTE", restaurante.id), origen);
  const reparto = async (metodo, ruta, cuerpo) =>
    llamar(metodo, `/repartidor${ruta}`, cuerpo, await autorizar(prisma, "REPARTIDOR", repartidor.id));
  const admin = async (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, cuerpo, await autorizar(prisma, "ADMINISTRADOR"));
  const cliente = (token) => llamar("GET", `/cliente/pedidos/${token}`);

  const REGISTRO = { idRegistro: "reg-1", dia: DIA, distanciaKm: "2", clienteNombre: "Ana", clienteTelefono: "747 123 4567", clienteDireccion: "Calle 2" };
  const registrar = async (origen) =>
    negocio("POST", "/pedidos", { ...REGISTRO, productos: [{ productoId: producto.id, cantidad: 2 }] }, origen);
  const leer = (id) => prisma.pedido.findUnique({ where: { id } });
  const ultimoMensaje = () => prisma.mensajeCliente.findFirst({ orderBy: { id: "desc" } });
  const procesar = () =>
    procesarCola(prisma, {
      ahora: () => ahora,
      enviar: async (envio) => {
        enviados.push(envio);
        return alEnviar(envio);
      },
    });
  const avanzar = (ms) => (ahora = new Date(ahora.getTime() + ms));

  async function avisar(estados, firma) {
    const cuerpo = JSON.stringify({ entry: [{ changes: [{ value: { statuses: estados } }] }] });
    const r = await fetch(`${base}/whatsapp/webhook`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": firma ?? firmar(cuerpo, MENSAJES.secretoApp) },
      body: cuerpo,
    });
    return r.status;
  }

  test("de principio a fin: solo el cliente conoce la clave", async () => {
    const alta = await registrar();
    assert.equal(alta.status, 201);
    const { id } = alta.datos.pedido;
    assert.equal(alta.datos.pedido.clienteTelefono, "7471234567");
    await registrar(); // reintento: no manda otro mensaje
    await prisma.pedido.update({ where: { id }, data: { claveEntrega: CLAVE_PRUEBA } });
    const { tokenCliente } = await leer(id);

    await procesar();
    assert.equal(enviados.length, 1);
    assert.equal(enviados[0].telefono, "7471234567");
    assert.equal(enviados[0].token, tokenCliente);
    assert.deepEqual(enviados[0].parametros, ["Ana", "Fonda", String(id), "2 × Guisado", "$330.00"]);

    const respuestas = [alta, await negocio("GET", `/pedidos/${id}`), await negocio("GET", `/pedidos?dia=${DIA}`)];
    assert.equal(respuestas[1].datos.pedido.mensaje, "ENVIADO");
    respuestas.push(await reparto("GET", "/pedidos/disponibles"), await reparto("POST", `/pedidos/${id}/tomar`));
    await procesar();
    assert.equal(enviados.length, 2);
    assert.deepEqual(enviados[1].parametros, ["Juan Pérez", String(id), "Fonda"]);

    const pagina = await cliente(tokenCliente);
    assert.equal(pagina.status, 200);
    assert.equal(pagina.cache, "no-store");
    assert.deepEqual(pagina.datos.pedido, {
      id, estado: "ASIGNADO", negocio: "Fonda", repartidor: "Juan Pérez", pagadoAnticipado: false,
      aceptadoEn: null, listoEstimado: null, porLlegar: null, esperaHasta: null,
      montoComidaCentavos: 30000, tarifaClienteCentavos: 3000, totalCobrarCentavos: 33000,
      productos: [{ productoId: producto.id, nombre: "Guisado", cantidad: 2 }], claveEntrega: CLAVE_PRUEBA,
    });

    const horaTelefono = ahora.toISOString();
    respuestas.push(
      await reparto("GET", "/pedidos"),
      await reparto("POST", "/sincronizar", {
        cambios: [
          { idCambio: "c1", pedidoId: id, a: "RECOGIDO", horaTelefono },
          { idCambio: "c2", pedidoId: id, a: "ENTREGADO", claveEntrega: pagina.datos.pedido.claveEntrega, horaTelefono },
        ],
      }),
      await admin("GET", `/pedidos?dia=${DIA}`)
    );
    assert.equal((await leer(id)).estado, "ENTREGADO");
    const auditoria = JSON.stringify(await prisma.auditoria.findMany());
    for (const texto of [...respuestas.map((r) => r.texto), auditoria]) {
      assert.ok(!texto.includes(CLAVE_PRUEBA) && !texto.includes("claveEntrega"), "la clave salió");
      assert.ok(!texto.includes(tokenCliente) && !texto.includes("tokenCliente"), "el token salió");
    }
  });

  test("apagado: el negocio ve la clave como antes y no hay mensajes", async () => {
    const { id } = (await registrar(baseApagada)).datos.pedido;
    const { claveEntrega, tokenCliente } = await leer(id);
    assert.equal(tokenCliente, null);
    const { pedido } = (await negocio("GET", `/pedidos/${id}`, undefined, baseApagada)).datos;
    assert.equal(pedido.claveEntrega, claveEntrega);
    // Igual si después se encienden: ese cliente no tiene enlace.
    assert.equal((await negocio("GET", `/pedidos/${id}`)).datos.pedido.claveEntrega, claveEntrega);
    assert.equal((await negocio("POST", `/pedidos/${id}/reenviar`)).status, 409);
    await reparto("POST", `/pedidos/${id}/tomar`);
    assert.equal(await prisma.mensajeCliente.count(), 0);
    assert.equal((await fetch(`${baseApagada}/whatsapp/webhook`)).status, 404);
  });

  test("si se apagan con un pedido en curso, el negocio sigue sin ver la clave", async () => {
    const { id } = (await registrar()).datos.pedido;
    assert.equal((await negocio("GET", `/pedidos/${id}`, undefined, baseApagada)).datos.pedido.claveEntrega, undefined);
    const r = await negocio("POST", `/pedidos/${id}/reenviar`, undefined, baseApagada);
    assert.equal(r.status, 409);
    assert.match(r.datos.error, /administrador/);
  });

  test("registrar: 400 si el teléfono del cliente no tiene 10 dígitos", async () => {
    REGISTRO.clienteTelefono = "555-0003";
    try {
      assert.equal((await registrar()).status, 400);
    } finally {
      REGISTRO.clienteTelefono = "747 123 4567";
    }
    assert.equal(await prisma.pedido.count(), 0);
  });

  // --- Cola ---

  test("cola: reintenta las fallas pasajeras con espera y se rinde al máximo", async () => {
    await registrar();
    alEnviar = () => { throw new ErrorEnvio("Meta 500"); };
    await procesar();
    await procesar(); // todavía no toca
    assert.equal(enviados.length, 1);
    assert.equal((await ultimoMensaje()).estado, "PENDIENTE");
    for (let i = 0; i < MAX_INTENTOS + 2; i++) {
      avanzar(15 * MINUTO);
      await procesar();
    }
    assert.equal(enviados.length, MAX_INTENTOS);
    const { estado, error } = await ultimoMensaje();
    assert.deepEqual([estado, error], ["FALLIDO", "Meta 500"]);
  });

  test("cola: una falla definitiva no se reintenta; una pasajera se recupera", async () => {
    await registrar();
    alEnviar = () => { throw new ErrorEnvio("Meta 400, código 132001", true); };
    await procesar();
    assert.equal((await ultimoMensaje()).estado, "FALLIDO");

    await prisma.mensajeCliente.updateMany({ data: { estado: "PENDIENTE", intentos: 1, proximoIntento: ahora } });
    alEnviar = () => ({ idMeta: "wamid.ok" });
    await procesar();
    const { estado, error, idMeta } = await ultimoMensaje();
    assert.deepEqual([estado, error, idMeta], ["ENVIADO", null, "wamid.ok"]);
  });

  test("cola: dos procesos a la vez envían una sola vez; un pedido cancelado no se envía", async () => {
    const { id } = (await registrar()).datos.pedido;
    await Promise.all([procesar(), procesar(), procesar()]);
    assert.equal(enviados.length, 1);

    avanzar(2 * MINUTO);
    assert.equal((await negocio("POST", `/pedidos/${id}/reenviar`)).status, 200);
    await negocio("POST", `/pedidos/${id}/cancelar`, { motivo: "Se acabó" });
    await procesar();
    assert.equal(enviados.length, 1);
    assert.equal((await ultimoMensaje()).estado, "FALLIDO");
  });

  // --- Avisos de Meta ---

  test("webhook: verificación con el token y firma obligatoria", async () => {
    const verificar = (token) => fetch(`${base}/whatsapp/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=123`);
    const bien = await verificar(MENSAJES.tokenWebhook);
    assert.deepEqual([bien.status, await bien.text()], [200, "123"]);
    assert.equal((await verificar("otro")).status, 403);
    assert.equal((await fetch(`${base}/whatsapp/webhook`)).status, 403);

    await registrar();
    await procesar();
    const entregado = [{ id: "wamid.1", status: "delivered" }];
    for (const firma of ["", "sha256=00", firmar("otro cuerpo", MENSAJES.secretoApp)]) assert.equal(await avisar(entregado, firma), 401);
    assert.equal((await ultimoMensaje()).estado, "ENVIADO");
    assert.equal(await avisar(entregado), 200);
    assert.equal((await ultimoMensaje()).estado, "ENTREGADO");
  });

  test("webhook: avisos repetidos, en desorden, desconocidos o de otro tipo", async () => {
    const { id } = (await registrar()).datos.pedido;
    await procesar();
    const fallo = { id: "wamid.1", status: "failed", errors: [{ code: 131026, message: "7471234567" }] };
    const estado = async () => (await negocio("GET", `/pedidos/${id}`)).datos.pedido.mensaje;
    assert.equal(await avisar([fallo]), 200);
    assert.equal(await estado(), "FALLIDO");
    assert.equal((await ultimoMensaje()).error, "No entregado, código 131026");
    assert.equal(await avisar([{ id: "wamid.1", status: "read" }, { id: "wamid.1", status: "delivered" }, fallo, { id: "wamid.1", status: "sent" }]), 200);
    assert.equal(await estado(), "ENTREGADO");
    assert.equal(await avisar([{ id: "ajeno", status: "failed" }, null, {}]), 200);
    assert.equal(await avisar("x"), 200);
    assert.equal(await estado(), "ENTREGADO");
  });

  test("webhook: si el aviso llega antes que la respuesta del envío, no se pierde ni se reenvía", async () => {
    await registrar();
    alEnviar = async ({ idMensaje }) => {
      await avisar([{ id: "wamid.x", status: "delivered", biz_opaque_callback_data: String(idMensaje) }]);
      throw new ErrorEnvio("Sin respuesta de Meta");
    };
    await procesar();
    avanzar(15 * MINUTO);
    await procesar();
    assert.equal(enviados.length, 1);
    assert.equal((await ultimoMensaje()).estado, "ENTREGADO");
  });

  // --- Si no llega ---

  test("reenviar: espera un minuto, tiene máximo y solo sirve en pedidos propios en curso", async () => {
    const { id } = (await registrar()).datos.pedido;
    const reenviar = async () => (await negocio("POST", `/pedidos/${id}/reenviar`)).status;
    assert.equal(await reenviar(), 409); // todavía se está enviando
    await procesar();
    assert.equal(await reenviar(), 429);
    const { tokenCliente, claveEntrega } = await leer(id);
    for (let i = 0; i < MAX_REENVIOS; i++) {
      avanzar(2 * MINUTO);
      assert.equal(await reenviar(), 200);
      await procesar();
    }
    avanzar(2 * MINUTO);
    assert.equal(await reenviar(), 429);
    assert.equal(enviados.length, 1 + MAX_REENVIOS);
    const despues = await leer(id);
    assert.deepEqual([despues.tokenCliente, despues.claveEntrega], [tokenCliente, claveEntrega]);

    const otro = await prisma.restaurante.create({ data: { nombre: "Otro", direccion: "X", contacto: "Y" } });
    const ajeno = await autorizar(prisma, "RESTAURANTE", otro.id);
    assert.equal((await llamar("POST", `/restaurante/pedidos/${id}/reenviar`, undefined, ajeno)).status, 404);
    assert.equal((await llamar("POST", `/restaurante/pedidos/${id}/telefono`, { telefono: "7479999999" }, ajeno)).status, 404);
    await prisma.pedido.update({ where: { id }, data: { estado: "ENTREGADO" } });
    assert.equal(await reenviar(), 409);
  });

  test("corregir el teléfono: la clave y el enlace anteriores dejan de servir", async () => {
    const { id } = (await registrar()).datos.pedido;
    await prisma.pedido.update({ where: { id }, data: { claveEntrega: CLAVE_PRUEBA } });
    const { tokenCliente } = await leer(id);
    const corregir = (telefono) => negocio("POST", `/pedidos/${id}/telefono`, { telefono });
    for (const telefono of [undefined, "123", "7471234567"]) assert.equal((await corregir(telefono)).status, 400);

    assert.equal((await corregir("(747) 999-9999")).status, 200);
    await procesar();
    // El mensaje que esperaba turno se reemplazó: solo sale el nuevo.
    assert.deepEqual(enviados.map((e) => e.telefono), ["7479999999"]);
    const nuevo = await leer(id);
    assert.notEqual(nuevo.claveEntrega, CLAVE_PRUEBA);
    assert.equal((await cliente(tokenCliente)).status, 404);
    assert.equal((await cliente(nuevo.tokenCliente)).datos.pedido.claveEntrega, nuevo.claveEntrega);

    const [auditoria] = await prisma.auditoria.findMany({ where: { accion: "TELEFONO_CORREGIDO" } });
    assert.deepEqual([auditoria.valorAnterior, auditoria.valorNuevo], [{ clienteTelefono: "7471234567" }, { clienteTelefono: "7479999999" }]);
    assert.equal(auditoria.usuario, `restaurante:${restaurante.id}`);
  });

  test("administrador: ve la clave con motivo, queda en Auditoría y solo en pedidos en curso", async () => {
    const { id } = (await registrar()).datos.pedido;
    const ver = (motivo, n = id) => admin("POST", `/pedidos/${n}/clave`, { motivo });
    assert.equal((await ver(" ")).status, 400);
    assert.equal((await ver("x", 999999)).status, 404);
    assert.equal(await prisma.auditoria.count({ where: { accion: "CLAVE_CONSULTADA" } }), 0);

    const r = await ver("No tiene WhatsApp");
    assert.deepEqual(r.datos, { ok: true, claveEntrega: (await leer(id)).claveEntrega });
    assert.equal(r.cache, "no-store");
    const [auditoria] = await prisma.auditoria.findMany({ where: { accion: "CLAVE_CONSULTADA" } });
    assert.deepEqual([auditoria.valorNuevo, auditoria.usuario], [{ motivo: "No tiene WhatsApp" }, "administrador"]);

    await prisma.pedido.update({ where: { id }, data: { estado: "ENTREGADO" } });
    assert.equal((await ver("x")).status, 409);
    const intruso = await autorizar(prisma, "RESTAURANTE", restaurante.id);
    assert.ok([401, 403].includes((await llamar("POST", `/admin/pedidos/${id}/clave`, { motivo: "x" }, intruso)).status));
  });

  // --- Página del cliente ---

  test("enlace: al terminar ya no muestra la clave, y vence a las 24 horas o con el corte", async () => {
    const pedido = await crearPedido(prisma, { restauranteId: restaurante.id, estado: "ENTREGADO" });
    const tokenCliente = "a".repeat(43);
    const cambiar = (data) => prisma.pedido.update({ where: { id: pedido.id }, data });
    const HORA = 60 * MINUTO;
    await cambiar({ tokenCliente, actualizadoEn: new Date(ahora.getTime() - 23 * HORA) });
    const r = await cliente(tokenCliente);
    assert.equal(r.status, 200);
    assert.ok(!r.texto.includes(CLAVE_PRUEBA) && !r.texto.includes("claveEntrega"));

    await cambiar({ actualizadoEn: new Date(ahora.getTime() - 25 * HORA) });
    assert.equal((await cliente(tokenCliente)).status, 404);
    await cambiar({ estado: "RECOGIDO", actualizadoEn: new Date(ahora.getTime() - 25 * HORA) }); // en curso no vence
    assert.equal((await cliente(tokenCliente)).datos.pedido.claveEntrega, CLAVE_PRUEBA);

    const corte = await prisma.corte.create({
      data: { restauranteId: restaurante.id, periodoInicio: new Date("2026-11-23"), periodoFin: new Date("2026-11-29"), comisionTotal: "0" },
    });
    await cambiar({ estado: "ENTREGADO", corteId: corte.id, actualizadoEn: ahora });
    assert.equal((await cliente(tokenCliente)).status, 404);
    for (const malo of ["x", "b".repeat(43), "%00".repeat(43)]) assert.equal((await cliente(malo)).status, 404);
  });
});
