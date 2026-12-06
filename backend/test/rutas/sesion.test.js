// Inicio de sesión, PIN, bloqueo y Authorization: Bearer, sobre pedimo_test.

const { test, describe, before, beforeEach, after, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { leerIne } = require("../../src/ine");
const { hashSecreto } = require("../../src/secretos");
const { guardarAdministrador } = require("../../scripts/crearAdministrador");
const { crearClientePrueba, verificarBase, limpiarTablas, crearPedidoEjemplo, crearPedido } = require("../ayudantes/baseDatos");

const VARIABLES = ["NODE_ENV", "PEDIMO_ID_POR_ENCABEZADO", "PEDIMO_ADMIN_TOKEN"];
const CONTRASENA = "una contraseña de prueba";
const PIN = "048213";
const PIN_MALO = "111111";
const MINUTO_MS = 60_000;
const HORA_MS = 60 * MINUTO_MS;
const DIA_MS = 24 * HORA_MS;
const INICIO = new Date("2026-12-06T18:00:00.000Z");

describe("inicio de sesión", () => {
  let prisma;
  let servidor;
  let base;
  let entornoOriginal;
  let reloj;
  let secretoHash; // del PIN; calcularlo una vez acorta las pruebas
  let restaurante;
  let ana;
  let beto;

  const avanzar = (ms) => {
    reloj = new Date(reloj.getTime() + ms);
  };

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    secretoHash = await hashSecreto(PIN);
    servidor = crearApp(prisma, { ahora: () => reloj }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) {
      await limpiarTablas(prisma);
      await prisma.$disconnect();
    }
  });

  beforeEach(async () => {
    entornoOriginal = VARIABLES.map((v) => [v, process.env[v]]);
    process.env.NODE_ENV = "production";
    delete process.env.PEDIMO_ID_POR_ENCABEZADO;
    delete process.env.PEDIMO_ADMIN_TOKEN;
    reloj = INICIO;
    await limpiarTablas(prisma);
    ({ restaurante, repartidor: ana } = await crearPedidoEjemplo(prisma));
    beto = await prisma.repartidor.create({ data: { nombre: "Beto", telefono: "555-0009", ...leerIne("BETO00000000000000") } });
    await prisma.credencial.createMany({
      data: [
        { rol: "REPARTIDOR", repartidorId: ana.id, secretoHash },
        { rol: "REPARTIDOR", repartidorId: beto.id, secretoHash },
        { rol: "RESTAURANTE", restauranteId: restaurante.id, secretoHash },
      ],
    });
  });
  afterEach(() => {
    for (const [clave, valor] of entornoOriginal) {
      if (valor === undefined) delete process.env[clave];
      else process.env[clave] = valor;
    }
  });

  async function llamar(metodo, ruta, { token, cuerpo, encabezados = {} } = {}) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: {
        ...encabezados,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    let datos = null;
    try {
      datos = JSON.parse(texto);
    } catch {
      // Una ruta que no existe responde HTML.
    }
    return { status: r.status, texto, datos, encabezados: r.headers };
  }
  const entrar = (rol, id, secreto = PIN) => llamar("POST", "/sesion", { cuerpo: { rol, id, secreto } });
  const entrarAdmin = (secreto = CONTRASENA) => llamar("POST", "/sesion/admin", { cuerpo: { secreto } });
  async function tokenDe(promesa) {
    const r = await promesa;
    assert.equal(r.status, 200, r.texto);
    return r.datos.token;
  }
  async function fallar(veces, intento) {
    for (let i = 0; i < veces; i += 1) assert.equal((await intento()).status, 401, `fallo ${i + 1}`);
  }

  // --- Inicio de sesión ---

  test("PIN correcto: repartidor y restaurante reciben un token de 30 días que abre sus rutas", async () => {
    for (const [rol, id, ruta] of [["REPARTIDOR", ana.id, "/repartidor/pedidos"], ["RESTAURANTE", restaurante.id, "/restaurante/menu"]]) {
      const r = await entrar(rol, id);
      assert.equal(r.status, 200, r.texto);
      assert.deepEqual(Object.keys(r.datos).sort(), ["expiraEn", "ok", "token"]);
      assert.equal(r.datos.expiraEn, new Date(INICIO.getTime() + 30 * DIA_MS).toISOString());
      assert.equal(r.encabezados.get("cache-control"), "no-store");
      assert.equal((await llamar("GET", ruta, { token: r.datos.token })).status, 200);
    }
  });

  test("administrador: entra solo con la contraseña, 12 horas, también en producción", async () => {
    const sinAlta = await entrarAdmin();
    assert.equal(sinAlta.status, 401);
    await guardarAdministrador(prisma, CONTRASENA);
    const mala = await entrarAdmin("otra contraseña cualquiera");
    assert.deepEqual([mala.status, mala.texto], [401, sinAlta.texto]);
    const r = await entrarAdmin();
    assert.equal(r.status, 200, r.texto);
    assert.equal(r.datos.expiraEn, new Date(INICIO.getTime() + 12 * HORA_MS).toISOString());
    const lista = await llamar("GET", "/admin/repartidores", { token: r.datos.token });
    assert.equal(lista.status, 200);
    assert.equal(lista.encabezados.get("cache-control"), "no-store");
  });

  test("el error es idéntico si falla el PIN, si el id no existe o si aún no tiene PIN", async () => {
    const sinPin = await prisma.repartidor.create({ data: { nombre: "Sin PIN", telefono: "1", ...leerIne("SINPIN000000000000") } });
    const respuestas = [
      await entrar("REPARTIDOR", ana.id, PIN_MALO),
      await entrar("REPARTIDOR", 999999),
      await entrar("REPARTIDOR", sinPin.id),
      await entrar("RESTAURANTE", restaurante.id, PIN_MALO),
      await entrar("RESTAURANTE", 999999),
    ];
    for (const r of respuestas) assert.deepEqual([r.status, r.texto], [401, respuestas[0].texto]);
    assert.equal(respuestas[0].datos.ok, false);
    assert.equal(await prisma.sesion.count(), 0);
  });

  test("400 con datos mal formados; el administrador no entra por la ruta con id", async () => {
    const malos = [
      undefined,
      {},
      { rol: "REPARTIDOR", id: ana.id },
      { rol: "REPARTIDOR", id: ana.id, secreto: 48213 },
      { rol: "REPARTIDOR", id: ana.id, secreto: "1".repeat(201) },
      { rol: "REPARTIDOR", id: "abc", secreto: PIN },
      { rol: "REPARTIDOR", id: 9999999999, secreto: PIN },
      { rol: "ADMINISTRADOR", id: 1, secreto: PIN },
      { rol: "toString", id: 1, secreto: PIN },
    ];
    for (const cuerpo of malos) {
      const r = await llamar("POST", "/sesion", { cuerpo });
      assert.equal(r.status, 400, JSON.stringify(cuerpo));
      assert.equal(r.datos.ok, false);
    }
    for (const cuerpo of [undefined, {}, { secreto: "" }]) assert.equal((await llamar("POST", "/sesion/admin", { cuerpo })).status, 400);
  });

  test("suspendido: con PIN correcto 403 y sin sesión; con PIN malo, el mismo 401; la sesión abierta da 403", async () => {
    const token = await tokenDe(entrar("REPARTIDOR", ana.id));
    await prisma.repartidor.update({ where: { id: ana.id }, data: { estado: "SUSPENDIDO" } });
    await prisma.restaurante.update({ where: { id: restaurante.id }, data: { estado: "BAJA" } });
    assert.equal((await entrar("REPARTIDOR", ana.id)).status, 403);
    assert.equal((await entrar("RESTAURANTE", restaurante.id)).status, 403);
    assert.equal((await entrar("REPARTIDOR", ana.id, PIN_MALO)).status, 401);
    assert.equal(await prisma.sesion.count(), 1);
    assert.equal((await llamar("GET", "/repartidor/pedidos", { token })).status, 403);
  });

  // --- Bloqueo por credencial ---

  test("5 fallos bloquean 15 minutos solo esa credencial, y su sesión abierta sigue válida", async () => {
    const abierta = await tokenDe(entrar("REPARTIDOR", ana.id));
    const incorrecto = await entrar("REPARTIDOR", ana.id, PIN_MALO);
    await fallar(4, () => entrar("REPARTIDOR", ana.id, PIN_MALO));
    // Bloqueada: ni el PIN correcto entra, y la respuesta es la misma que con un PIN incorrecto.
    for (const pin of [PIN, PIN_MALO]) {
      const bloqueada = await entrar("REPARTIDOR", ana.id, pin);
      assert.deepEqual([bloqueada.status, bloqueada.texto], [401, incorrecto.texto]);
      assert.equal(bloqueada.encabezados.get("retry-after"), null);
    }
    assert.equal((await llamar("GET", "/repartidor/pedidos", { token: abierta })).status, 200);

    // Misma IP, otras credenciales. El restaurante puede tener el mismo número que Ana.
    assert.equal(restaurante.id, ana.id);
    await tokenDe(entrar("REPARTIDOR", beto.id));
    await tokenDe(entrar("RESTAURANTE", restaurante.id));

    avanzar(15 * MINUTO_MS - 1);
    assert.equal((await entrar("REPARTIDOR", ana.id)).status, 401); // insistir no alarga el bloqueo
    avanzar(1);
    await tokenDe(entrar("REPARTIDOR", ana.id));
  });

  test("entrar bien reinicia la cuenta de fallos; tras un bloqueo vencido se cuenta desde cero", async () => {
    await fallar(4, () => entrar("REPARTIDOR", ana.id, PIN_MALO));
    await tokenDe(entrar("REPARTIDOR", ana.id)); // quinto intento, correcto
    await fallar(5, () => entrar("REPARTIDOR", ana.id, PIN_MALO));
    assert.equal((await entrar("REPARTIDOR", ana.id)).status, 401);
    avanzar(15 * MINUTO_MS);
    await fallar(4, () => entrar("REPARTIDOR", ana.id, PIN_MALO));
    await tokenDe(entrar("REPARTIDOR", ana.id));
  });

  test("muchos intentos a la vez no pasan del límite de 5", async () => {
    const intentos = await Promise.all(Array.from({ length: 12 }, () => entrar("REPARTIDOR", ana.id, PIN_MALO)));
    assert.ok(intentos.every((r) => r.status === 401));
    // Solo se cuentan los que llegaron a comparar el PIN: los otros 7 se rechazaron por el bloqueo.
    const credencial = await prisma.credencial.findUnique({ where: { repartidorId: ana.id } });
    assert.equal(credencial.intentosFallidos, 5);
    assert.equal(credencial.bloqueadaHasta.getTime(), INICIO.getTime() + 15 * MINUTO_MS);
    assert.equal((await entrar("REPARTIDOR", ana.id)).status, 401);
  });

  test("el administrador también se bloquea, sin afectar a los demás", async () => {
    await guardarAdministrador(prisma, CONTRASENA);
    await fallar(5, () => entrarAdmin("otra contraseña cualquiera"));
    assert.equal((await entrarAdmin()).status, 401);
    await tokenDe(entrar("REPARTIDOR", ana.id));
  });

  // --- Uso del token ---

  test("401 con sesión vencida, token inventado o encabezado mal formado", async () => {
    await guardarAdministrador(prisma, CONTRASENA);
    const casos = [
      ["/repartidor/pedidos", await tokenDe(entrar("REPARTIDOR", ana.id)), 30 * DIA_MS],
      ["/restaurante/menu", await tokenDe(entrar("RESTAURANTE", restaurante.id)), 30 * DIA_MS],
      ["/admin/repartidores", await tokenDe(entrarAdmin()), 12 * HORA_MS],
    ];
    for (const [ruta, token, duracion] of casos) {
      reloj = new Date(INICIO.getTime() + duracion - 1);
      assert.equal((await llamar("GET", ruta, { token })).status, 200, ruta);
      reloj = new Date(INICIO.getTime() + duracion);
      const vencida = await llamar("GET", ruta, { token });
      assert.equal(vencida.status, 401, ruta);
      assert.equal(vencida.datos.ok, false);
      reloj = INICIO;
      assert.equal((await llamar("GET", ruta)).status, 401);
      assert.equal((await llamar("GET", ruta, { token: "x".repeat(43) })).status, 401);
      for (const Authorization of [token, `Basic ${token}`, "Bearer", `Bearer ${token} extra`]) {
        assert.equal((await llamar("GET", ruta, { encabezados: { Authorization } })).status, 401, ruta);
      }
    }
  });

  test("403 con una sesión válida de otro rol", async () => {
    await guardarAdministrador(prisma, CONTRASENA);
    const tokens = {
      repartidor: await tokenDe(entrar("REPARTIDOR", ana.id)),
      restaurante: await tokenDe(entrar("RESTAURANTE", restaurante.id)),
      admin: await tokenDe(entrarAdmin()),
    };
    const rutas = { repartidor: "/repartidor/pedidos", restaurante: "/restaurante/menu", admin: "/admin/repartidores" };
    for (const [dueno, token] of Object.entries(tokens)) {
      for (const [destino, ruta] of Object.entries(rutas)) {
        assert.equal((await llamar("GET", ruta, { token })).status, dueno === destino ? 200 : 403, `${dueno} en ${ruta}`);
      }
    }
  });

  test("un repartidor no ve ni cambia los pedidos de otro", async () => {
    const deAna = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: ana.id, estado: "ASIGNADO" });
    const deBeto = await crearPedido(prisma, { restauranteId: restaurante.id, repartidorId: beto.id, estado: "ASIGNADO" });
    const token = await tokenDe(entrar("REPARTIDOR", ana.id));

    // Cuenta la sesión, no el número que mande el cliente.
    const encabezados = { "X-Repartidor-Id": String(beto.id) };
    const r = await llamar("GET", "/repartidor/pedidos", { token, encabezados });
    assert.deepEqual(r.datos.pedidos.map((p) => p.id), [deAna.id]);

    const cambio = { idCambio: "cambio-ajeno-1", pedidoId: deBeto.id, de: "ASIGNADO", a: "RECOGIDO", horaTelefono: INICIO.toISOString() };
    const propio = { ...cambio, idCambio: "cambio-propio-1", pedidoId: deAna.id };
    const p = await llamar("POST", "/repartidor/sincronizar", { token, encabezados, cuerpo: { cambios: [propio] } });
    assert.equal(p.datos.resultados[0].resultado, "APLICADO", p.texto); // el mismo cambio sí vale en uno propio
    const s = await llamar("POST", "/repartidor/sincronizar", { token, encabezados, cuerpo: { cambios: [cambio] } });
    assert.ok(!s.texto.includes("APLICADO"), s.texto);
    assert.equal((await prisma.pedido.findUnique({ where: { id: deBeto.id } })).estado, "ASIGNADO");
  });

  test("los encabezados de identificación anteriores dan 401 aunque sus variables estén definidas", async () => {
    process.env.NODE_ENV = "test";
    process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
    process.env.PEDIMO_ADMIN_TOKEN = "t".repeat(32);
    const casos = [
      ["/repartidor/pedidos", { "X-Repartidor-Id": String(ana.id) }],
      ["/restaurante/menu", { "X-Restaurante-Id": String(restaurante.id) }],
      ["/admin/repartidores", { "X-Admin-Token": "t".repeat(32) }],
    ];
    const obtenidos = [];
    for (const [ruta, encabezados] of casos) {
      obtenidos.push([ruta, (await llamar("GET", ruta, { encabezados })).status]);
      assert.equal((await llamar("GET", ruta, { encabezados, token: "x".repeat(43) })).status, 401, ruta);
    }
    assert.deepEqual(obtenidos, casos.map(([ruta]) => [ruta, 401]));
  });

  test("los encabezados anteriores no abren ninguna ruta: en producción, sin variables, con token corto ni de otro rol", async () => {
    const pedido = await crearPedido(prisma, { restauranteId: restaurante.id });
    const rutas = [
      ["GET", "/repartidor/pedidos"],
      ["GET", "/repartidor/pedidos/disponibles"],
      ["GET", "/repartidor/cierre?dia=2026-11-25"],
      ["POST", `/repartidor/pedidos/${pedido.id}/tomar`],
      ["GET", "/restaurante/menu"],
      ["GET", "/admin/repartidores"],
      ["GET", "/admin/pedidos?dia=2026-11-25"],
    ];
    for (const entorno of ["production", "test"]) {
      for (const tokenAdmin of ["t".repeat(32), "corto", undefined]) {
        process.env.NODE_ENV = entorno;
        if (tokenAdmin === undefined) {
          delete process.env.PEDIMO_ID_POR_ENCABEZADO;
          delete process.env.PEDIMO_ADMIN_TOKEN;
        } else {
          process.env.PEDIMO_ID_POR_ENCABEZADO = "true";
          process.env.PEDIMO_ADMIN_TOKEN = tokenAdmin;
        }
        // Los tres juntos en cada ruta: basta con que una acepte cualquiera, propio o de otro rol, para que falle.
        const encabezados = {
          "X-Repartidor-Id": String(ana.id),
          "X-Restaurante-Id": String(restaurante.id),
          "X-Admin-Token": tokenAdmin ?? "t".repeat(32),
        };
        for (const [metodo, ruta] of rutas) {
          const { status } = await llamar(metodo, ruta, { encabezados });
          assert.equal(status, 401, `${metodo} ${ruta} con NODE_ENV=${entorno} y token ${tokenAdmin}`);
        }
      }
    }
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, "PENDIENTE");
  });

  test("DELETE /sesion cierra solo la sesión actual", async () => {
    const a = await tokenDe(entrar("REPARTIDOR", ana.id));
    const b = await tokenDe(entrar("REPARTIDOR", ana.id));
    assert.equal((await llamar("DELETE", "/sesion")).status, 401);
    assert.equal((await llamar("DELETE", "/sesion", { token: a })).status, 200);
    assert.equal((await llamar("GET", "/repartidor/pedidos", { token: a })).status, 401);
    assert.equal((await llamar("GET", "/repartidor/pedidos", { token: b })).status, 200);
    assert.equal((await llamar("DELETE", "/sesion", { token: a })).status, 200); // repetir no es un error
  });

  // --- PIN ---

  test("generar PIN: 6 dígitos, quita el bloqueo, cierra las sesiones de esa credencial y no deja el PIN en la base", async () => {
    await guardarAdministrador(prisma, CONTRASENA);
    const admin = await tokenDe(entrarAdmin());
    const deBeto = await tokenDe(entrar("REPARTIDOR", beto.id));
    const casos = [
      ["REPARTIDOR", ana.id, "repartidores", "Repartidor", "/repartidor/pedidos"],
      ["RESTAURANTE", restaurante.id, "restaurantes", "Restaurante", "/restaurante/menu"],
    ];
    for (const [rol, id, recurso, entidad, ruta] of casos) {
      const vieja = await tokenDe(entrar(rol, id));
      await fallar(5, () => entrar(rol, id, PIN_MALO));
      const r = await llamar("POST", `/admin/${recurso}/${id}/pin`, { token: admin });
      assert.equal(r.status, 200, r.texto);
      assert.deepEqual(Object.keys(r.datos).sort(), ["ok", "pin"]);
      assert.match(r.datos.pin, /^\d{6}$/);
      assert.equal(r.encabezados.get("cache-control"), "no-store");

      assert.equal((await llamar("GET", ruta, { token: vieja })).status, 401);
      assert.equal((await entrar(rol, id)).status, 401); // el PIN anterior ya no sirve
      await tokenDe(entrar(rol, id, r.datos.pin));

      const auditoria = await prisma.auditoria.findMany({ where: { entidad, entidadId: String(id) } });
      assert.deepEqual(auditoria.map((a) => [a.accion, a.usuario, a.valorAnterior, a.valorNuevo]), [["PIN GENERADO", "administrador", null, null]]);
      const credenciales = JSON.stringify(await prisma.credencial.findMany({ select: { secretoHash: true } }));
      assert.ok(!credenciales.includes(r.datos.pin));
      const lista = await llamar("GET", `/admin/${recurso}`, { token: admin });
      assert.ok(!/pin|secreto|credencial/i.test(Object.keys(lista.datos[recurso][0]).join()));
    }
    assert.equal((await llamar("GET", "/repartidor/pedidos", { token: deBeto })).status, 200);
  });

  test("generar PIN: crea el primero; 404 si no existe, 400 con id inválido y solo el administrador puede", async () => {
    await guardarAdministrador(prisma, CONTRASENA);
    const admin = await tokenDe(entrarAdmin());
    const nuevo = await prisma.repartidor.create({ data: { nombre: "Nuevo", telefono: "1", ...leerIne("NUEVO0000000000000") } });
    const r = await llamar("POST", `/admin/repartidores/${nuevo.id}/pin`, { token: admin });
    await tokenDe(entrar("REPARTIDOR", nuevo.id, r.datos?.pin));

    const deAna = await tokenDe(entrar("REPARTIDOR", ana.id));
    for (const recurso of ["repartidores", "restaurantes"]) {
      const ruta = (id) => `/admin/${recurso}/${id}/pin`;
      const inexistente = await llamar("POST", ruta(999999), { token: admin });
      assert.deepEqual([inexistente.status, inexistente.datos?.ok], [404, false]);
      assert.equal((await llamar("POST", ruta("abc"), { token: admin })).status, 400);
      assert.equal((await llamar("POST", ruta(1))).status, 401);
      assert.equal((await llamar("POST", ruta(1), { token: deAna })).status, 403);
    }
  });
});
