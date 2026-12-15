// Eliminar la cuenta: cliente y solicitante al momento; repartidor y negocio por solicitud, y los cierra el administrador.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { aplicarCupon } = require("../../src/cupones");
const { crearOcultador } = require("../../src/eliminarCuenta");
const { limpiar } = require("../../src/limpieza");
const { cifrar } = require("../../src/fotos");
const { hashSecreto } = require("../../src/secretos");
const { generarToken, resumirToken } = require("../../src/sesiones");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, correoVerificado, crearPedido, crearPedidoEjemplo } = require("../ayudantes/baseDatos");
const { GOOGLE_PRUEBA, credencialGoogle } = require("../ayudantes/google");
const { imagen } = require("../ayudantes/solicitudes");

const CLAVE = "mi clave larga";
const TELEFONO = "7471234567";
const CORREO = "xochitl@correo.com";
const NOMBRE = "Xóchitl Ñandú";
const RECEPTOR = "Wenceslao Quiroga";
const AHORA = new Date("2026-12-14T18:00:00Z"); // lunes

test("el ocultador quita nombres completos y teléfonos con separadores, sin tocar otras palabras", () => {
  const ocultar = crearOcultador(["Ana", "7471234567", null, ""]);
  assert.equal(ocultar("Le hablé a ANA al 747 123-4567 mañana"), "Le hablé a [eliminado] al [eliminado] mañana");
  assert.equal(ocultar(null), null);
  assert.equal(crearOcultador([])("igual"), "igual");
});

describe("eliminar la cuenta en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ultimoCodigo;

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    servidor = crearApp(prisma, { ahora: () => AHORA, enviarCorreo: async () => {}, enviarCodigo: async ({ codigo }) => (ultimoCodigo = codigo), google: GOOGLE_PRUEBA }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  after(async () => {
    await new Promise((r) => servidor?.close(r));
    await prisma?.$disconnect();
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    await prisma.telefonoBloqueado.deleteMany();
    await sembrar(prisma);
  });

  async function llamar(metodo, ruta, encabezados, cuerpo) {
    const r = await fetch(base + ruta, {
      method: metodo, headers: { "Content-Type": "application/json", ...encabezados }, ...(cuerpo ? { body: JSON.stringify(cuerpo) } : {}),
    });
    return { status: r.status, datos: await r.json() };
  }
  const admin = async (metodo, ruta, cuerpo) => llamar(metodo, `/admin${ruta}`, await autorizar(prisma, "ADMINISTRADOR"), cuerpo);

  async function darAcceso(dueno) {
    const token = generarToken();
    const { id } = await prisma.credencial.create({
      data: { ...dueno, secretoHash: await hashSecreto(CLAVE), sesiones: { create: { tokenHash: resumirToken(token), expiraEn: new Date("2100-01-01") } } },
    });
    return { id, encabezados: { Authorization: `Bearer ${token}` } };
  }
  async function crearCliente(datos = {}) {
    const cliente = await prisma.cliente.create({ data: { nombre: NOMBRE, telefono: TELEFONO, ...datos } });
    const { encabezados } = await darAcceso({ rol: "CLIENTE", ambito: "CLIENTE", clienteId: cliente.id, telefonoCliente: cliente.telefono, correo: CORREO });
    await correoVerificado(prisma, CORREO); // el código que pidió también se borra
    return { cliente, encabezados };
  }
  /** Tablas donde queda ese texto, en cualquier columna. */
  async function buscarEnTodo(textos) {
    const tablas = await prisma.$queryRaw`SELECT table_name AS t FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`;
    const donde = [];
    for (const { t } of tablas) {
      for (const texto of textos) {
        const [{ n }] = await prisma.$queryRawUnsafe(`SELECT count(*)::int AS n FROM "${t}" x WHERE to_jsonb(x)::text ILIKE $1`, `%${texto}%`);
        if (n > 0) donde.push(`${t}: ${texto}`);
      }
    }
    return donde;
  }
  function foto(tipo, dueno) {
    const f = { id: crypto.randomUUID(), tipo };
    return { ...f, ...dueno, contenido: cifrar(f, Buffer.from(imagen(tipo), "base64")) };
  }

  async function pedidoDe(cliente, { estado = "ENTREGADO", ...datos } = {}) {
    const { restaurante, repartidor, pedido } = await crearPedidoEjemplo(prisma, { estado, asignado: estado !== "PENDIENTE" });
    await prisma.pedido.update({
      where: { id: pedido.id },
      data: {
        origen: "APP", clienteId: cliente.id, clienteNombre: NOMBRE, clienteTelefono: TELEFONO, clienteDireccion: "Callejón Zafiro 9",
        destinoLatitud: 17.5543, destinoLongitud: -99.3521, notas: "Timbre Zafiro", ...datos,
      },
    });
    return { restaurante, repartidor, pedido };
  }

  describe("cliente", () => {
    test("no queda su nombre, teléfono ni dirección en ninguna tabla, y los montos no cambian", async () => {
      const { cliente, encabezados } = await crearCliente();
      const { restaurante, repartidor, pedido } = await pedidoDe(cliente, { metodoPago: "TARJETA", receptorNombre: RECEPTOR, receptorTelefono: "7479998877", motivoRechazo: `No contestó ${NOMBRE}` });
      const producto = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Pozole", precio: "300.00" } });
      await prisma.pedidoProducto.create({ data: { pedidoId: pedido.id, productoId: producto.id, cantidad: 1, precioUnitario: "300.00", notas: "Para Zafiro" } });
      await prisma.direccionCliente.create({ data: { clienteId: cliente.id, etiqueta: "Casa", direccion: "Callejón Zafiro 9", latitud: 17.5543, longitud: -99.3521 } });
      await prisma.mensajeChat.create({ data: { idRegistro: "m1", pedidoId: pedido.id, repartidorId: repartidor.id, autor: "CLIENTE", texto: "Soy de Zafiro" } });
      await prisma.calificacion.create({ data: { pedidoId: pedido.id, restauranteId: restaurante.id, repartidorId: repartidor.id, negocio: 5, entrega: 4, comentario: "Firma Zafiro" } });
      await prisma.reporteSoporte.create({
        data: { idRegistro: "r1", categoria: "OTRO", descripcion: "Vivo en Zafiro", respuesta: "Listo", estado: "RESUELTO", resueltoEn: AHORA, clienteId: cliente.id, pedidoId: pedido.id, fotos: { create: foto("REPORTE", {}) } },
      });
      await prisma.reporteSoporte.create({ data: { idRegistro: "r2", categoria: "OTRO", descripcion: `${NOMBRE} no abría`, repartidorId: repartidor.id, pedidoId: pedido.id } });
      await prisma.auditoria.create({
        data: {
          entidad: "Pedido", entidadId: String(pedido.id), accion: "ENTREGADO", usuario: "sistema", valorAnterior: { id: pedido.id, clienteNombre: NOMBRE, clienteTelefono: TELEFONO, montoComida: "300" },
          valorNuevo: { clienteDireccion: "Callejón Zafiro 9", motivo: `Habló ${NOMBRE} al 747 123 4567` },
        },
      });
      await prisma.mensajeContacto.create({ data: { nombre: NOMBRE, telefono: TELEFONO, motivo: "DUDA", mensaje: "Hola" } });
      const antes = await prisma.pedido.findUnique({ where: { id: pedido.id } });

      const r = await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE });
      assert.equal(r.status, 200, JSON.stringify(r.datos));
      assert.deepEqual(await buscarEnTodo([NOMBRE, TELEFONO, "747 123 4567", "Zafiro", RECEPTOR, "7479998877", "17.5543"]), []);
      assert.equal(await prisma.foto.count(), 0);

      const despues = await prisma.pedido.findUnique({ where: { id: pedido.id } });
      for (const campo of ["montoComida", "tarifaCliente", "pagoRepartidor", "comisionEnvio", "comisionRestaurante"]) assert.equal(String(despues[campo]), String(antes[campo]));
      assert.deepEqual([despues.estado, despues.dia, despues.clienteNombre], [antes.estado, antes.dia, "Cuenta eliminada"]);
      const copia = await prisma.auditoria.findFirst({ where: { accion: "ENTREGADO" } });
      assert.equal(copia.valorAnterior.montoComida, "300");
      assert.equal((await prisma.calificacion.findFirst()).negocio, 5);

      assert.equal((await llamar("GET", "/cliente/cuenta/perfil", encabezados)).status, 401);
      assert.equal((await llamar("POST", "/sesion", {}, { correo: CORREO, secreto: CLAVE, como: "cliente" })).status, 401);
      const panel = await admin("GET", `/pedidos?dia=2026-11-25`);
      assert.equal(panel.status, 200);
      assert.equal(panel.datos.pedidos[0].clienteNombre, "Cuenta eliminada");
    });

    test("pide la contraseña, y 5 fallos la bloquean un rato", async () => {
      const { cliente, encabezados } = await crearCliente();
      assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, {})).status, 400);
      for (let i = 0; i < 5; i++) assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: "otra" })).status, 400);
      assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE })).status, 429);
      assert.equal((await prisma.cliente.findUnique({ where: { id: cliente.id } })).nombre, NOMBRE);
    });

    test("no se puede con un pedido en curso, sin resolver, un reporte abierto o una devolución pendiente", async () => {
      const { cliente, encabezados } = await crearCliente();
      const { pedido } = await pedidoDe(cliente, { estado: "RECOGIDO", metodoPago: "TARJETA" });
      const intentar = () => llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE });
      const falta = async (texto) => {
        const r = await intentar();
        assert.equal(r.status, 409);
        assert.equal(r.datos.pendientes.length, 1);
        assert.match(r.datos.pendientes[0], texto);
        assert.deepEqual((await llamar("GET", "/cliente/cuenta/eliminacion", encabezados)).datos.pendientes, r.datos.pendientes);
      };
      await falta(/en curso/);
      await prisma.pedido.update({ where: { id: pedido.id }, data: { estado: "CANCELADO", porResolver: true } });
      await falta(/revisando/);
      await prisma.pedido.update({ where: { id: pedido.id }, data: { porResolver: false, causaCancelacion: "REPARTIDOR" } });
      const pago = await prisma.pago.create({ data: { pedidoId: pedido.id, proveedor: "simulado", idPreferencia: "p1", idPago: "1", estado: "APROBADO", monto: "330.00" } });
      await falta(/devolución/);
      await prisma.pago.update({ where: { id: pago.id }, data: { estado: "REEMBOLSADO" } });
      const reporte = await prisma.reporteSoporte.create({ data: { idRegistro: "r1", categoria: "OTRO", descripcion: "Algo", clienteId: cliente.id } });
      await falta(/reporte/);
      await prisma.reporteSoporte.update({ where: { id: reporte.id }, data: { estado: "RESUELTO", respuesta: "Ya", resueltoEn: AHORA } });
      assert.equal((await intentar()).status, 200);
    });

    test("con saldo a favor avisa, y solo sigue si acepta perderlo", async () => {
      const { cliente, encabezados } = await crearCliente();
      const { pedido } = await pedidoDe(cliente);
      const reporte = await prisma.reporteSoporte.create({ data: { idRegistro: "r1", categoria: "OTRO", descripcion: "Faltó", estado: "RESUELTO", respuesta: "Ya", resueltoEn: AHORA, clienteId: cliente.id, pedidoId: pedido.id } });
      await prisma.reembolso.create({
        data: { reporteId: reporte.id, pedidoId: pedido.id, clienteId: cliente.id, responsable: "PEDIMO", monto: "50.00", montoSaldo: "50.00", dia: new Date("2026-12-10"), creadoEn: AHORA, hechoEn: AHORA },
      });
      assert.equal((await llamar("GET", "/cliente/cuenta/eliminacion", encabezados)).datos.saldoCentavos, 5000);
      const r = await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE });
      assert.deepEqual([r.status, r.datos.saldoCentavos], [409, 5000]);
      assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE, aceptaPerderSaldo: true })).status, 200);
    });

    test("bloqueado: al verificar el mismo teléfono en otra cuenta, sigue bloqueado, sin guardar el teléfono", async () => {
      const { encabezados } = await crearCliente({ bloqueadoPorImpago: true, motivoBloqueo: "Pedidos falsos" });
      assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE })).status, 200);
      assert.deepEqual(await buscarEnTodo([TELEFONO, "Pedidos falsos"]), []);

      const registro = await correoVerificado(prisma, "otro@correo.com");
      const nueva = await llamar("POST", "/registro/cliente", {}, { registro, contrasena: CLAVE, nombre: "Otro nombre" });
      assert.equal(nueva.status, 201);
      const suya = { Authorization: `Bearer ${nueva.datos.token}` };
      assert.equal((await llamar("POST", "/telefono/codigo", suya, { telefono: TELEFONO })).status, 202);
      assert.equal((await llamar("POST", "/telefono/verificar", suya, { telefono: TELEFONO, codigo: ultimoCodigo })).status, 200);
      const creado = await prisma.cliente.findUnique({ where: { id: nueva.datos.id } });
      assert.equal(creado.bloqueadoPorImpago, true);
      assert.match(creado.motivoBloqueo, /cuenta anterior/);
      assert.equal(await prisma.telefonoBloqueado.count(), 0);
    });
  });

  test("un cupón usado no se vuelve a usar con una cuenta nueva del mismo teléfono; la huella dura lo que el cupón", async () => {
    const crearCupon = (codigo, datos) => prisma.cupon.create({ data: { codigo, tipo: "MONTO", monto: "50.00", inicio: new Date("2026-12-01"), fin: new Date("2026-12-31"), usosTotales: 10, ...datos } });
    const uno = await crearCupon("UNAVEZ", {});
    const dos = await crearCupon("DOSVECES", { usosPorCliente: 2 });
    const terminado = await crearCupon("VIEJO", { fin: new Date("2026-12-13") });
    const probar = async (codigo, clienteId) =>
      (await aplicarCupon(prisma, { codigo, clienteId, montoComidaCentavos: 30000, promocionCentavos: 0, tarifaClienteCentavos: 3000, instante: AHORA })).error ?? "vale";
    const eliminar = async (encabezados) => assert.equal((await llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena: CLAVE })).status, 200);

    const { restaurante } = await crearPedidoEjemplo(prisma);
    const usar = async (cliente, cupon) => {
      const { id } = await crearPedido(prisma, { restauranteId: restaurante.id, estado: "ENTREGADO" });
      await prisma.pedido.update({ where: { id }, data: { origen: "APP", clienteId: cliente.id, clienteTelefono: TELEFONO, destinoLatitud: 17.5543, destinoLongitud: -99.3521, cuponId: cupon.id, descuentoCupon: "50.00" } });
    };
    const primera = await crearCliente();
    for (const cupon of [uno, dos, terminado]) await usar(primera.cliente, cupon);
    await eliminar(primera.encabezados);
    assert.deepEqual(await buscarEnTodo([TELEFONO]), []);
    assert.equal(await prisma.usoCuponEliminado.count(), 2); // el que ya terminó no hace falta

    const segunda = await crearCliente();
    assert.deepEqual([await probar("UNAVEZ", segunda.cliente.id), await probar("DOSVECES", segunda.cliente.id)], ["Ya usaste ese cupón", "vale"]);
    const otra = await prisma.cliente.create({ data: { nombre: "Beto", telefono: "7470001122" } });
    assert.equal(await probar("UNAVEZ", otra.id), "vale");

    await usar(segunda.cliente, dos);
    await eliminar(segunda.encabezados);
    const tercera = await crearCliente(); // se suman los de las dos cuentas
    assert.match(await probar("DOSVECES", tercera.cliente.id), /^Ya usaste ese cupón 2/);

    await limpiar(prisma, AHORA);
    assert.equal(await prisma.usoCuponEliminado.count(), 2);
    await limpiar(prisma, new Date("2027-01-01T18:00:00Z"));
    assert.equal(await prisma.usoCuponEliminado.count(), 0);
  });

  test("equivocarse al confirmar la contraseña tiene un máximo, y no impide entrar a la cuenta", async () => {
    const { encabezados } = await crearCliente();
    const eliminar = (contrasena) => llamar("DELETE", "/cliente/cuenta", encabezados, { contrasena });
    for (let i = 0; i < 5; i += 1) assert.equal((await eliminar("otra")).status, 400);
    assert.equal((await eliminar(CLAVE)).status, 429);
    assert.equal((await llamar("POST", "/sesion", {}, { correo: CORREO, como: "cliente", secreto: CLAVE })).status, 200);
  });

  test("quien solo usa Google confirma eligiendo otra vez su cuenta, la misma y hace poco", async () => {
    const { cliente, encabezados } = await crearCliente({ telefono: null });
    await prisma.credencial.update({ where: { clienteId: cliente.id }, data: { secretoHash: null, googleSub: "suya", correo: null } });
    const { conContrasena, conGoogle } = (await llamar("GET", "/cliente/cuenta/eliminacion", encabezados)).datos;
    assert.deepEqual([conContrasena, conGoogle], [false, true]);
    const eliminar = (cuerpo) => llamar("DELETE", "/cliente/cuenta", encabezados, cuerpo);
    for (const contrasena of [CLAVE, "", "null"]) assert.equal((await eliminar({ contrasena })).status, 400);
    assert.equal((await eliminar({ credencialGoogle: credencialGoogle({ sub: "ajena", emitidaEn: AHORA }) })).status, 400);
    assert.equal((await eliminar({ credencialGoogle: credencialGoogle({ sub: "suya", emitidaEn: new Date(AHORA - 6 * 60_000) }) })).status, 400);
    assert.equal((await eliminar({ credencialGoogle: credencialGoogle({ sub: "suya", emitidaEn: AHORA }) })).status, 200);
    assert.ok((await prisma.cliente.findUnique({ where: { id: cliente.id } })).eliminadaEn);
  });

  test("solicitante: se borra al momento, con sus solicitudes y fotos", async () => {
    const { id, encabezados } = await darAcceso({ rol: "SOLICITANTE", telefonoAcceso: TELEFONO, correo: CORREO });
    const s = await prisma.solicitud.create({
      data: { tipo: "RESTAURANTE", nombre: "Fonda X", contacto: NOMBRE, telefono: TELEFONO, credencialId: id, fotos: { create: foto("INE_FRENTE", {}) } },
    });
    await prisma.auditoria.create({ data: { entidad: "Solicitud", entidadId: String(s.id), accion: "RECHAZADA", valorNuevo: { motivo: `${NOMBRE}: foto borrosa` }, usuario: "administrador" } });
    await prisma.mensajeContacto.create({ data: { nombre: NOMBRE, correo: CORREO, motivo: "NEGOCIO", mensaje: "Hola" } });
    assert.equal((await llamar("DELETE", "/solicitudes/cuenta", encabezados, { contrasena: "otra" })).status, 400);
    assert.equal((await llamar("DELETE", "/solicitudes/cuenta", encabezados, { contrasena: CLAVE })).status, 200);
    assert.deepEqual(await buscarEnTodo([TELEFONO, NOMBRE, CORREO]), []);
    assert.equal((await prisma.foto.count()) + (await prisma.credencial.count({ where: { rol: "SOLICITANTE" } })), 0);
  });

  describe("repartidor y negocio", () => {
    test("repartidor: la pide, se arrepiente, y el administrador la cierra al saldar cuentas", async () => {
      const { repartidor } = await crearPedidoEjemplo(prisma, { estado: "ENTREGADO", asignado: true });
      const { encabezados, id: credencialId } = await darAcceso({ rol: "REPARTIDOR", repartidorId: repartidor.id, telefonoAcceso: TELEFONO });
      await prisma.repartidor.update({
        where: { id: repartidor.id },
        data: { nombre: NOMBRE, telefono: TELEFONO, placas: "ZAF1R0", clabe: "032180000118359719", banco: "Banco", titularCuenta: NOMBRE, codigoInvitacion: "INVITA1" },
      });
      await prisma.foto.create({ data: foto("ROSTRO", { repartidorId: repartidor.id }) });
      await prisma.solicitud.create({ data: { tipo: "REPARTIDOR", nombre: NOMBRE, telefono: TELEFONO, estado: "APROBADA", credencialId, repartidorId: repartidor.id } });
      await prisma.auditoria.create({ data: { entidad: "Repartidor", entidadId: String(repartidor.id), accion: "ALTA", valorNuevo: { nombre: NOMBRE, telefono: TELEFONO, placas: "ZAF1R0" }, usuario: "administrador" } });
      await prisma.mensajeContacto.create({ data: { nombre: NOMBRE, telefono: TELEFONO, motivo: "DUDA", mensaje: "Hola" } });
      const propia = (metodo, cuerpo) => llamar(metodo, "/repartidor/eliminacion", encabezados, cuerpo);
      const cerrar = () => admin("POST", `/eliminaciones/repartidores/${repartidor.id}/cerrar`);

      assert.equal((await cerrar()).status, 409); // no la ha pedido
      assert.equal((await propia("POST", { contrasena: "otra" })).status, 400);
      assert.ok((await propia("POST", { contrasena: CLAVE })).datos.solicitadaEn);
      assert.equal((await propia("DELETE")).datos.solicitadaEn, null);
      assert.equal((await cerrar()).status, 409);
      assert.equal((await propia("POST", { contrasena: CLAVE })).status, 200);

      const { cuentas } = (await admin("GET", "/eliminaciones")).datos;
      assert.deepEqual(cuentas.map((c) => [c.recurso, c.id, c.pendientes]), [["repartidores", repartidor.id, ["Debe $3.00"]]]);
      assert.match((await cerrar()).datos.error, /Debe \$3\.00/);
      await prisma.entregaEfectivo.create({ data: { repartidorId: repartidor.id, montoEntregado: "3.00", montoPendiente: "0.00" } });

      assert.equal((await cerrar()).status, 200);
      assert.equal((await cerrar()).status, 200); // repetirlo no es un error
      assert.deepEqual(await buscarEnTodo([NOMBRE, TELEFONO, "ZAF1R0", "032180000118359719"]), []);
      assert.equal(await prisma.foto.count(), 0);
      assert.equal((await propia("GET")).status, 401);
      assert.deepEqual((await admin("GET", "/eliminaciones")).datos.cuentas, []);
      assert.equal((await admin("POST", `/repartidores/${repartidor.id}/estado`, { estado: "ACTIVO" })).status, 409);
      assert.equal((await admin("PATCH", `/repartidores/${repartidor.id}`, { nombre: "Volvió" })).status, 409);
      assert.equal((await admin("POST", `/repartidores/${repartidor.id}/activacion`, { telefono: TELEFONO })).status, 409);
      assert.equal((await admin("GET", `/repartidores`)).status, 200);
    });

    test("negocio: espera su corte pagado; después se borran sus datos y su equipo, y el corte queda igual", async () => {
      const { restaurante, pedido } = await crearPedidoEjemplo(prisma, { estado: "ENTREGADO", asignado: true });
      await prisma.restaurante.update({ where: { id: restaurante.id }, data: { contacto: NOMBRE, direccion: "Callejón Zafiro 9" } });
      const { encabezados } = await darAcceso({ rol: "RESTAURANTE", restauranteId: restaurante.id, telefonoAcceso: TELEFONO });
      await prisma.mensajeContacto.create({ data: { nombre: NOMBRE, telefono: TELEFONO, motivo: "DUDA", mensaje: "Hola" } });
      const empleado = await prisma.empleado.create({ data: { restauranteId: restaurante.id, nombre: RECEPTOR } });
      const deEmpleado = await darAcceso({ rol: "EMPLEADO", empleadoId: empleado.id, telefonoAcceso: "7479998877" });
      assert.equal((await llamar("POST", "/restaurante/eliminacion", deEmpleado.encabezados, { contrasena: CLAVE })).status, 403);
      assert.equal((await llamar("POST", "/restaurante/eliminacion", encabezados, { contrasena: CLAVE })).status, 200);
      const cerrar = () => admin("POST", `/eliminaciones/restaurantes/${restaurante.id}/cerrar`);

      assert.match((await cerrar()).datos.error, /no entran a un corte/);
      const corte = await prisma.corte.create({
        data: { restauranteId: restaurante.id, periodoInicio: new Date("2026-11-23"), periodoFin: new Date("2026-11-29"), comisionTotal: "30.00" },
      });
      await prisma.pedido.update({ where: { id: pedido.id }, data: { corteId: corte.id } });
      assert.match((await cerrar()).datos.error, /corte sin pagar/);
      await prisma.corte.update({ where: { id: corte.id }, data: { estado: "PAGADO", fechaPago: AHORA } });

      assert.equal((await cerrar()).status, 200);
      assert.deepEqual(await buscarEnTodo([NOMBRE, TELEFONO, RECEPTOR, "7479998877", "Zafiro"]), []);
      const quedo = await prisma.restaurante.findUnique({ where: { id: restaurante.id } });
      assert.deepEqual([quedo.nombre, quedo.estado, quedo.recibePedidosApp], [restaurante.nombre, "BAJA", false]);
      assert.equal(String((await prisma.corte.findUnique({ where: { id: corte.id } })).comisionTotal), "30");
      assert.equal((await llamar("GET", "/restaurante/perfil", deEmpleado.encabezados)).status, 401);
      assert.equal((await admin("POST", `/restaurantes/${restaurante.id}/estado`, { estado: "ACTIVO" })).status, 409);
    });
  });
});
