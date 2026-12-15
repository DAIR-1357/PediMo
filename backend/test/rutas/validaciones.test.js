// Documentos vencidos y su renovación, pedidos atorados, clientes bloqueados a mano, pedido propio y límite por IP.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { avisarDocumentos, tocaAvisar } = require("../../src/documentos");
const { crearLimiteIp, llaveDe, LIMITES_IP } = require("../../src/limiteIp");
const { leerDia, leerTexto } = require("../../src/entrada");
const { hashSecreto } = require("../../src/secretos");
const { limpiar } = require("../../src/limpieza");
const { crearReparto } = require("../../src/repartir");
const { vencerPedidos, avisarVencidos } = require("../../src/vencimientos");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo, CLAVE_PRUEBA } = require("../ayudantes/baseDatos");
const { fotos } = require("../ayudantes/solicitudes");

const MINUTO = 60_000;
const DIA = 24 * 60 * MINUTO;
const dia = (texto) => new Date(`${texto}T00:00:00.000Z`);

test("se avisa 15 días antes y el día que vence, una vez cada uno", () => {
  const vence = dia("2026-12-30");
  assert.equal(tocaAvisar(vence, dia("2026-12-14"), null), false);
  assert.equal(tocaAvisar(vence, dia("2026-12-15"), null), true);
  assert.equal(tocaAvisar(vence, dia("2026-12-20"), dia("2026-12-15")), false);
  assert.equal(tocaAvisar(vence, dia("2026-12-30"), dia("2026-12-15")), true);
  assert.equal(tocaAvisar(vence, dia("2027-01-05"), dia("2026-12-30")), false);
  assert.equal(tocaAvisar(null, dia("2027-01-05"), null), false);
});

test("las direcciones IPv6 de una misma casa cuentan juntas", () => {
  assert.equal(llaveDe("::ffff:10.0.0.1"), "10.0.0.1");
  assert.equal(llaveDe("2806:0102:1:2:aaaa::1"), llaveDe("2806:102:1:2:bbbb:cccc:dddd:eeee"));
  assert.notEqual(llaveDe("2806:102:1:2::1"), llaveDe("2806:102:1:3::1"));
});

test("un texto con un emoji partido se puede guardar, y una fecha fuera de rango se rechaza", () => {
  assert.equal(leerTexto(" Ana \ud83d", "tu nombre", 80), "Ana \ufffd");
  assert.equal(leerTexto("Ana 😀", "tu nombre", 80), "Ana 😀");
  for (const malo of ["0000-01-01", "0999-12-31", "2200-01-01"]) assert.throws(() => leerDia(malo), { status: 400 });
  assert.equal(leerDia("2099-12-31").toISOString(), "2099-12-31T00:00:00.000Z");
});

test("el límite por IP se libera al pasar el tiempo, y lo descontado no cuenta", () => {
  let ahora = new Date("2026-12-14T18:00:00Z");
  const limite = crearLimiteIp({ maximo: 2, minutos: 10, mensaje: "Espera", ahora: () => ahora });
  limite.contar("10.0.0.1")();
  limite.contar("10.0.0.1");
  limite.contar("10.0.0.1");
  assert.throws(() => limite.contar("10.0.0.1"), { status: 429 });
  limite.contar("10.0.0.2");
  ahora = new Date(ahora.getTime() + 10 * MINUTO);
  limite.contar("10.0.0.1");
});

describe("validaciones en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let push;
  let repartidor;
  let restaurante;
  let pedido;
  let ana;
  let deAna;
  const servidores = [];

  const enviarAviso = async (aviso) => void push.push(aviso.titulo);
  async function levantar(opciones = {}) {
    const s = crearApp(prisma, { ahora: () => ahora, enviarAviso, enviarCorreo: async () => {}, ...opciones }).listen(0);
    servidores.push(s);
    await new Promise((r) => s.once("listening", r));
    return `http://127.0.0.1:${s.address().port}/api`;
  }

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
    base = await levantar();
    servidor = servidores[0];
    assert.ok(servidor);
  });
  after(async () => {
    await prisma?.parametros.deleteMany();
    if (prisma) await sembrar(prisma);
    for (const s of servidores) await new Promise((r) => s.close(r));
    if (prisma) await prisma.$disconnect();
  });
  beforeEach(async () => {
    ahora = new Date("2026-12-14T18:00:00Z"); // lunes a mediodía en México
    push = [];
    await limpiarTablas(prisma);
    ({ repartidor, restaurante, pedido } = await crearPedidoEjemplo(prisma));
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    deAna = { clienteId: ana.id, origen: "APP", destinoLatitud: 17.676, destinoLongitud: -99.38 };
  });

  async function llamar(rol, id, metodo, ruta, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo,
      headers: { ...(await autorizar(prisma, rol, id)), "Content-Type": "application/json" },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    return { status: r.status, datos: await r.json() };
  }
  const reparto = (metodo, ruta, cuerpo) => llamar("REPARTIDOR", repartidor.id, metodo, `/repartidor${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const leer = () => prisma.pedido.findUnique({ where: { id: pedido.id } });
  const avanzar = (ms) => { ahora = new Date(ahora.getTime() + ms); };
  const conMoto = (datos) => prisma.repartidor.update({ where: { id: repartidor.id }, data: { tipoVehiculo: "MOTOCICLETA", licenciaVence: dia("2027-06-01"), seguroVence: dia("2027-06-01"), ...datos } });
  const tomar = () => reparto("POST", `/pedidos/${pedido.id}/tomar`, {});
  const cambio = async (idCambio, datos) =>
    (await reparto("POST", "/sincronizar", { cambios: [{ idCambio, pedidoId: pedido.id, horaTelefono: ahora.toISOString(), ...datos }] })).datos.resultados[0];
  const conPush = async () => {
    await autorizar(prisma, "REPARTIDOR", repartidor.id);
    await prisma.sesion.updateMany({ where: { credencial: { repartidorId: repartidor.id } }, data: { origen: "APP", tokenPush: "tel-rep" } });
  };

  describe("documentos vencidos", () => {
    test("el que vence hoy todavía toma pedidos; el que venció ayer, no", async () => {
      await conMoto({ licenciaVence: dia("2026-12-13") });
      const r = await tomar();
      assert.equal(r.status, 409);
      assert.match(r.datos.error, /licencia está vencida/);
      assert.equal((await reparto("POST", "/disponibilidad", { disponible: true })).status, 409);
      assert.equal((await reparto("POST", "/disponibilidad", { disponible: false })).status, 200);
      assert.match((await reparto("GET", "/disponibilidad")).datos.documentosVencidos, /licencia/);

      await conMoto({ licenciaVence: dia("2026-12-14"), disponibleHasta: new Date("2100-01-01") });
      assert.equal((await tomar()).status, 200);
    });

    test("tampoco se le asigna en automático, y en bicicleta o sin fechas no se bloquea", async () => {
      await conMoto({ seguroVence: dia("2026-12-13"), aceptaAutomatico: true });
      await crearReparto(prisma).asignar(ahora);
      assert.equal((await leer()).estado, "PENDIENTE");
      await conMoto({ licenciaVence: null, seguroVence: null });
      await crearReparto(prisma).asignar(ahora);
      assert.equal((await leer()).estado, "ASIGNADO");
    });

    test("el pedido que ya llevaba lo termina", async () => {
      await conMoto();
      await tomar();
      await conMoto({ licenciaVence: dia("2026-12-01"), seguroVence: dia("2026-12-01") });
      assert.equal((await cambio("c1", { a: "RECOGIDO" })).resultado, "APLICADO");
      assert.equal((await cambio("c2", { a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA })).resultado, "APLICADO");
    });

    test("renovar: no vale hasta que se aprueba, y las fotos nuevas reemplazan a las anteriores", async () => {
      await conMoto({ licenciaVence: dia("2026-12-13") });
      const datos = { idRegistro: "r1", tipo: "LICENCIA", venceEn: "2029-12-13", fotos: fotos("LICENCIA_FRENTE", "LICENCIA_REVERSO") };
      assert.equal((await reparto("POST", "/revisiones", { ...datos, venceEn: "2026-12-13" })).status, 400);
      assert.equal((await reparto("POST", "/revisiones", { ...datos, fotos: fotos("LICENCIA_FRENTE") })).status, 400);
      assert.equal((await reparto("POST", "/revisiones", datos)).status, 201);
      assert.equal((await reparto("POST", "/revisiones", datos)).datos.repetido, true);
      assert.equal((await reparto("POST", "/revisiones", { ...datos, idRegistro: "r2" })).status, 409);
      assert.equal((await tomar()).status, 409);

      const [pendiente] = (await admin("GET", "/revisiones")).datos.pendientes;
      assert.equal(pendiente.fotos.length, 2);
      assert.equal((await admin("GET", `/fotos/${pendiente.fotos[0].id}`)).status, 200);
      assert.equal((await admin("POST", `/revisiones/${pendiente.id}/aprobar`, {})).status, 200);
      assert.equal((await admin("POST", `/revisiones/${pendiente.id}/aprobar`, {})).status, 409);
      assert.equal((await tomar()).status, 200);
      assert.equal(await prisma.foto.count({ where: { repartidorId: repartidor.id, revisionId: null } }), 2);
      assert.equal((await admin("GET", `/fotos/${pendiente.fotos[0].id}`)).status, 200); // se sigue abriendo con otro dueño
    });

    test("rechazada dice por qué, se puede mandar otra, y sus fotos se borran a los 30 días", async () => {
      await conMoto();
      const datos = { idRegistro: "s1", tipo: "SEGURO", venceEn: "2028-01-01", fotos: fotos("POLIZA_SEGURO") };
      await reparto("POST", "/revisiones", datos);
      const [{ id }] = (await admin("GET", "/revisiones")).datos.pendientes;
      assert.equal((await admin("POST", `/revisiones/${id}/rechazar`, {})).status, 400);
      await admin("POST", `/revisiones/${id}/rechazar`, { motivo: "No se lee" });
      assert.equal((await reparto("GET", "/revisiones")).datos.revisiones[0].motivoRechazo, "No se lee");
      assert.equal((await reparto("POST", "/revisiones", { ...datos, idRegistro: "s2" })).status, 201);
      await limpiar(prisma, new Date(ahora.getTime() + 29 * DIA));
      assert.equal(await prisma.foto.count(), 2);
      await limpiar(prisma, new Date(ahora.getTime() + 30 * DIA));
      assert.equal(await prisma.foto.count(), 1); // la que espera revisión se queda
    });

    test("en bicicleta no hay nada que renovar", async () => {
      const r = await reparto("POST", "/revisiones", { idRegistro: "b1", tipo: "SEGURO", venceEn: "2028-01-01", fotos: fotos("POLIZA_SEGURO") });
      assert.equal(r.status, 409);
    });

    test("el aviso sale una sola vez por etapa", async () => {
      await conPush();
      await conMoto({ licenciaVence: dia("2026-12-20") });
      await avisarDocumentos(prisma, ahora, { enviarAviso });
      await avisarDocumentos(prisma, new Date(ahora.getTime() + DIA), { enviarAviso });
      await avisarDocumentos(prisma, new Date("2026-12-20T18:00:00Z"), { enviarAviso });
      await avisarDocumentos(prisma, new Date("2026-12-22T18:00:00Z"), { enviarAviso });
      assert.deepEqual(push, ["Tu licencia está por vencer", "Hoy vence tu licencia"]);
    });
  });

  describe("pedido atorado", () => {
    const vencer = async () => {
      const r = await vencerPedidos(prisma, ahora);
      await avisarVencidos(prisma, r, { ahora, enviarAviso });
      return r.atorados.map((p) => p.id);
    };
    const pendientes = async () => (await admin("GET", "/pedidos/pendientes")).datos.pedidos;
    const destrabar = (accion, motivo = "No contesta") => admin("POST", `/pedidos/${pedido.id}/destrabar`, { accion, motivo });

    test("sin recoger: avisa una vez a los 30 minutos, o desde que debía estar listo", async () => {
      await conPush();
      await tomar();
      await prisma.pedido.update({ where: { id: pedido.id }, data: { listoEstimado: new Date(ahora.getTime() + 20 * MINUTO) } });
      avanzar(49 * MINUTO);
      assert.deepEqual(await vencer(), []);
      avanzar(MINUTO);
      assert.deepEqual(await vencer(), [pedido.id]);
      assert.deepEqual(await vencer(), []);
      assert.equal(push.filter((t) => t.startsWith("¿Cómo vas")).length, 1);
      assert.equal((await pendientes())[0].atorado, true);
      await cambio("c1", { a: "RECOGIDO" });
      assert.deepEqual(await pendientes(), []); // al avanzar deja de estar atorado
      avanzar(60 * MINUTO);
      assert.deepEqual(await vencer(), [pedido.id]);
    });

    test("regresarlo a la lista: otro lo toma, y lo que llegue del primero se rechaza", async () => {
      await tomar();
      const r = await destrabar("SOLTAR");
      assert.equal(r.status, 200);
      const p = await leer();
      assert.deepEqual([p.estado, p.repartidorId, p.codigoRecogida], ["PENDIENTE", null, null]);
      assert.equal(p.soltadoEn.getTime(), ahora.getTime());
      assert.equal((await cambio("tarde", { a: "RECOGIDO" })).resultado, "RECHAZADO");
      assert.equal((await destrabar("SOLTAR")).status, 409);
    });

    test("ya recogido en efectivo: no se suelta; se cancela sin bloquear al cliente", async () => {
      await prisma.pedido.update({ where: { id: pedido.id }, data: deAna });
      await tomar();
      await cambio("c1", { a: "RECOGIDO" });
      assert.equal((await destrabar("SOLTAR")).status, 409);
      assert.equal((await destrabar("CANCELAR", "")).status, 400);
      assert.equal((await destrabar("CANCELAR")).status, 200);
      const p = await leer();
      assert.deepEqual([p.estado, p.porResolver, p.impago, p.motivoCancelacion], ["CANCELADO", false, false, "No contesta"]);
      assert.equal((await prisma.cliente.findUnique({ where: { id: ana.id } })).bloqueadoPorImpago, false);
      assert.equal((await cambio("tarde", { a: "ENTREGADO", claveEntrega: CLAVE_PRUEBA })).resultado, "RECHAZADO");
    });

    test("ya recogido con tarjeta: queda por resolver", async () => {
      await prisma.pedido.update({ where: { id: pedido.id }, data: { ...deAna, metodoPago: "TARJETA" } });
      await tomar();
      await cambio("c1", { a: "RECOGIDO" });
      await destrabar("CANCELAR");
      assert.equal((await leer()).porResolver, true);
    });

    test("darlo por entregado cuenta como entrega y queda en Auditoría sin la clave", async () => {
      await tomar();
      assert.equal((await destrabar("ENTREGAR")).status, 409); // sin recoger
      await cambio("c1", { a: "RECOGIDO" });
      assert.equal((await destrabar("ENTREGAR", "El cliente confirmó por teléfono")).status, 200);
      const p = await leer();
      assert.deepEqual([p.estado, p.entregadoEn.getTime()], ["ENTREGADO", ahora.getTime()]);
      const registro = await prisma.auditoria.findFirst({ where: { accion: "DESTRABADO RECOGIDO → ENTREGADO" } });
      assert.equal(registro.valorNuevo.motivo, "El cliente confirmó por teléfono");
      assert.doesNotMatch(JSON.stringify(registro), new RegExp(CLAVE_PRUEBA));
    });

    test("una acción desconocida se rechaza, y un repartidor no puede usarla", async () => {
      assert.equal((await destrabar("toString")).status, 400);
      assert.equal((await llamar("REPARTIDOR", repartidor.id, "POST", `/admin/pedidos/${pedido.id}/destrabar`, {})).status, 403);
    });
  });

  describe("cliente bloqueado a mano", () => {
    const cliente = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
    const pedir = () => cliente("POST", "/pedidos", { idRegistro: "p1", restauranteId: restaurante.id, direccionId: 1, productos: [{ productoId: 1, cantidad: 1 }] });

    test("se busca por teléfono, se bloquea con motivo, y entra pero no pide", async () => {
      assert.equal((await admin("GET", "/clientes?telefono=7470000001")).status, 404);
      const { datos } = await admin("GET", "/clientes?telefono=747%20111%202233");
      assert.deepEqual([datos.cliente.id, datos.cliente.motivoBloqueo], [ana.id, null]);
      assert.equal((await admin("POST", `/clientes/${ana.id}/bloquear`, {})).status, 400);
      assert.equal((await admin("POST", `/clientes/${ana.id}/bloquear`, { motivo: "Reportes falsos" })).status, 200);
      assert.equal((await admin("POST", `/clientes/${ana.id}/bloquear`, { motivo: "Otra vez" })).status, 409);

      const perfil = (await cliente("GET", "/perfil")).datos.perfil;
      assert.deepEqual([perfil.bloqueado, perfil.bloqueadoPorImpago], [true, false]);
      const r = await pedir();
      assert.equal(r.status, 403);
      assert.doesNotMatch(r.datos.error, /Reportes falsos/);

      assert.equal((await admin("GET", "/clientes/bloqueados")).datos.clientes[0].motivoBloqueo, "Reportes falsos");
      assert.equal((await admin("POST", `/clientes/${ana.id}/desbloquear`, { motivo: "Se aclaró" })).status, 200);
      assert.equal((await cliente("GET", "/perfil")).datos.perfil.bloqueado, false);
      assert.notEqual((await pedir()).status, 403);
    });
  });

  test("un repartidor no ve ni toma un pedido suyo, aunque lo reciba otra persona", async () => {
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { telefono: "747 555 0003" } });
    assert.deepEqual((await reparto("GET", "/pedidos/disponibles")).datos.pedidos, []);
    const r = await tomar();
    assert.deepEqual([r.status, r.datos.error], [409, "No puedes llevar un pedido tuyo"]);
    await prisma.repartidor.update({ where: { id: repartidor.id }, data: { telefono: "7475550009" } });
    assert.equal((await reparto("GET", "/pedidos/disponibles")).datos.pedidos.length, 1);
    // Con el teléfono con el que entra también se reconoce.
    await prisma.credencial.updateMany({ where: { repartidorId: repartidor.id }, data: { telefonoAcceso: "7475550003" } });
    assert.equal((await tomar()).status, 409);
  });

  describe("límite por IP", () => {
    const limitesIp = { sesion: { ...LIMITES_IP.sesion, maximo: 2 }, codigoCorreo: { ...LIMITES_IP.codigoCorreo, maximo: 2 } };
    const enviar = async (url, cuerpo, ip) =>
      (await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...(ip && { "X-Forwarded-For": ip }) }, body: JSON.stringify(cuerpo) })).status;

    test("sin proxy, una IP inventada en el encabezado no lo evade", async () => {
      const url = `${await levantar({ limitesIp })}/sesion`;
      const entrar = (n) => enviar(url, { correo: `persona${n}@correo.com`, secreto: "mala" }, `10.0.0.${n}`);
      assert.deepEqual([await entrar(1), await entrar(2), await entrar(3)], [401, 401, 429]);
      avanzar(15 * MINUTO);
      assert.equal(await entrar(4), 401);
    });

    test("con un proxy cuenta la IP que él agrega, no la que mandó el teléfono", async () => {
      const url = `${await levantar({ limitesIp, aplicacion: { soloApp: false, versionMinima: 1, proxies: 1, problema: null } })}/registro/codigo`;
      const pedir = (n, ip) => enviar(url, { correo: `persona${n}@correo.com` }, ip);
      assert.deepEqual([await pedir(1, "1.1.1.1, 9.9.9.9"), await pedir(2, "2.2.2.2, 9.9.9.9"), await pedir(3, "3.3.3.3, 9.9.9.9")], [202, 202, 429]);
      assert.equal(await pedir(4, "8.8.8.8"), 202);
    });

    const DETRAS_DE_PROXY = { soloApp: false, versionMinima: 1, proxies: 1, problema: null };

    test("una conexión no gasta los códigos de todos: tiene un máximo al día aunque espere cada hora", async () => {
      const url = `${await levantar({ aplicacion: DETRAS_DE_PROXY })}/registro/codigo`;
      let numero = 0;
      const pedir = (ip) => enviar(url, { correo: `persona${++numero}@correo.com` }, ip);
      for (let hora = 0; hora < 4; hora += 1) {
        for (let i = 0; i < 15; i += 1) assert.equal(await pedir("9.9.9.9"), 202);
        avanzar(60 * MINUTO);
      }
      assert.equal(await pedir("9.9.9.9"), 429);
      assert.equal(await pedir("8.8.8.8"), 202);
      avanzar(20 * 60 * MINUTO);
      assert.equal(await pedir("9.9.9.9"), 202);
    });

    test("5 fallos bloquean la cuenta solo para esa conexión; a los 20, para todas", async () => {
      const url = `${await levantar({ aplicacion: DETRAS_DE_PROXY })}/sesion`;
      const correo = "ana@correo.com";
      const { id } = await prisma.credencial.create({ data: { rol: "REPARTIDOR", repartidorId: repartidor.id, correo, secretoHash: await hashSecreto("la buena") } });
      const entrar = (ip, secreto, dueno = { correo }) => enviar(url, { ...dueno, secreto }, ip);
      const guardada = () => prisma.credencial.findUnique({ where: { id } });

      for (let i = 0; i < 8; i += 1) assert.equal(await entrar("9.9.9.9", "mala"), 401);
      assert.equal((await guardada()).intentosFallidos, 5); // los demás ni se compararon
      assert.equal(await entrar("9.9.9.9", "la buena"), 401);
      assert.equal(await entrar("9.9.9.9", "la buena", { rol: "REPARTIDOR", id: repartidor.id }), 401); // por correo o por número cuentan juntos
      assert.equal(await entrar("8.8.8.8", "la buena"), 200);
      assert.equal((await guardada()).intentosFallidos, 0);
      assert.equal(await entrar("9.9.9.9", "la buena"), 401); // que el dueño entre no le da más intentos al otro

      for (const ip of ["1.1.1.1", "2.2.2.2", "3.3.3.3", "4.4.4.4"]) {
        assert.equal((await guardada()).bloqueadaHasta, null);
        for (let i = 0; i < 5; i += 1) assert.equal(await entrar(ip, "mala"), 401);
      }
      assert.equal(await entrar("7.7.7.7", "la buena"), 401);
      avanzar(15 * MINUTO);
      assert.equal(await entrar("9.9.9.9", "la buena"), 200);
    });
  });
});
