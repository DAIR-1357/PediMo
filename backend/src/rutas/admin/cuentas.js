// Cuenta de cada repartidor: el efectivo que entrega (comisión de envío) y lo que Pedimo le paga (envíos con tarjeta).

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { corteVigente, leerCuenta, presentarCorte, presentarPago } = require("../../cuentaRepartidor");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerCentavos, auditar, bloquearRepartidor } = require("./comun");

const DIAS_CLABE_NUEVA = 7;

/** A dónde transferirle. null si no la ha guardado. reciente: conviene confirmarla con él antes de pagar. */
const presentarCuentaBancaria = (r, momento) =>
  r.clabe === null
    ? null
    : { clabe: r.clabe, banco: r.banco, titular: r.titularCuenta, reciente: momento - r.clabeCambiadaEn < DIAS_CLABE_NUEVA * 24 * 60 * 60_000 };
const CAMPOS_BANCARIOS = { clabe: true, banco: true, titularCuenta: true, clabeCambiadaEn: true };

const MAX_ENTREGAS = 50; // las más recientes; los totales cuentan todas

function presentarEntrega(e) {
  return {
    id: e.id,
    idRegistro: e.idRegistro,
    metodo: e.metodo,
    fecha: e.fecha.toISOString(),
    montoEntregadoCentavos: aCentavos(e.montoEntregado),
    montoPendienteCentavos: aCentavos(e.montoPendiente), // al momento de esta entrega
  };
}

function registrarCuentas(router, prisma, { ahora }) {
  router.get("/repartidores/:id/cuenta", async (req, res) => {
    const id = leerId(req.params.id, "del repartidor");
    const repartidor = await prisma.repartidor.findUnique({
      where: { id },
      select: { id: true, nombre: true, estado: true, capitalMaximo: true, ...CAMPOS_BANCARIOS },
    });
    if (!repartidor) throw new ErrorEntrada("Repartidor no encontrado", 404);
    const { cuenta, entregas, pagos, bonos, cancelaciones, reembolsos, corte } = await leerCuenta(prisma, id, ahora());
    const { capitalMaximo, nombre, estado } = repartidor;
    res.json({
      ok: true,
      repartidor: { id, nombre, estado, cuentaBancaria: presentarCuentaBancaria(repartidor, ahora()), capitalMaximoCentavos: aCentavos(capitalMaximo) },
      ...cuenta,
      entregas: entregas.slice(0, MAX_ENTREGAS).map(presentarEntrega),
      pagos,
      bonos,
      cancelaciones,
      reembolsos,
      corte,
    });
  });

  // Un idRegistro repetido con los mismos datos devuelve la entrega guardada (200) sin contarla otra vez (201).
  // Con otro monto u otro repartidor da 409: no es un reintento.
  router.post("/repartidores/:id/entregas", async (req, res) => {
    const repartidorId = leerId(req.params.id, "del repartidor");
    const idRegistro = leerTexto(req.body?.idRegistro, "idRegistro", 100);
    const monto = leerCentavos(req.body.montoCentavos, "montoCentavos");

    const registrar = () =>
      prisma.$transaction(async (tx) => {
        // Las entregas del mismo repartidor van una por una: la segunda ya ve el saldo que dejó la primera.
        await bloquearRepartidor(tx, repartidorId);
        const previa = await tx.entregaEfectivo.findUnique({ where: { idRegistro } });
        if (previa) {
          if (previa.repartidorId !== repartidorId) throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
          if (aCentavos(previa.montoEntregado) !== monto) {
            throw new ErrorEntrada(
              `Ese registro ya se guardó con otro monto ($${aPesos(aCentavos(previa.montoEntregado))}); genera uno nuevo`,
              409
            );
          }
          return { repetido: true, entrega: presentarEntrega(previa) };
        }

        const { pendienteCentavos } = (await leerCuenta(tx, repartidorId, ahora())).cuenta;
        if (monto > pendienteCentavos) {
          const pendiente = Math.max(pendienteCentavos, 0);
          throw new ErrorEntrada(`La entrega supera lo pendiente ($${aPesos(pendiente)})`, 409, { pendienteCentavos });
        }
        const entrega = presentarEntrega(
          await tx.entregaEfectivo.create({
            data: {
              repartidorId,
              idRegistro,
              fecha: ahora(),
              montoEntregado: aPesos(monto),
              montoPendiente: aPesos(pendienteCentavos - monto),
            },
          })
        );
        await auditar(tx, {
          entidad: "EntregaEfectivo",
          entidadId: entrega.id,
          accion: "REGISTRO",
          valorAnterior: { pendienteCentavos },
          valorNuevo: { ...entrega, repartidorId },
        });
        return { repetido: false, entrega };
      });

    let resultado;
    try {
      resultado = await registrar();
    } catch (error) {
      // Otro repartidor usó el mismo idRegistro a la vez.
      if (error.code === "P2002") throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
      throw error;
    }
    res.status(resultado.repetido ? 200 : 201).json({ ok: true, ...resultado });
  });

  // A quién le debe Pedimo: cuánto toca pagar del último corte y cuánto se le debe hasta hoy.
  router.get("/pagos-repartidores", async (req, res) => {
    const instante = ahora();
    const repartidores = await prisma.repartidor.findMany({ select: { id: true, nombre: true, estado: true, ...CAMPOS_BANCARIOS }, orderBy: [{ nombre: "asc" }, { id: "asc" }] });
    const porPagar = [];
    for (const repartidor of repartidores) {
      const { cuenta } = await leerCuenta(prisma, repartidor.id, instante);
      if (cuenta.pendienteCentavos >= 0) continue;
      const { id, nombre, estado } = repartidor;
      porPagar.push({ id, nombre, estado, cuentaBancaria: presentarCuentaBancaria(repartidor, instante), debeCentavos: -cuenta.pendienteCentavos, porPagarCentavos: cuenta.porPagarCentavos });
    }
    res.json({ ok: true, corte: presentarCorte(corteVigente(instante)), repartidores: porPagar });
  });

  // Transferencia de Pedimo al repartidor, cualquier día y sin pasar de lo que se le debe. Mismas reglas de idRegistro que las entregas.
  router.post("/repartidores/:id/pagos", async (req, res) => {
    const repartidorId = leerId(req.params.id, "del repartidor");
    const idRegistro = leerTexto(req.body?.idRegistro, "idRegistro", 100);
    const monto = leerCentavos(req.body.montoCentavos, "montoCentavos");
    const comprobante = leerTexto(req.body.comprobante, "el comprobante", 200);

    let resultado;
    try {
      resultado = await prisma.$transaction(async (tx) => {
        await bloquearRepartidor(tx, repartidorId);
        const previo = await tx.pagoRepartidor.findUnique({ where: { idRegistro } });
        if (previo) {
          if (previo.repartidorId !== repartidorId || aCentavos(previo.monto) !== monto || previo.comprobante !== comprobante) {
            throw new ErrorEntrada("Ese registro ya se guardó con otros datos; genera uno nuevo", 409);
          }
          return { repetido: true, pago: presentarPago(previo) };
        }
        const { pendienteCentavos } = (await leerCuenta(tx, repartidorId, ahora())).cuenta;
        const debe = Math.max(-pendienteCentavos, 0);
        if (monto > debe) throw new ErrorEntrada(`El pago supera lo que se le debe ($${aPesos(debe)})`, 409, { pendienteCentavos });
        const pago = presentarPago(
          await tx.pagoRepartidor.create({ data: { repartidorId, idRegistro, fecha: ahora(), monto: aPesos(monto), comprobante } })
        );
        await auditar(tx, {
          entidad: "PagoRepartidor",
          entidadId: pago.id,
          accion: "REGISTRO",
          valorAnterior: { pendienteCentavos },
          valorNuevo: { ...pago, repartidorId },
        });
        return { repetido: false, pago };
      });
    } catch (error) {
      if (error.code === "P2002") throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
      throw error;
    }
    res.status(resultado.repetido ? 200 : 201).json({ ok: true, ...resultado });
  });
}

module.exports = { registrarCuentas };
