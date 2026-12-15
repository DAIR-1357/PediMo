// Selfie del repartidor y cambio de su foto, alcohol en la app, y productos que quita el administrador.

const { describe, test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { crearApp } = require("../../src/app");
const { sembrar } = require("../ayudantes/reglas");
const { tocaSelfie } = require("../../src/documentos");
const { limpiar } = require("../../src/limpieza");
const { crearRutas } = require("../../src/rutasMapa");
const { crearPagos } = require("../../src/pagos");
const { crearSimulado } = require("../../src/pagos/simulado");
const { crearClientePrueba, verificarBase, limpiarTablas, autorizar, crearPedidoEjemplo } = require("../ayudantes/baseDatos");
const { fotos } = require("../ayudantes/solicitudes");

const DIA = 24 * 60 * 60_000;

test("la selfie se pide al cumplirse el plazo, y nunca con 0", () => {
  const hoy = new Date("2026-12-14T18:00:00Z");
  const hace = (dias) => ({ selfieEn: new Date(hoy.getTime() - dias * DIA) });
  assert.equal(tocaSelfie({ selfieEn: null }, 0, hoy), false);
  assert.equal(tocaSelfie({ selfieEn: null }, 7, hoy), true);
  assert.equal(tocaSelfie(hace(6.9), 7, hoy), false);
  assert.equal(tocaSelfie(hace(7), 7, hoy), true);
});

describe("selfie, alcohol y productos quitados, en pedimo_test", () => {
  let prisma;
  let servidor;
  let base;
  let ahora;
  let pagos;
  let simulado;
  let repartidor;
  let restaurante;
  let pedido;
  let ana;
  let casa;
  let cerveza;
  let tacos;
  let numero = 0;
  const push = [];

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
    simulado = crearSimulado({ urlApp: "http://app" });
    pagos = crearPagos({ modo: "simulado" }, prisma, { procesador: simulado, registrarError: () => {} });
    servidor = crearApp(prisma, { ahora: () => ahora, enviarAviso: async (a) => void push.push(a), rutas: crearRutas({ modo: "linea" }), pagos }).listen(0);
    await new Promise((r) => servidor.once("listening", r));
    base = `http://127.0.0.1:${servidor.address().port}/api`;
  });
  async function restaurarParametros() {
    await prisma.parametros.deleteMany();
    await sembrar(prisma);
  }
  after(async () => {
    if (servidor) await new Promise((r) => servidor.close(r));
    if (prisma) {
      await restaurarParametros();
      await prisma.$disconnect();
    }
  });
  beforeEach(async () => {
    await limpiarTablas(prisma);
    await restaurarParametros();
    ahora = new Date("2026-12-14T18:00:00Z"); // lunes a mediodía en México
    push.length = 0;
    ({ repartidor, restaurante, pedido } = await crearPedidoEjemplo(prisma));
    await prisma.restaurante.update({
      where: { id: restaurante.id },
      data: { recibePedidosApp: true, abierto: true, aceptaRecoger: true, horario: { 1: [["09:00", "20:00"]] }, latitud: "17.666000", longitud: "-99.380000" },
    });
    ana = await prisma.cliente.create({ data: { nombre: "Ana López", telefono: "7471112233" } });
    casa = await prisma.direccionCliente.create({ data: { clienteId: ana.id, etiqueta: "Casa", direccion: "Calle 5", latitud: 17.6795, longitud: -99.38 } });
    tacos = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Tacos", precio: "100.00" } });
    cerveza = await prisma.productoMenu.create({ data: { restauranteId: restaurante.id, nombre: "Cerveza", precio: "40.00", esAlcohol: true } });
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
  const negocio = (metodo, ruta, cuerpo) => llamar("RESTAURANTE", restaurante.id, metodo, `/restaurante${ruta}`, cuerpo);
  const admin = (metodo, ruta, cuerpo) => llamar("ADMINISTRADOR", undefined, metodo, `/admin${ruta}`, cuerpo);
  const comoAna = (metodo, ruta, cuerpo) => llamar("CLIENTE", ana.id, metodo, `/cliente/cuenta${ruta}`, cuerpo);
  const conReglas = (datos) => prisma.parametros.updateMany({ data: datos });
  const avanzar = (ms) => { ahora = new Date(ahora.getTime() + ms); };

  describe("selfie", () => {
    const activarse = () => reparto("POST", "/disponibilidad", { disponible: true });
    const mandar = (idRegistro = `selfie-${++numero}`) => reparto("POST", "/revisiones", { idRegistro, tipo: "SELFIE", fotos: fotos("SELFIE") });
    const tomar = () => reparto("POST", `/pedidos/${pedido.id}/tomar`, {});

    test("apagada no se pide; encendida, hay que mandarla para activarse y se trabaja mientras se revisa", async () => {
      assert.equal((await activarse()).status, 200);
      await conReglas({ diasSelfie: 7 });
      assert.equal((await reparto("GET", "/disponibilidad")).datos.selfie, "PEDIR");
      assert.equal((await activarse()).status, 409);
      assert.equal((await reparto("POST", "/disponibilidad", { disponible: false })).status, 200);

      assert.equal((await mandar()).status, 201);
      const r = await activarse();
      assert.equal(r.status, 200);
      assert.equal(r.datos.selfie, null);
      assert.equal((await tomar()).status, 200);

      avanzar(7 * DIA);
      assert.equal((await activarse()).status, 409);
    });

    test("repetir el envío no la duplica, y otra sustituye a la que esperaba", async () => {
      await mandar("misma");
      const repetida = await mandar("misma");
      assert.equal(repetida.status, 200);
      assert.equal(repetida.datos.repetido, true);
      await mandar("otra");
      const lista = await prisma.revisionRepartidor.findMany({ where: { tipo: "SELFIE" }, include: { fotos: true } });
      assert.deepEqual(lista.map((r) => [r.idRegistro, r.fotos.length]), [["otra", 1]]);
      assert.equal(await prisma.foto.count({ where: { tipo: "SELFIE" } }), 1);
    });

    test("rechazada, no toma pedidos hasta que se apruebe otra", async () => {
      await prisma.foto.create({ data: { id: crypto.randomUUID(), tipo: "ROSTRO", contenido: Buffer.from("x"), repartidorId: repartidor.id } });
      await mandar();
      const [primera] = (await admin("GET", "/revisiones")).datos.pendientes;
      assert.equal(primera.tipo, "SELFIE");
      assert.equal(primera.rostro.tipo, "ROSTRO"); // para compararla
      assert.equal(primera.venceEn, null);
      assert.equal((await admin("POST", `/revisiones/${primera.id}/rechazar`, { motivo: "No se ve tu cara" })).status, 200);
      const tomado = await tomar();
      assert.equal(tomado.status, 409);
      assert.match(tomado.datos.error, /selfie/);
      assert.equal((await activarse()).status, 409);

      await mandar();
      assert.equal((await reparto("GET", "/disponibilidad")).datos.selfie, "EN_REVISION");
      assert.equal((await tomar()).status, 409);
      const [segunda] = (await admin("GET", "/revisiones")).datos.pendientes;
      assert.equal((await admin("POST", `/revisiones/${segunda.id}/aprobar`)).status, 200);
      assert.equal((await tomar()).status, 200);
      // Aprobarla no cambia su foto de perfil.
      assert.equal(await prisma.foto.count({ where: { repartidorId: repartidor.id, tipo: "SELFIE" } }), 0);
    });

    test("se borra 30 días después de revisarla", async () => {
      await mandar();
      const [{ id }] = (await admin("GET", "/revisiones")).datos.pendientes;
      await admin("POST", `/revisiones/${id}/aprobar`);
      avanzar(29 * DIA);
      await limpiar(prisma, ahora);
      assert.equal(await prisma.foto.count({ where: { revisionId: id } }), 1);
      avanzar(DIA);
      await limpiar(prisma, ahora);
      assert.equal(await prisma.foto.count({ where: { revisionId: id } }), 0);
    });

    test("cambiar la foto de perfil pide aprobación; la primera se guarda directo", async () => {
      const guardar = () => reparto("POST", "/perfil", { fotos: fotos("ROSTRO") });
      const actual = async () => (await prisma.foto.findFirst({ where: { repartidorId: repartidor.id, tipo: "ROSTRO" } }))?.id;
      assert.equal((await guardar()).datos.perfil.cambioRostro, null);
      const primera = await actual();
      assert.ok(primera);

      assert.equal((await guardar()).datos.perfil.cambioRostro.estado, "PENDIENTE");
      assert.equal(await actual(), primera);
      await guardar(); // sustituye a la que esperaba
      const { pendientes } = (await admin("GET", "/revisiones")).datos;
      assert.equal(pendientes.length, 1);
      assert.equal((await admin("POST", `/revisiones/${pendientes[0].id}/aprobar`)).status, 200);
      assert.equal(await actual(), pendientes[0].fotos[0].id);
      assert.equal(await prisma.foto.count({ where: { repartidorId: repartidor.id, tipo: "ROSTRO" } }), 1);
      assert.equal((await reparto("POST", "/revisiones", { idRegistro: "x", tipo: "ROSTRO", fotos: fotos("ROSTRO") })).status, 400);
    });
  });

  describe("alcohol", () => {
    const enCatalogo = async () => {
      const r = await fetch(`${base}/catalogo/negocios/${restaurante.id}`);
      return (await r.json()).negocio.secciones.flatMap((s) => s.productos.map((p) => p.nombre));
    };
    const encender = async () => {
      await conReglas({ ventaAlcohol: true });
      await prisma.restaurante.update({ where: { id: restaurante.id }, data: { alcoholAutorizado: true } });
    };
    const pedirCerveza = (extra = {}) =>
      comoAna("POST", "/pedidos", { restauranteId: restaurante.id, direccionId: casa.id, productos: [{ productoId: cerveza.id, cantidad: 2 }], idRegistro: `alc-${++numero}`, ...extra });
    async function pedirPagado(extra) {
      const { datos } = await pedirCerveza({ mayorDeEdad: true, metodoPago: "TARJETA", ...extra });
      const { idPreferencia } = await prisma.pago.findUnique({ where: { pedidoId: datos.pedido.id } });
      await pagos.confirmarPago(simulado.simular(idPreferencia, true));
      assert.equal((await negocio("POST", `/pedidos/${datos.pedido.id}/aceptar`, { minutos: 20 })).status, 200);
      return datos.pedido.id;
    }
    const cambio = async (pedidoId, datos) =>
      (await reparto("POST", "/sincronizar", { cambios: [{ idCambio: `c-${++numero}`, pedidoId, horaTelefono: ahora.toISOString(), ...datos }] })).datos.resultados[0];
    const leer = (id) => prisma.pedido.findUnique({ where: { id } });
    async function recogido(id) {
      assert.equal((await reparto("POST", `/pedidos/${id}/tomar`, {})).status, 200);
      assert.equal((await cambio(id, { a: "RECOGIDO" })).resultado, "APLICADO");
    }

    test("solo se ve y se pide encendido en Reglas y en un negocio autorizado", async () => {
      assert.deepEqual(await enCatalogo(), ["Tacos"]);
      assert.equal((await pedirCerveza({ mayorDeEdad: true })).status, 409);
      await conReglas({ ventaAlcohol: true });
      assert.deepEqual(await enCatalogo(), ["Tacos"]);
      const { productos } = (await negocio("GET", "/productos")).datos;
      assert.match(productos.find((p) => p.nombre === "Cerveza").noVisible, /autorizado/);
      assert.equal(productos.find((p) => p.nombre === "Tacos").noVisible, null);
      assert.equal((await admin("PATCH", `/restaurantes/${restaurante.id}`, { alcoholAutorizado: true })).status, 200);
      assert.deepEqual(await enCatalogo(), ["Cerveza", "Tacos"]);
      const busqueda = await (await fetch(`${base}/catalogo/buscar?q=cerveza`)).json();
      assert.equal(busqueda.productos[0].esAlcohol, true);
    });

    test("el cliente declara su edad, y sin confirmarla no se entrega ni se gasta un intento de la clave", async () => {
      await encender();
      const sin = await pedirCerveza();
      assert.equal(sin.status, 409);
      assert.match(sin.datos.error, /mayor de 18/);
      const { datos } = await pedirCerveza({ mayorDeEdad: true });
      const { id } = datos.pedido;
      assert.equal(datos.pedido.requiereEdad, true);
      await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 });
      await recogido(id);
      const { claveEntrega } = await leer(id);

      const rechazado = await cambio(id, { a: "ENTREGADO", claveEntrega: "9999" });
      assert.equal(rechazado.resultado, "RECHAZADO");
      assert.match(rechazado.razon, /identificación/);
      assert.equal((await leer(id)).intentosClave, 0);
      assert.equal((await cambio(id, { a: "ENTREGADO", claveEntrega, edadConfirmada: true })).resultado, "APLICADO");
      assert.ok((await leer(id)).edadRevisadaEn);
    });

    test("sin alcohol no se pide nada, y no se puede cancelar por la edad", async () => {
      await encender();
      const { datos } = await comoAna("POST", "/pedidos", { restauranteId: restaurante.id, direccionId: casa.id, productos: [{ productoId: tacos.id, cantidad: 1 }], idRegistro: "tacos" });
      const { id } = datos.pedido;
      assert.equal(datos.pedido.requiereEdad, false);
      await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 });
      await recogido(id);
      assert.equal((await cambio(id, { a: "CANCELADO", motivo: "Es menor", causa: "MENOR" })).resultado, "RECHAZADO");
      const { claveEntrega } = await leer(id);
      assert.equal((await cambio(id, { a: "ENTREGADO", claveEntrega })).resultado, "APLICADO");
      assert.equal((await leer(id)).edadRevisadaEn, null);
    });

    test("menor de edad en efectivo: se cancela sin esperar y sin bloquear al cliente", async () => {
      await encender();
      const { id } = (await pedirCerveza({ mayorDeEdad: true })).datos.pedido;
      await negocio("POST", `/pedidos/${id}/aceptar`, { minutos: 20 });
      await recogido(id);
      assert.equal((await cambio(id, { a: "CANCELADO", motivo: "No trae INE", causa: "MENOR" })).resultado, "APLICADO");
      const p = await leer(id);
      assert.deepEqual([p.estado, p.menor, p.porResolver, p.ausente, p.impago], ["CANCELADO", true, false, false, false]);
      assert.equal((await prisma.cliente.findUnique({ where: { id: ana.id } })).bloqueadoPorImpago, false);
    });

    test("con tarjeta lo decide el administrador, a domicilio y al recoger en el local", async () => {
      await encender();
      const aDomicilio = await pedirPagado();
      await recogido(aDomicilio);
      await cambio(aDomicilio, { a: "CANCELADO", motivo: "No trae INE", causa: "MENOR" });
      assert.equal((await leer(aDomicilio)).porResolver, true);

      const enLocal = await pedirPagado({ tipoEntrega: "RECOGER", direccionId: undefined });
      const { claveEntrega } = await leer(enLocal);
      const sinEdad = await negocio("POST", `/pedidos/${enLocal}/entregar`, { claveEntrega });
      assert.equal(sinEdad.status, 409);
      assert.match(sinEdad.datos.error, /mayor de edad/);
      assert.equal((await negocio("POST", `/pedidos/${enLocal}/no-recogido`, {})).status, 409); // sin la causa, hay que esperar
      assert.equal((await negocio("POST", `/pedidos/${enLocal}/no-recogido`, { menor: true })).status, 200);
      const p = await leer(enLocal);
      assert.deepEqual([p.estado, p.menor, p.porResolver], ["CANCELADO", true, true]);

      const otro = await pedirPagado({ tipoEntrega: "RECOGER", direccionId: undefined });
      const { claveEntrega: clave } = await leer(otro);
      assert.equal((await negocio("POST", `/pedidos/${otro}/entregar`, { claveEntrega: clave, edadConfirmada: true })).status, 200);
    });
  });

  describe("productos que no se pueden vender", () => {
    const quitar = (motivo) => admin("PUT", `/restaurantes/${restaurante.id}/productos/${tacos.id}/oculto`, { motivo });
    const pedirTacos = () => comoAna("POST", "/cotizar", { restauranteId: restaurante.id, direccionId: casa.id, productos: [{ productoId: tacos.id, cantidad: 1 }] });

    test("el administrador lo quita de la app con motivo y lo regresa; el negocio no puede", async () => {
      assert.equal((await pedirTacos()).status, 200);
      assert.equal((await quitar("")).status, 400);
      assert.equal((await quitar("Necesita receta")).status, 200);
      assert.equal((await pedirTacos()).status, 409);
      assert.match((await negocio("GET", "/productos")).datos.productos.find((p) => p.id === tacos.id).noVisible, /Necesita receta/);
      assert.equal((await negocio("PATCH", `/productos/${tacos.id}`, { ocultoMotivo: null })).status, 400);
      // Fuera de la app lo sigue vendiendo.
      const deCasa = await negocio("POST", "/pedidos/cotizar", { dia: "2026-12-14", distanciaKm: "2", productos: [{ productoId: tacos.id, cantidad: 1 }] });
      assert.equal(deCasa.status, 200, JSON.stringify(deCasa.datos));
      assert.equal((await quitar(null)).status, 200);
      assert.equal((await pedirTacos()).status, 200);
      const acciones = (await prisma.auditoria.findMany({ where: { entidad: "ProductoMenu" }, orderBy: { id: "asc" } })).map((a) => a.accion);
      assert.deepEqual(acciones, ["QUITADO DE LA APP", "MOSTRADO EN LA APP"]);
    });

    test("antes de aparecer en la app, el negocio acepta qué no puede vender", async () => {
      await prisma.restaurante.update({ where: { id: restaurante.id }, data: { recibePedidosApp: false } });
      assert.equal((await negocio("PATCH", "/tienda", { recibePedidosApp: true })).status, 409);
      const r = await negocio("PATCH", "/tienda", { recibePedidosApp: true, aceptaReglasMenu: true });
      assert.equal(r.status, 200);
      assert.equal(r.datos.tienda.reglasMenuAceptadas, true);
      // Ya no se vuelve a pedir.
      await negocio("PATCH", "/tienda", { recibePedidosApp: false });
      assert.equal((await negocio("PATCH", "/tienda", { recibePedidosApp: true })).status, 200);
    });
  });
});
