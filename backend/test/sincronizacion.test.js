const { test, describe, before, after } = require("node:test");
const assert = require("node:assert/strict");
const { leerIne } = require("../src/ine");
const {
  transicionValida,
  razonRechazo,
  aplicarCambio,
  ErrorPedidoNoEncontrado,
  ErrorCambioInvalido,
} = require("../src/sincronizacion");
const {
  crearClientePrueba,
  verificarBase,
  verificarParalelismo,
  limpiarTablas,
  crearPedidoEjemplo,
  CLAVE_PRUEBA,
} = require("./ayudantes/baseDatos");
const { MAX_INTENTOS_CLAVE, RAZON_CLAVE_INCORRECTA, RAZON_CLAVE_BLOQUEADA, RAZON_FALTA_CLAVE } = require("../src/sincronizacion");

/** Datos de un pedido existente para crear otro igual (sin id ni fechas). */
function datosPedido(p) {
  const { id, creadoEn, actualizadoEn, repartidorId, restauranteId, corteId, quitados, ...resto } = p;
  return resto;
}

// --- Reglas de transición (función pura, sin base) ---

describe("transicionValida", () => {
  const MOTIVO = "Cliente no contestó";
  const casos = [
    // [actual, nuevo, motivo, esperado]
    ["PENDIENTE", "ASIGNADO", undefined, true],
    ["ASIGNADO", "RECOGIDO", undefined, true],
    ["RECOGIDO", "ENTREGADO", undefined, true],
    ["ASIGNADO", "CANCELADO", MOTIVO, true],
    ["RECOGIDO", "CANCELADO", MOTIVO, true],
    // Cancelado sin motivo
    ["ASIGNADO", "CANCELADO", undefined, false],
    ["RECOGIDO", "CANCELADO", "", false],
    ["RECOGIDO", "CANCELADO", "   ", false],
    ["RECOGIDO", "CANCELADO", null, false],
    // Saltos y retrocesos
    ["PENDIENTE", "RECOGIDO", undefined, false],
    ["PENDIENTE", "ENTREGADO", undefined, false],
    ["PENDIENTE", "CANCELADO", MOTIVO, false],
    ["ASIGNADO", "ENTREGADO", undefined, false],
    ["ASIGNADO", "PENDIENTE", undefined, false], // soltar sin motivo
    ["ASIGNADO", "PENDIENTE", MOTIVO, true],
    ["RECOGIDO", "PENDIENTE", MOTIVO, false],
    ["RECOGIDO", "ASIGNADO", undefined, false],
    ["ASIGNADO", "DEVUELTO", undefined, false],
    // Sin cambio
    ["ASIGNADO", "ASIGNADO", undefined, false],
    // Estados finales
    ["ENTREGADO", "CANCELADO", MOTIVO, false],
    ["ENTREGADO", "RECOGIDO", undefined, false],
    ["CANCELADO", "ENTREGADO", undefined, false],
    ["CANCELADO", "ASIGNADO", undefined, false],
    ["DEVUELTO", "ENTREGADO", undefined, false],
    // Estados desconocidos
    ["ASIGNADO", "PERDIDO", undefined, false],
    ["OTRO", "ASIGNADO", undefined, false],
  ];

  for (const [actual, nuevo, motivo, esperado] of casos) {
    test(`${actual} → ${nuevo}${motivo === undefined ? "" : ` (motivo: ${JSON.stringify(motivo)})`}: ${esperado ? "válida" : "inválida"}`, () => {
      assert.equal(transicionValida(actual, nuevo, motivo), esperado);
    });
  }

  test("la razón del rechazo distingue cancelación sin motivo", () => {
    assert.equal(razonRechazo("ASIGNADO", "CANCELADO"), "La cancelación requiere motivo");
    assert.match(razonRechazo("ENTREGADO", "CANCELADO", MOTIVO), /Transición no permitida/);
    assert.equal(razonRechazo("ASIGNADO", "RECOGIDO"), null);
  });
});

// --- aplicarCambio contra PostgreSQL de prueba (pedimo_test) ---

describe("aplicarCambio en pedimo_test", () => {
  let prisma;
  let contador = 0;

  const cambio = (datos) => ({
    idCambio: `prueba-${process.pid}-${++contador}`,
    creadoEnCliente: "2026-11-25T18:30:00.000Z",
    ...datos,
  });
  const aplicar = (c) => prisma.$transaction((tx) => aplicarCambio(tx, c));

  before(async () => {
    prisma = crearClientePrueba();
    await verificarBase(prisma);
  });

  after(async () => {
    if (prisma) await prisma.$disconnect();
  });

  test("cambio válido: el pedido cambia, la versión anterior queda en Auditoría y se registra APLICADO", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });

    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" });
    const r = await aplicar(c);

    assert.equal(r.resultado, "APLICADO");
    assert.equal(r.repetido, false);
    assert.equal(r.pedido.estado, "RECOGIDO");

    const enBase = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(enBase.estado, "RECOGIDO");
    // Los montos guardados no cambian (foto del momento).
    assert.equal(enBase.tarifaCliente.toFixed(2), "30.00");
    assert.equal(enBase.comisionEnvio.toFixed(2), "3.00");

    const auditoria = await prisma.auditoria.findMany({ where: { entidad: "Pedido", entidadId: String(pedido.id) } });
    assert.equal(auditoria.length, 1);
    assert.equal(auditoria[0].valorAnterior.estado, "ASIGNADO");
    assert.equal(auditoria[0].valorAnterior.tarifaCliente, "30");
    assert.equal(auditoria[0].valorNuevo.estado, "RECOGIDO");
    assert.equal(auditoria[0].usuario, `repartidor:${repartidor.id}`);

    const registro = await prisma.cambioSincronizado.findUnique({ where: { idCambio: c.idCambio } });
    assert.equal(registro.resultado, "APLICADO");
    assert.equal(registro.estadoAnterior, "ASIGNADO");
    assert.equal(registro.estadoNuevo, "RECOGIDO");
    assert.equal(registro.creadoEnCliente.toISOString(), c.creadoEnCliente);
  });

  test("cancelación válida guarda el motivo", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });

    const r = await aplicar(
      cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "CANCELADO", motivoCancelacion: "  Cliente no contestó " })
    );
    assert.equal(r.resultado, "APLICADO");
    assert.equal(r.pedido.motivoCancelacion, "Cliente no contestó");
  });

  test("cambio inválido: no modifica el pedido, devuelve el estado del servidor y se registra RECHAZADO", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "CANCELADO", asignado: true });

    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO" });
    const r = await aplicar(c);

    assert.equal(r.resultado, "RECHAZADO");
    assert.match(r.razon, /Transición no permitida: CANCELADO → ENTREGADO/);
    assert.equal(r.pedido.estado, "CANCELADO");

    const enBase = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(enBase.estado, "CANCELADO");
    assert.equal(enBase.actualizadoEn.getTime(), pedido.actualizadoEn.getTime());
    assert.equal(await prisma.auditoria.count(), 0);

    const registro = await prisma.cambioSincronizado.findUnique({ where: { idCambio: c.idCambio } });
    assert.equal(registro.resultado, "RECHAZADO");
    assert.equal(registro.estadoAnterior, "CANCELADO");
    assert.equal(registro.estadoNuevo, "ENTREGADO");
  });

  test("cancelación sin motivo: rechazada y el pedido no cambia", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "CANCELADO", motivoCancelacion: " " }));
    assert.equal(r.resultado, "RECHAZADO");
    assert.equal(r.razon, "La cancelación requiere motivo");
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).estado, "ASIGNADO");
  });

  test("pedido de otro repartidor: rechazado", async () => {
    await limpiarTablas(prisma);
    const { pedido } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });
    const otro = await prisma.repartidor.create({ data: { nombre: "Otro", telefono: "555-0009", ...leerIne("OTRO00000000000000") } });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: otro.id, estadoNuevo: "RECOGIDO" }));
    assert.equal(r.resultado, "RECHAZADO");
    assert.equal(r.razon, "El pedido no está asignado a este repartidor");
    assert.equal(r.pedido.estado, "ASIGNADO");
  });

  test("tomar un pedido pendiente lo asigna al repartidor", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "PENDIENTE" });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ASIGNADO" }));
    assert.equal(r.resultado, "APLICADO");
    assert.equal(r.pedido.repartidorId, repartidor.id);
  });

  test("mismo idCambio dos veces: la segunda no modifica nada y devuelve el mismo resultado", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });
    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" });

    const primero = await aplicar(c);
    const trasPrimero = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    const segundo = await aplicar(c);

    assert.equal(primero.resultado, "APLICADO");
    assert.equal(segundo.resultado, "APLICADO");
    assert.equal(segundo.repetido, true);
    assert.deepEqual(segundo.pedido, trasPrimero);
    const trasSegundo = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(trasSegundo.actualizadoEn.getTime(), trasPrimero.actualizadoEn.getTime());
    assert.equal(await prisma.auditoria.count(), 1);
    assert.equal(await prisma.cambioSincronizado.count(), 1);
  });

  test("mismo idCambio rechazado dos veces: devuelve RECHAZADO guardado", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });
    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO" });

    assert.equal((await aplicar(c)).resultado, "RECHAZADO");
    const segundo = await aplicar(c);
    assert.equal(segundo.resultado, "RECHAZADO");
    assert.equal(segundo.repetido, true);
    assert.equal(await prisma.cambioSincronizado.count(), 1);
  });

  test("mismo idCambio enviado en paralelo: se aplica una sola vez", async () => {
    await limpiarTablas(prisma);
    await verificarParalelismo(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });
    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" });

    const resultados = await Promise.all([aplicar(c), aplicar(c)]);
    assert.deepEqual(resultados.map((r) => r.resultado), ["APLICADO", "APLICADO"]);
    assert.deepEqual(resultados.map((r) => r.repetido).sort(), [false, true]);
    assert.equal(await prisma.auditoria.count(), 1);
    assert.equal(await prisma.cambioSincronizado.count(), 1);
  });

  test("dos cambios distintos al mismo pedido en paralelo: exactamente uno aplicado, el otro rechazado", async () => {
    await limpiarTablas(prisma);
    await verificarParalelismo(prisma); // falla si el pool no permite dos conexiones a la vez
    // Desde RECOGIDO, ENTREGADO y CANCELADO son válidos; tras cualquiera de los dos, el otro ya no lo es.
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });

    const entregar = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: CLAVE_PRUEBA });
    const cancelar = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "CANCELADO", motivoCancelacion: "Admin" });

    const resultados = await Promise.all([aplicar(entregar), aplicar(cancelar)]);
    const aplicados = resultados.filter((r) => r.resultado === "APLICADO");
    const rechazados = resultados.filter((r) => r.resultado === "RECHAZADO");
    assert.equal(aplicados.length, 1);
    assert.equal(rechazados.length, 1);
    assert.match(rechazados[0].razon, /Transición no permitida/);

    const final = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(final.estado, aplicados[0].pedido.estado);
    // El rechazado devuelve la versión del servidor ya modificada por el aplicado.
    assert.equal(rechazados[0].pedido.estado, final.estado);
    assert.equal(await prisma.auditoria.count(), 1);
    assert.equal(await prisma.cambioSincronizado.count(), 2);
  });

  // --- Clave de entrega ---

  test("ENTREGADO con clave correcta: APLICADO", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: ` ${CLAVE_PRUEBA} ` }));
    assert.equal(r.resultado, "APLICADO");
    assert.equal(r.pedido.estado, "ENTREGADO");
    assert.equal(r.pedido.intentosClave, 0);
  });

  test("ENTREGADO con clave incorrecta: RECHAZADO, intentosClave suma 1 y el estado no cambia", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });

    const c = cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: "0000" });
    const r = await aplicar(c);
    assert.equal(r.resultado, "RECHAZADO");
    assert.equal(r.razon, RAZON_CLAVE_INCORRECTA);

    const enBase = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(enBase.estado, "RECOGIDO");
    assert.equal(enBase.intentosClave, 1);
    assert.equal(enBase.claveBloqueada, false);
    assert.equal((await prisma.cambioSincronizado.findUnique({ where: { idCambio: c.idCambio } })).resultado, "RECHAZADO");

    // Reenviar el mismo idCambio no suma otro intento.
    assert.equal((await aplicar(c)).repetido, true);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).intentosClave, 1);
  });

  test("ENTREGADO sin clave: RECHAZADO sin contar intento", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO" }));
    assert.equal(r.resultado, "RECHAZADO");
    assert.equal(r.razon, RAZON_FALTA_CLAVE);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).intentosClave, 0);
  });

  test("tres intentos fallidos bloquean la clave; el cuarto con clave correcta también se rechaza", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "RECOGIDO", asignado: true });
    const entregar = (clave) => aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: clave }));

    for (let i = 1; i <= MAX_INTENTOS_CLAVE; i++) {
      const r = await entregar(`mala-${i}`);
      assert.equal(r.resultado, "RECHAZADO");
      assert.equal(r.razon, RAZON_CLAVE_INCORRECTA);
      assert.equal(r.pedido.intentosClave, i);
    }
    let enBase = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(enBase.claveBloqueada, true);
    assert.equal(enBase.intentosClave, 3);

    const cuarto = await entregar(CLAVE_PRUEBA);
    assert.equal(cuarto.resultado, "RECHAZADO");
    assert.equal(cuarto.razon, RAZON_CLAVE_BLOQUEADA);
    enBase = await prisma.pedido.findUnique({ where: { id: pedido.id } });
    assert.equal(enBase.estado, "RECOGIDO");
    assert.equal(enBase.intentosClave, 3); // bloqueada: ya no suma

    const auditoria = await prisma.auditoria.findMany({ where: { entidadId: String(pedido.id) }, orderBy: { id: "asc" } });
    assert.deepEqual(auditoria.map((a) => a.accion), ["CLAVE_INCORRECTA", "CLAVE_INCORRECTA", "CLAVE_INCORRECTA (bloqueada)"]);
  });

  test("clave incorrecta en una transición inválida no cuenta intento", async () => {
    await limpiarTablas(prisma);
    const { pedido, repartidor } = await crearPedidoEjemplo(prisma, { estado: "ASIGNADO", asignado: true });

    const r = await aplicar(cambio({ pedidoId: pedido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: "0000" }));
    assert.match(r.razon, /Transición no permitida/);
    assert.equal((await prisma.pedido.findUnique({ where: { id: pedido.id } })).intentosClave, 0);
  });

  // --- Razón guardada en CambioSincronizado ---

  test("razon se guarda en cada RECHAZADO y queda en null en los APLICADO", async () => {
    await limpiarTablas(prisma);
    const { restaurante, repartidor, pedido: pendiente } = await crearPedidoEjemplo(prisma, { estado: "PENDIENTE" });
    const nuevo = (estado) =>
      prisma.pedido.create({
        data: { ...datosPedido(pendiente), restauranteId: restaurante.id, repartidorId: repartidor.id, estado },
      });
    const otro = await prisma.repartidor.create({ data: { nombre: "Otro", telefono: "555-0009", ...leerIne("OTRO00000000000000") } });
    const [asignado, recogido, recogidoClave, cancelado] = await Promise.all([
      nuevo("ASIGNADO"),
      nuevo("RECOGIDO"),
      nuevo("RECOGIDO"),
      nuevo("CANCELADO"),
    ]);
    const bloqueado = await nuevo("RECOGIDO");
    await prisma.pedido.update({ where: { id: bloqueado.id }, data: { claveBloqueada: true, intentosClave: 3 } });

    const casos = [
      // [cambio, resultado esperado, razón esperada]
      [{ pedidoId: asignado.id, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" }, "APLICADO", null],
      [{ pedidoId: cancelado.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO" }, "RECHAZADO", "Transición no permitida: CANCELADO → ENTREGADO"],
      [{ pedidoId: recogido.id, repartidorId: repartidor.id, estadoNuevo: "CANCELADO" }, "RECHAZADO", "La cancelación requiere motivo"],
      [{ pedidoId: recogido.id, repartidorId: otro.id, estadoNuevo: "ENTREGADO", claveEntrega: CLAVE_PRUEBA }, "RECHAZADO", "El pedido no está asignado a este repartidor"],
      [{ pedidoId: recogido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO" }, "RECHAZADO", RAZON_FALTA_CLAVE],
      [{ pedidoId: recogido.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: "0000" }, "RECHAZADO", RAZON_CLAVE_INCORRECTA],
      [{ pedidoId: bloqueado.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: CLAVE_PRUEBA }, "RECHAZADO", RAZON_CLAVE_BLOQUEADA],
      [{ pedidoId: recogidoClave.id, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: CLAVE_PRUEBA }, "APLICADO", null],
    ];

    for (const [datos, resultado, razon] of casos) {
      const c = cambio(datos);
      const r = await aplicar(c);
      assert.equal(r.resultado, resultado, razon);
      const guardado = await prisma.cambioSincronizado.findUnique({ where: { idCambio: c.idCambio } });
      assert.equal(guardado.resultado, resultado);
      assert.equal(guardado.razon, razon);

      // Reenvío: devuelve la razón guardada.
      const repetido = await aplicar(c);
      assert.equal(repetido.repetido, true);
      assert.equal(repetido.razon, razon === null ? undefined : razon);
    }
    assert.equal(await prisma.cambioSincronizado.count(), casos.length);
  });

  test("errores de entrada: pedido inexistente y cambio mal formado", async () => {
    await limpiarTablas(prisma);
    const { repartidor } = await crearPedidoEjemplo(prisma);

    await assert.rejects(aplicar(cambio({ pedidoId: 999999, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" })), ErrorPedidoNoEncontrado);
    await assert.rejects(aplicar(cambio({ pedidoId: 1, repartidorId: repartidor.id, estadoNuevo: "PERDIDO" })), ErrorCambioInvalido);
    await assert.rejects(aplicar(cambio({ pedidoId: "1", repartidorId: repartidor.id, estadoNuevo: "RECOGIDO" })), ErrorCambioInvalido);
    await assert.rejects(aplicar(cambio({ pedidoId: 1, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO", creadoEnCliente: "ayer" })), ErrorCambioInvalido);
    await assert.rejects(aplicar({ pedidoId: 1, repartidorId: repartidor.id, estadoNuevo: "RECOGIDO", creadoEnCliente: new Date() }), ErrorCambioInvalido);
    await assert.rejects(aplicar(cambio({ pedidoId: 1, repartidorId: repartidor.id, estadoNuevo: "ENTREGADO", claveEntrega: 1234 })), ErrorCambioInvalido);
    assert.equal(await prisma.cambioSincronizado.count(), 0);
  });
});
