// Solicitudes de incorporación: envío del solicitante, revisión del administrador y corrección, sobre pedimo_test.
// Cómo se crea la cuenta se prueba en registro.test.js.

const { test, describe, before, beforeEach, after } = require("node:test");
const assert = require("node:assert/strict");
const { crearApp } = require("../../src/app");
const { limpiar } = require("../../src/limpieza");
const { MAX_PENDIENTES } = require("../../src/rutas/solicitudes");
const { hashSecreto } = require("../../src/secretos");
const { generarToken, resumirToken } = require("../../src/sesiones");
const { sembrar } = require("../ayudantes/reglas");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");

const { deNegocio, enBicicleta, enMotocicleta, fotos, imagen } = require("../ayudantes/solicitudes");

const INE = "ABCDEF12345678XY99";
const TELEFONO = "7471112233";
const DE_REPARTIDOR = enBicicleta();
const DE_RESTAURANTE = deNegocio();
// Las 8 pm del 5 de diciembre en México: en UTC ya es día 6.
const HOY = new Date("2026-12-06T02:00:00Z");
const CLAVE = "mi clave del puesto";
const correoDe = (telefono) => `${telefono}@correo.com`;

describe("solicitudes", () => {
  let prisma;
  let servidor;
  let base;
  let reloj = HOY;
  let secretoHash;

  before(async () => {
    secretoHash = await hashSecreto(CLAVE);
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    await sembrar(prisma); // comisión general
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
  beforeEach(() => {
    reloj = HOY;
    return limpiarTablas(prisma);
  });

  async function llamar(metodo, ruta, cuerpo, encabezados = {}) {
    const r = await fetch(`${base}${ruta}`, {
      method: metodo,
      headers: { ...encabezados, ...(cuerpo !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo),
    });
    const texto = await r.text();
    return { status: r.status, texto, datos: JSON.parse(texto) };
  }
  /** Encabezado con una sesión nueva del solicitante de ese teléfono. Crea su cuenta si no la tiene. */
  async function comoSolicitante(telefonoAcceso = TELEFONO) {
    const { id: credencialId } = await prisma.credencial.upsert({
      where: { telefonoAcceso },
      create: { rol: "SOLICITANTE", telefonoAcceso, correo: correoDe(telefonoAcceso), secretoHash },
      update: {},
    });
    const token = generarToken();
    await prisma.sesion.create({ data: { credencialId, tokenHash: resumirToken(token), expiraEn: new Date("2100-01-01") } });
    return { Authorization: `Bearer ${token}` };
  }
  /** Envía con la cuenta del teléfono que trae el ejemplo. */
  const enviar = async (cuerpo) =>
    llamar("POST", "/solicitudes", cuerpo, await comoSolicitante(cuerpo?.telefono?.replace(/ /g, "")));
  const mia = async (telefono) => (await llamar("GET", "/solicitudes/mia", undefined, await comoSolicitante(telefono))).datos;
  const entrar = async () => (await llamar("POST", "/sesion", { correo: correoDe(TELEFONO), secreto: CLAVE })).datos;
  const admin = async (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, cuerpo, await autorizar(prisma, "ADMINISTRADOR"));
  const pendientes = async () => (await admin("GET", "/solicitudes")).datos.solicitudes;
  async function enviada(cuerpo) {
    assert.equal((await enviar(cuerpo)).status, 202);
    return (await pendientes())[0].id;
  }

  test("enviar no da acceso de repartidor; guarda solo los datos de su tipo y el teléfono de la cuenta", async () => {
    assert.equal((await llamar("POST", "/solicitudes", { ...DE_REPARTIDOR, telefono: "7470001111", ine: INE, direccion: "no va", estado: "APROBADA" }, await comoSolicitante())).status, 202);
    const [s] = await pendientes();
    assert.deepEqual(
      [s.tipo, s.nombre, s.telefono, s.direccion, s.contacto],
      ["REPARTIDOR", "Rosa", TELEFONO, null, null]
    );
    assert.deepEqual([await prisma.repartidor.count(), await prisma.credencial.count({ where: { rol: "REPARTIDOR" } })], [0, 0]);
    const { rol, token } = await entrar();
    assert.equal(rol, "SOLICITANTE");
    for (const ruta of ["/repartidor/pedidos", "/restaurante/perfil", "/admin/solicitudes"]) {
      assert.equal((await llamar("GET", ruta, undefined, { Authorization: `Bearer ${token}` })).status, 403, ruta);
    }
  });

  test("sin teléfono verificado no se envía", async () => {
    const yo = await comoSolicitante();
    await prisma.credencial.updateMany({ data: { telefonoAcceso: null } });
    const r = await llamar("POST", "/solicitudes", DE_REPARTIDOR, yo);
    assert.deepEqual([r.status, r.datos.faltaTelefono], [409, true]);
    const { telefono, correo, conContrasena } = (await llamar("GET", "/solicitudes/mia", undefined, yo)).datos;
    assert.deepEqual([telefono, correo, conContrasena], [null, correoDe(TELEFONO), true]);
    assert.equal(await prisma.solicitud.count(), 0);
  });

  test("datos inválidos: 400 sin guardar", async () => {
    const malas = [
      undefined, {}, { ...DE_REPARTIDOR, tipo: "ADMINISTRADOR" }, { ...DE_REPARTIDOR, nombre: " " },
      { ...DE_REPARTIDOR, fotosGuardadas: "x" }, { ...DE_REPARTIDOR, fotosGuardadas: ["x"] },
      { ...DE_RESTAURANTE, direccion: undefined }, { ...DE_RESTAURANTE, contacto: "" },
    ];
    for (const mala of malas) assert.equal((await enviar(mala)).status, 400, JSON.stringify(mala));
    assert.equal(await prisma.solicitud.count(), 0);
  });

  test("requisitos del repartidor y del negocio: cada faltante dice qué corregir y no guarda nada", async () => {
    const casos = [
      [enBicicleta({ fechaNacimiento: "2008-12-06" }), /18 años cumplidos/], // los cumple mañana, aunque en UTC ya es mañana
      [enMotocicleta({ fechaNacimiento: "2010-01-01" }), /18 años cumplidos/],
      [enBicicleta({ fechaNacimiento: "1895-01-01" }), /Revisa la fecha/],
      [enBicicleta({ fechaNacimiento: "" }), /Falta la fecha de nacimiento/],
      [enBicicleta({ tipoVehiculo: undefined }), /motocicleta o bicicleta/],
      [enBicicleta({ aceptaAviso: false }), /aviso de privacidad/],
      [enBicicleta({ fotos: fotos("INE_FRENTE") }), /Falta la foto del reverso de la INE/],
      [enBicicleta({ fotos: undefined }), /Faltan las fotos/],
      [enBicicleta({ fotos: fotos("INE_FRENTE", "INE_REVERSO", "ROSTRO") }), /no corresponde/],
      [enMotocicleta({ vehiculoPropio: undefined }), /si la moto es tuya/],
      [enMotocicleta({ tieneLicencia: false }), /necesitas licencia.*bicicleta/],
      [enMotocicleta({ placas: "??" }), /placas/],
      [enMotocicleta({ licenciaVence: "2026-12-04" }), /licencia está vencida/],
      [enMotocicleta({ seguroVence: "2026-12-04" }), /seguro está vencido/],
      [enMotocicleta({ fotos: fotos("INE_FRENTE", "INE_REVERSO", "LICENCIA_FRENTE", "LICENCIA_REVERSO") }), /póliza/],
      [deNegocio({ ubicacion: null }), /Marca en el mapa/],
      [deNegocio({ ubicacion: { latitud: -99.3, longitud: 17.5 } }), /en México/],
      [deNegocio({ ubicacion: { latitud: "17.5", longitud: "-99.3" } }), /en México/],
      [deNegocio({ giro: " " }), /giro/],
      [deNegocio({ fotos: fotos("INE_FRENTE", "INE_REVERSO") }), /Falta la foto del negocio/],
      [deNegocio({ fotos: fotos("INE_FRENTE", "INE_REVERSO", "NEGOCIO", "NEGOCIO", "NEGOCIO", "NEGOCIO") }), /Máximo 3/],
    ];
    for (const [cuerpo, mensaje] of casos) {
      const r = await enviar(cuerpo);
      assert.equal(r.status, 400, String(mensaje));
      assert.match(r.datos.error, mensaje);
    }
    assert.deepEqual([await prisma.solicitud.count(), await prisma.foto.count()], [0, 0]);
    // En el límite exacto sí se aceptan.
    assert.equal((await enviar(enMotocicleta({ fechaNacimiento: "2008-12-05", licenciaVence: "2026-12-05", seguroVence: "2026-12-05" }))).status, 202);
  });

  test("solo se aceptan fotos JPEG de hasta 500 KB; un envío enorme recibe 413", async () => {
    const con = (foto) => enBicicleta({ fotos: [{ tipo: "INE_FRENTE", imagen: foto }, { tipo: "INE_REVERSO", imagen: imagen() }] });
    const html = Buffer.from("<script>alert(1)</script>").toString("base64");
    for (const mala of [html, "no es base64", "", 7, null, `data:image/jpeg;base64,${imagen()}`, imagen("x".repeat(500 * 1024))]) {
      assert.equal((await enviar(con(mala))).status, 400, String(mala).slice(0, 40));
    }
    assert.equal((await enviar(con(imagen("x".repeat(500 * 1024 - 5))))).status, 202);
    assert.equal((await enviar(con("A".repeat(5 * 1024 * 1024)))).status, 413);
    assert.equal((await llamar("POST", "/sesion", { telefono: "A".repeat(200 * 1024) })).status, 413); // las demás rutas siguen con su límite
  });

  test("las fotos se guardan cifradas; solo el administrador las abre y queda en Auditoría; alteradas no se abren", async () => {
    await enviada(enMotocicleta());
    const [s] = await pendientes();
    assert.deepEqual([s.edad, s.placas, s.vehiculoPropio, s.licenciaVence, s.licenciaVencida], [31, "ABC12D", true, "2099-01-01", false]);
    assert.deepEqual(s.fotos.map((f) => f.tipo).sort(), ["INE_FRENTE", "INE_REVERSO", "LICENCIA_FRENTE", "LICENCIA_REVERSO", "POLIZA_SEGURO"]);
    const { id } = s.fotos.find((f) => f.tipo === "INE_FRENTE");
    const guardada = await prisma.foto.findUnique({ where: { id } });
    assert.ok(!Buffer.from(guardada.contenido).includes("INE_FRENTE"));

    const r = await admin("GET", `/fotos/${id}`);
    assert.deepEqual([r.status, r.datos.imagen], [200, imagen("INE_FRENTE")]);
    const registros = await prisma.auditoria.findMany({ where: { accion: "DOCUMENTO CONSULTADO" } });
    assert.deepEqual(registros.map((a) => [a.entidadId, a.valorNuevo.tipo, a.valorNuevo.solicitudId]), [[id, "INE_FRENTE", s.id]]);

    const { repartidor, restaurante } = await crearPedidoEjemplo(prisma);
    assert.equal((await llamar("GET", `/admin/fotos/${id}`)).status, 401);
    assert.equal((await llamar("GET", `/admin/fotos/${id}`, undefined, await autorizar(prisma, "REPARTIDOR", repartidor.id))).status, 403);
    assert.equal((await llamar("GET", `/restaurante/perfil/fotos/${id}`, undefined, await autorizar(prisma, "RESTAURANTE", restaurante.id))).status, 404);
    assert.equal((await admin("GET", "/fotos/abc")).status, 400);
    assert.equal((await admin("GET", `/fotos/${crypto.randomUUID()}`)).status, 404);

    // Cambiada por la de otra fila.
    const otra = await prisma.foto.findUnique({ where: { id: s.fotos.find((f) => f.tipo === "INE_REVERSO").id } });
    await prisma.foto.update({ where: { id }, data: { contenido: otra.contenido } });
    assert.equal((await admin("GET", `/fotos/${id}`)).status, 500);
  });

  test("código de invitación: se pide solo con bono, uno inventado da 400, y al aprobar queda quién invitó", async () => {
    assert.equal((await mia()).pideCodigo, false);
    const { id: reglas, vigenteDesde } = await prisma.parametros.findFirst({ where: { vigenteHasta: null } });
    await prisma.parametros.update({ where: { id: reglas }, data: { bonoReferido: "50", vigenteDesde: new Date("2020-01-01") } });
    try {
      assert.equal((await mia()).pideCodigo, true);
    } finally {
      await prisma.parametros.update({ where: { id: reglas }, data: { bonoReferido: "0", vigenteDesde } });
    }
    const { repartidor: quienInvita } = await crearPedidoEjemplo(prisma);
    await prisma.repartidor.update({ where: { id: quienInvita.id }, data: { codigoInvitacion: "ABC234" } });
    assert.equal((await enviar(enMotocicleta({ codigoInvitacion: "ZZZ999" }))).status, 400);
    assert.equal((await enviar(enMotocicleta({ codigoInvitacion: "abc-234" }))).status, 202);
    const [s] = (await admin("GET", "/solicitudes")).datos.solicitudes;
    assert.equal(s.invitadoPor.id, quienInvita.id);
    const alta = await admin("POST", `/solicitudes/${s.id}/aprobar`, { nombre: "Rosa", telefono: TELEFONO, ine: INE });
    assert.equal((await prisma.repartidor.findUnique({ where: { id: alta.datos.id } })).invitadoPorId, quienInvita.id);
  });

  test("perfil del repartidor: sin completarlo no ve ni toma pedidos; después sí, y puede cambiar una foto", async () => {
    const { pedido, repartidor: anterior } = await crearPedidoEjemplo(prisma);
    const id = await enviada(enMotocicleta());
    const alta = await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "Rosa", telefono: TELEFONO, ine: INE });
    assert.equal(alta.status, 201, alta.texto);
    assert.equal(await prisma.foto.count({ where: { repartidorId: alta.datos.id, solicitudId: null } }), 5);
    const { token } = await entrar();
    const yo = (metodo, ruta, cuerpo) => llamar(metodo, `/repartidor${ruta}`, cuerpo, { Authorization: `Bearer ${token}` });

    const { perfil } = (await yo("GET", "/perfil")).datos;
    assert.deepEqual([perfil.pendiente, perfil.tipoVehiculo, perfil.placas, perfil.fotos], [true, "MOTOCICLETA", "ABC12D", []]);
    assert.equal((await yo("GET", "/pedidos/disponibles")).status, 403);
    assert.equal((await yo("POST", `/pedidos/${pedido.id}/tomar`, {})).status, 403);
    assert.equal((await yo("POST", "/disponibilidad", { disponible: true })).status, 403);
    assert.equal((await yo("GET", "/pedidos")).status, 200);

    const completo = { marca: "Italika", modelo: "FT150", color: "Rojo", fotos: fotos("ROSTRO", "VEHICULO") };
    for (const malo of [{ ...completo, marca: "" }, { ...completo, fotos: fotos("ROSTRO") }, { ...completo, fotos: fotos("ROSTRO", "VEHICULO", "INE_FRENTE") }, {}]) {
      assert.equal((await yo("POST", "/perfil", malo)).status, 400);
    }
    assert.equal((await yo("GET", "/pedidos/disponibles")).status, 403);
    assert.equal((await yo("POST", "/perfil", completo)).datos.perfil.pendiente, false);
    assert.equal((await yo("POST", "/disponibilidad", { disponible: true })).status, 200);
    assert.equal((await yo("POST", `/pedidos/${pedido.id}/tomar`, {})).status, 200);

    // Cambia solo el rostro: la foto de la moto se conserva, y la del rostro sigue siendo la anterior hasta que se apruebe.
    const cambio = { marca: "Italika", modelo: "FT150", color: "Negro", fotos: [{ tipo: "ROSTRO", imagen: imagen("otro rostro") }] };
    assert.equal((await yo("POST", "/perfil", cambio)).datos.perfil.color, "Negro");
    assert.equal((await yo("GET", "/perfil/fotos/ROSTRO")).datos.imagen, imagen("ROSTRO"));
    const [{ id: revisionId }] = (await admin("GET", "/revisiones")).datos.pendientes;
    assert.equal((await admin("POST", `/revisiones/${revisionId}/aprobar`)).status, 200);
    assert.equal((await yo("GET", "/perfil/fotos/ROSTRO")).datos.imagen, imagen("otro rostro"));
    assert.equal((await yo("GET", "/perfil/fotos/VEHICULO")).datos.imagen, imagen("VEHICULO"));
    assert.equal((await yo("GET", "/perfil/fotos/INE_FRENTE")).status, 404);
    assert.equal(await prisma.foto.count({ where: { repartidorId: alta.datos.id } }), 7);

    // Los repartidores que ya estaban no se bloquean.
    const deAntes = await autorizar(prisma, "REPARTIDOR", anterior.id);
    assert.equal((await llamar("GET", "/repartidor/pedidos/disponibles", undefined, deAntes)).status, 200);
    assert.equal((await llamar("GET", "/repartidor/perfil/fotos/ROSTRO", undefined, deAntes)).status, 404);

    // El administrador lo ve y corrige los datos de la moto; a quien no tiene moto no se le ponen placas.
    assert.equal((await admin("PATCH", `/repartidores/${alta.datos.id}`, { placas: "xyz 98", seguroVence: "2026-12-01" })).status, 200);
    const r = (await admin("GET", "/repartidores")).datos.repartidores.find((x) => x.id === alta.datos.id);
    assert.deepEqual([r.placas, r.seguroVencido, r.vehiculoColor, r.perfilPendiente, r.fotos.length], ["XYZ98", true, "Negro", false, 7]);
    assert.equal((await admin("PATCH", `/repartidores/${anterior.id}`, { placas: "XYZ98" })).status, 400);
  });

  test("en bicicleta: no se guarda nada de moto y el perfil pide solo el color", async () => {
    const id = await enviada(enBicicleta({ placas: "ABC12D", licenciaVence: "2000-01-01" }));
    const [s] = await pendientes();
    assert.deepEqual([s.tipoVehiculo, s.placas, s.licenciaVence, s.licenciaVencida], ["BICICLETA", null, null, false]);
    await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "Rosa", telefono: TELEFONO, ine: INE });
    const { token } = await entrar();
    const r = await llamar("POST", "/repartidor/perfil", { color: "Azul", fotos: fotos("ROSTRO", "VEHICULO") }, { Authorization: `Bearer ${token}` });
    assert.deepEqual([r.status, r.datos.perfil.color, r.datos.perfil.marca], [200, "Azul", null]);
  });

  test("negocio: la cuenta queda con giro, ubicación y fotos; ve las suyas pero no la INE; la baja borra la INE", async () => {
    const id = await enviada(deNegocio({ giro: "Farmacia" }));
    const alta = await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "Fonda Rosa", direccion: "Centro 8", contacto: "Rosa" });
    assert.equal(alta.status, 201, alta.texto);
    const negocioId = alta.datos.id;
    const { restaurante } = (await admin("GET", `/restaurantes/${negocioId}/menu`)).datos;
    assert.deepEqual([restaurante.giro, restaurante.ubicacion, restaurante.fotos.length], ["Farmacia", { latitud: 17.561235, longitud: -99.3 }, 3]);

    const { token } = await entrar();
    const yo = (ruta) => llamar("GET", `/restaurante${ruta}`, undefined, { Authorization: `Bearer ${token}` });
    const { perfil } = (await yo("/perfil")).datos;
    assert.deepEqual([perfil.giro, perfil.fotos.map((f) => f.tipo)], ["Farmacia", ["NEGOCIO"]]);
    assert.equal((await yo(`/perfil/fotos/${perfil.fotos[0].id}`)).datos.imagen, imagen("NEGOCIO"));
    assert.equal((await yo(`/perfil/fotos/${restaurante.fotos.find((f) => f.tipo === "INE_FRENTE").id}`)).status, 404);

    const editado = await admin("PATCH", `/restaurantes/${negocioId}`, { ubicacion: { latitud: 17.5, longitud: -99.4 }, giro: "Otro giro" });
    assert.deepEqual([editado.datos.restaurante.ubicacion.longitud, editado.datos.restaurante.giro], [-99.4, "Otro giro"]);
    assert.equal((await admin("POST", `/restaurantes/${negocioId}/estado`, { estado: "SUSPENDIDO", motivo: "x" })).status, 200);
    assert.equal(await prisma.foto.count(), 3);
    assert.equal((await admin("POST", `/restaurantes/${negocioId}/estado`, { estado: "BAJA", motivo: "x" })).status, 200);
    assert.deepEqual((await prisma.foto.findMany()).map((f) => f.tipo), ["NEGOCIO"]);
  });

  test("no se aprueba sin cuenta, sin fotos de la INE ni con la licencia vencida durante la espera; la baja borra los documentos", async () => {
    const datos = { nombre: "Rosa", telefono: TELEFONO, ine: INE };
    const vieja = await prisma.solicitud.create({ data: { tipo: "REPARTIDOR", nombre: "X", telefono: "7470009999" } });
    assert.equal((await pendientes())[0].conCuenta, false);
    assert.match((await admin("POST", `/solicitudes/${vieja.id}/aprobar`, datos)).datos.error, /sin verificar el teléfono/);
    const { id: credencialId } = await prisma.credencial.create({ data: { rol: "SOLICITANTE", secretoHash } });
    await prisma.solicitud.update({ where: { id: vieja.id }, data: { credencialId } });
    assert.match((await admin("POST", `/solicitudes/${vieja.id}/aprobar`, datos)).datos.error, /no trae fotos de la INE/);
    await prisma.solicitud.delete({ where: { id: vieja.id } });

    const id = await enviada(enMotocicleta({ licenciaVence: "2026-12-10" }));
    reloj = new Date("2026-12-11T18:00:00Z");
    const vencida = await admin("POST", `/solicitudes/${id}/aprobar`, datos);
    assert.deepEqual([vencida.status, vencida.datos.error], [409, "La licencia está vencida"]);
    reloj = HOY;
    const alta = await admin("POST", `/solicitudes/${id}/aprobar`, datos);
    assert.equal(alta.status, 201);
    assert.equal((await admin("POST", `/repartidores/${alta.datos.id}/estado`, { estado: "BAJA", motivo: "x" })).status, 200);
    assert.equal(await prisma.foto.count(), 0);
  });

  test("una pendiente por cuenta: repetir el envío responde igual y no cambia la que está en revisión", async () => {
    const yo = await comoSolicitante();
    const aLaVez = await Promise.all([DE_REPARTIDOR, DE_REPARTIDOR, DE_RESTAURANTE].map((c) => llamar("POST", "/solicitudes", c, yo)));
    assert.deepEqual(aLaVez.map((r) => r.status), [202, 202, 202]);
    assert.equal((await pendientes()).length, 1);
    assert.equal((await enviar({ ...DE_REPARTIDOR, nombre: "Otro nombre" })).status, 202);
    assert.notEqual((await pendientes())[0].nombre, "Otro nombre");
  });

  test("sin sesión de solicitante no se envía ni se consulta", async () => {
    const { repartidor } = await crearPedidoEjemplo(prisma);
    for (const [metodo, ruta] of [["GET", "/solicitudes/mia"], ["POST", "/solicitudes"]]) {
      assert.equal((await llamar(metodo, ruta)).status, 401);
      assert.equal((await llamar(metodo, ruta, undefined, await autorizar(prisma, "REPARTIDOR", repartidor.id))).status, 403);
    }
  });

  test("corregir una rechazada: ve el motivo, sus datos y qué fotos tiene; cambia solo lo necesario", async () => {
    assert.deepEqual(await mia(), { ok: true, correo: correoDe(TELEFONO), conContrasena: true, conGoogle: false, telefono: TELEFONO, pideCodigo: false, solicitud: null });
    const id = await enviada(enMotocicleta());
    const revision = (await mia()).solicitud;
    assert.deepEqual([revision.estado, revision.motivo, revision.fotos], ["PENDIENTE", null, []]);
    await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "INE borrosa" });

    const { solicitud } = await mia();
    assert.deepEqual(
      [solicitud.estado, solicitud.motivo, solicitud.nombre, solicitud.placas, solicitud.fechaNacimiento, solicitud.fotos.length],
      ["RECHAZADA", "INE borrosa", "Rosa", "ABC12D", "1995-03-10", 5]
    );
    assert.ok(solicitud.fotos.every((f) => Object.keys(f).sort().join() === "id,tipo"));

    const guardadas = solicitud.fotos.filter((f) => f.tipo !== "INE_FRENTE").map((f) => f.id);
    const correccion = enMotocicleta({ fotos: [{ tipo: "INE_FRENTE", imagen: imagen("nítida") }], fotosGuardadas: guardadas });
    assert.equal((await enviar({ ...correccion, fotos: [] })).status, 400); // falta el frente
    assert.equal((await enviar({ ...correccion, fotosGuardadas: solicitud.fotos.map((f) => f.id) })).status, 400); // sobra uno
    assert.equal((await enviar(correccion)).status, 202);
    assert.equal((await enviar(correccion)).status, 202); // se perdió la respuesta y lo repite

    const [nueva] = await pendientes();
    assert.notEqual(nueva.id, id);
    assert.deepEqual([nueva.fotos.length, await prisma.foto.count()], [5, 5]);
    const abrir = async (tipo) => (await admin("GET", `/fotos/${nueva.fotos.find((f) => f.tipo === tipo).id}`)).datos.imagen;
    assert.deepEqual([await abrir("INE_FRENTE"), await abrir("INE_REVERSO")], [imagen("nítida"), imagen("INE_REVERSO")]);
  });

  test("no se pueden usar las fotos de otra persona", async () => {
    const id = await enviada(DE_REPARTIDOR);
    await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "x" });
    const ajenas = (await mia()).solicitud.fotos.map((f) => f.id);
    assert.equal((await enviar({ ...DE_REPARTIDOR, telefono: "7479998877", fotos: [], fotosGuardadas: ajenas })).status, 409);
    assert.equal(await prisma.foto.count({ where: { solicitudId: id } }), 2);
  });

  test("a los 30 días del rechazo las fotos ya no se usan y se borran; las pendientes no", async () => {
    const id = await enviada(DE_REPARTIDOR);
    await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "x" });
    assert.equal((await enviar({ ...DE_RESTAURANTE, telefono: "7479998877" })).status, 202);
    const fotosGuardadas = (await mia()).solicitud.fotos.map((f) => f.id);
    const dia30 = HOY.getTime() + 30 * 24 * 60 * 60 * 1000;
    await limpiar(prisma, new Date(dia30 - 1));
    assert.equal(await prisma.foto.count(), 5);
    reloj = new Date(dia30);
    assert.deepEqual((await mia()).solicitud.fotos, []);
    assert.equal((await enviar({ ...DE_REPARTIDOR, fotos: [], fotosGuardadas })).status, 409);
    await limpiar(prisma, reloj);
    assert.equal(await prisma.foto.count(), 3);
    assert.equal((await mia()).solicitud.nombre, "Rosa"); // los datos escritos se conservan
  });

  test("con el tope de pendientes responde 429", async () => {
    await prisma.solicitud.createMany({
      data: Array.from({ length: MAX_PENDIENTES }, (_, i) => ({ tipo: "REPARTIDOR", nombre: "X", telefono: String(7_000_000_000 + i) })),
    });
    assert.equal((await enviar(DE_REPARTIDOR)).status, 429);
    assert.equal(await prisma.solicitud.count(), MAX_PENDIENTES);
  });

  test("aprobar repartidor y negocio: su misma cuenta cambia de rol, conserva la contraseña y debe volver a entrar", async () => {
    const casos = [
      [DE_REPARTIDOR, { nombre: "Rosa Díaz", telefono: TELEFONO, ine: INE }, "REPARTIDOR"],
      [{ ...DE_RESTAURANTE, telefono: "7471112244" }, { nombre: "Fonda Rosa", direccion: "Centro 8", contacto: "Rosa" }, "RESTAURANTE"],
    ];
    for (const [solicitud, alta, tipo] of casos) {
      const id = await enviada(solicitud);
      const deAntes = await comoSolicitante(solicitud.telefono.replace(/ /g, ""));
      const r = await admin("POST", `/solicitudes/${id}/aprobar`, alta);
      assert.equal(r.status, 201, r.texto);
      assert.deepEqual([r.datos.tipo, r.datos.nombre], [tipo, alta.nombre]);
      assert.equal((await llamar("GET", "/solicitudes/mia", undefined, deAntes)).status, 401);
      const sesion = await llamar("POST", "/sesion", { correo: correoDe(r.datos.telefono), secreto: CLAVE });
      assert.deepEqual([sesion.status, sesion.datos.rol, sesion.datos.id], [200, tipo, r.datos.id]);
      assert.deepEqual(await pendientes(), []);
      const auditoria = JSON.stringify(await prisma.auditoria.findMany());
      assert.ok(!auditoria.includes(INE) && !auditoria.includes(CLAVE));
    }
    assert.equal((await prisma.restaurante.findFirst()).comisionPorcentaje.toFixed(2), "10.00"); // la general
  });

  test("doble toque al aprobar: una sola cuenta; después no se puede aprobar ni rechazar", async () => {
    const id = await enviada(DE_REPARTIDOR);
    const alta = { nombre: "Rosa", telefono: TELEFONO, ine: INE };
    const aLaVez = await Promise.all([1, 2].map(() => admin("POST", `/solicitudes/${id}/aprobar`, alta)));
    assert.deepEqual(aLaVez.map((r) => r.status).sort(), [201, 409]);
    assert.match(aLaVez.find((r) => r.status === 409).datos.error, /ya se aprobó: es el repartidor número 1/);
    assert.equal(await prisma.repartidor.count(), 1);
    assert.equal((await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "x" })).status, 409);
  });

  test("si la cuenta no se puede crear, la solicitud sigue pendiente y no queda nada a medias", async () => {
    const id = await enviada(DE_REPARTIDOR);
    assert.equal((await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "Rosa", telefono: TELEFONO })).status, 400); // falta la INE
    const otro = { nombre: "Otro", telefono: "7470001111", ine: INE };
    assert.equal((await admin("POST", "/repartidores", otro)).status, 201);
    const antes = await prisma.repartidor.count();
    assert.equal((await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "Rosa", telefono: TELEFONO, ine: INE })).status, 409); // INE repetida
    assert.equal((await entrar()).rol, "SOLICITANTE");
    assert.equal(await prisma.repartidor.count(), antes);
    assert.equal((await pendientes()).length, 1);
  });

  test("rechazar pide motivo, conserva las fotos y permite volver a enviar", async () => {
    const id = await enviada(DE_RESTAURANTE);
    assert.equal((await admin("POST", `/solicitudes/${id}/rechazar`, {})).status, 400);
    assert.equal((await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "Fuera de zona" })).status, 200);
    assert.equal((await admin("POST", `/solicitudes/${id}/aprobar`, { nombre: "F", direccion: "C", contacto: "R" })).status, 409);
    assert.equal(await prisma.restaurante.count(), 0);
    assert.equal(await prisma.foto.count(), 3);
    assert.notEqual(await enviada(DE_RESTAURANTE), id);
    assert.equal(await prisma.foto.count(), 3); // mandó todas: las anteriores se borran
  });

  test("rechazadas: una por teléfono, con el último motivo; sale al aprobarse la siguiente", async () => {
    const rechazadas = async () => (await admin("GET", "/solicitudes/rechazadas")).datos.solicitudes;
    const rechazar = async (id, motivo) => assert.equal((await admin("POST", `/solicitudes/${id}/rechazar`, { motivo })).status, 200);
    const resumen = async () => (await rechazadas()).map((s) => [s.tipo, s.motivo, s.veces, s.otraPendiente, s.avisadaEn]);

    const primera = await enviada(DE_REPARTIDOR);
    assert.deepEqual(await rechazadas(), []);
    await rechazar(primera, "INE borrosa");
    assert.deepEqual(await rechazadas(), [{
      id: primera, tipo: "REPARTIDOR", nombre: "Rosa", telefono: TELEFONO, motivo: "INE borrosa", rechazadaEn: HOY.toISOString(),
      avisadaEn: null, veces: 1, otraPendiente: false,
    }]);
    assert.equal((await admin("POST", `/solicitudes/${primera}/aviso`, { avisado: true })).status, 200);

    reloj = new Date("2026-12-07T02:00:00Z");
    const segunda = await enviada(DE_REPARTIDOR);
    assert.deepEqual(await resumen(), [["REPARTIDOR", "INE borrosa", 1, true, HOY.toISOString()]]);
    await rechazar(segunda, "INE vencida"); // motivo nuevo, y de este todavía no se avisa
    assert.deepEqual(await resumen(), [["REPARTIDOR", "INE vencida", 2, false, null]]);

    // La misma cuenta puede corregir a negocio.
    reloj = new Date("2026-12-08T02:00:00Z");
    await rechazar(await enviada(DE_RESTAURANTE), "Fuera de zona");
    assert.deepEqual(await resumen(), [["RESTAURANTE", "Fuera de zona", 3, false, null]]);
    const tercera = await enviada(DE_REPARTIDOR);
    assert.equal((await admin("POST", `/solicitudes/${tercera}/aprobar`, { nombre: "Rosa", telefono: TELEFONO, ine: INE })).status, 201);
    assert.deepEqual(await resumen(), []);
    assert.equal(await prisma.solicitud.count({ where: { estado: "RECHAZADA" } }), 3); // el historial se conserva
  });

  test("aviso de rechazo: se marca, repetirlo no cambia la fecha y se puede desmarcar; solo en rechazadas", async () => {
    const id = await enviada(DE_REPARTIDOR);
    const avisar = async (avisado) => (await admin("POST", `/solicitudes/${id}/aviso`, { avisado })).status;
    const fecha = async () => (await prisma.solicitud.findUnique({ where: { id } })).avisoRechazoEn;
    assert.equal(await avisar(true), 409);
    await admin("POST", `/solicitudes/${id}/rechazar`, { motivo: "x" });
    for (const malo of [undefined, null, "true", 1]) assert.equal(await avisar(malo), 400);
    assert.equal(await avisar(true), 200);
    reloj = new Date("2026-12-07T02:00:00Z");
    assert.equal(await avisar(true), 200);
    assert.deepEqual(await fecha(), HOY);
    assert.equal(await avisar(false), 200);
    assert.equal(await fecha(), null);
    const registros = await prisma.auditoria.findMany({ where: { accion: "AVISO DE RECHAZO" }, orderBy: { id: "asc" } });
    assert.deepEqual(registros.map((a) => [a.entidadId, a.valorNuevo.avisado].join()), [`${id},true`, `${id},false`]);
  });

  test("solo el administrador las ve y resuelve; 404 si no existe", async () => {
    const { restaurante } = await crearPedidoEjemplo(prisma);
    const deRestaurante = await autorizar(prisma, "RESTAURANTE", restaurante.id);
    for (const [metodo, ruta] of [["GET", ""], ["POST", "/1/aprobar"], ["POST", "/1/rechazar"], ["GET", "/rechazadas"], ["POST", "/1/aviso"]]) {
      assert.equal((await llamar(metodo, `/admin/solicitudes${ruta}`)).status, 401);
      assert.equal((await llamar(metodo, `/admin/solicitudes${ruta}`, undefined, deRestaurante)).status, 403);
    }
    assert.equal((await admin("POST", "/solicitudes/999/aprobar", {})).status, 404);
    assert.equal((await admin("POST", "/solicitudes/999/rechazar", { motivo: "x" })).status, 404);
    assert.equal((await admin("POST", "/solicitudes/999/aviso", { avisado: true })).status, 404);
    assert.equal((await admin("POST", "/solicitudes/abc/aprobar", {})).status, 400);
  });
});
