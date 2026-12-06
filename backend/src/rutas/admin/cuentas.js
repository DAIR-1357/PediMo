// Cuenta de cada repartidor y entregas de efectivo (comisión de envío) a la plataforma.

const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { calcularCuentaRepartidor } = require("../../calculos/reporte");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerCentavos, auditar, bloquearRepartidor } = require("./comun");

const MAX_ENTREGAS = 50; // las más recientes; los totales cuentan todas

async function leerCuenta(cliente, repartidorId) {
  const pedidos = await cliente.pedido.findMany({
    where: { repartidorId, estado: { in: ["ASIGNADO", "RECOGIDO", "ENTREGADO"] } },
    select: {
      id: true,
      estado: true,
      montoComida: true,
      pagadoAnticipado: true,
      tarifaCliente: true,
      pagoRepartidor: true,
      comisionEnvio: true,
    },
  });
  const entregas = await cliente.entregaEfectivo.findMany({ where: { repartidorId }, orderBy: { id: "desc" } });
  const cuenta = calcularCuentaRepartidor({
    pedidos: pedidos.map((p) => ({
      id: p.id,
      estado: p.estado,
      // Con pago anticipado el repartidor no paga ni cobra la comida: no usa su capital.
      montoComidaCentavos: p.pagadoAnticipado ? 0 : aCentavos(p.montoComida),
      tarifaClienteCentavos: aCentavos(p.tarifaCliente),
      pagoRepartidorCentavos: aCentavos(p.pagoRepartidor),
      comisionEnvioCentavos: aCentavos(p.comisionEnvio),
    })),
    entregasCentavos: entregas.map((e) => aCentavos(e.montoEntregado)),
  });
  return { cuenta, entregas };
}

function presentarEntrega(e) {
  return {
    id: e.id,
    idRegistro: e.idRegistro,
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
      select: { id: true, nombre: true, estado: true, capitalMaximo: true },
    });
    if (!repartidor) throw new ErrorEntrada("Repartidor no encontrado", 404);
    const { cuenta, entregas } = await leerCuenta(prisma, id);
    const { capitalMaximo, ...datos } = repartidor;
    res.json({
      ok: true,
      repartidor: { ...datos, capitalMaximoCentavos: aCentavos(capitalMaximo) },
      ...cuenta,
      entregas: entregas.slice(0, MAX_ENTREGAS).map(presentarEntrega),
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

        const { pendienteCentavos } = (await leerCuenta(tx, repartidorId)).cuenta;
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
}

module.exports = { registrarCuentas };
