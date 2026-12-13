// Comprobantes con que los repartidores pagan lo que deben, y la cuenta de Pedimo donde los hacen.
// Antes de aprobar, el administrador confirma en su banco que el dinero llegó.

const { CUENTA_REPARTIDOR } = require("../../avisos/destinos");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { leerClabe, leerTarjeta } = require("../../cuentasBancarias");
const { leerCuenta } = require("../../cuentaRepartidor");
const { ErrorEntrada, leerId, leerTexto } = require("../../entrada");
const { INCLUIR_FOTOS } = require("../../fotos");
const { conceptoDe, presentarDeposito } = require("../depositosRepartidor");
const { auditar, bloquearRecurso, bloquearRepartidor, leerCentavos } = require("./comun");

const MAX_RESUELTOS = 30;
const INCLUIR = { ...INCLUIR_FOTOS, repartidor: { select: { id: true, nombre: true } } };

const presentar = (d) => ({ ...presentarDeposito(d), concepto: conceptoDe(d.repartidor.id), repartidor: d.repartidor, fotos: d.fotos });

const terminacion = (numero) => numero?.slice(-4) ?? null;
/** A Auditoría van solo los últimos 4. */
const paraAuditar = (d) => ({ titular: d.titular, banco: d.banco, clabe: terminacion(d.clabe), tarjeta: terminacion(d.tarjeta) });
const presentarDatos = (d) => d && { titular: d.titular, banco: d.banco, clabe: d.clabe, tarjeta: d.tarjeta };

const opcional = (valor, leer) => (valor === undefined || valor === null || valor === "" ? null : leer(valor));

function registrarDepositosAdmin(router, prisma, { ahora, enviarAviso, avisarCuenta }) {
  const avisar = (repartidorId, titulo, texto) => avisarCuenta(prisma, enviarAviso, { repartidorId }, { titulo, texto, ...CUENTA_REPARTIDOR }, { ahora: ahora() });

  router.get("/datos-deposito", async (req, res) => {
    res.set("Cache-Control", "no-store").json({ ok: true, datos: presentarDatos(await prisma.datosDeposito.findUnique({ where: { id: 1 } })) });
  });

  router.put("/datos-deposito", async (req, res) => {
    const datos = {
      titular: leerTexto(req.body?.titular, "el nombre del titular", 100),
      banco: leerTexto(req.body.banco, "el banco", 60),
      clabe: opcional(req.body.clabe, leerClabe),
      tarjeta: opcional(req.body.tarjeta, leerTarjeta),
    };
    if (datos.clabe === null && datos.tarjeta === null) throw new ErrorEntrada("Escribe la CLABE, la tarjeta o las dos");
    const guardados = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "datos-deposito");
      const anterior = await tx.datosDeposito.findUnique({ where: { id: 1 } });
      if (anterior && Object.keys(datos).every((campo) => anterior[campo] === datos[campo])) return anterior;
      const actual = await tx.datosDeposito.upsert({ where: { id: 1 }, create: { id: 1, ...datos, actualizadoEn: ahora() }, update: { ...datos, actualizadoEn: ahora() } });
      await auditar(tx, {
        entidad: "DatosDeposito", entidadId: 1, accion: anterior ? "EDICION" : "ALTA", valorAnterior: anterior ? paraAuditar(anterior) : undefined, valorNuevo: paraAuditar(actual),
      });
      return actual;
    });
    res.set("Cache-Control", "no-store").json({ ok: true, datos: presentarDatos(guardados) });
  });

  router.get("/depositos", async (req, res) => {
    const [pendientes, resueltos] = await Promise.all([
      prisma.depositoRepartidor.findMany({ where: { estado: "PENDIENTE" }, include: INCLUIR, orderBy: { id: "asc" } }),
      prisma.depositoRepartidor.findMany({ where: { estado: { not: "PENDIENTE" } }, include: INCLUIR, orderBy: { resueltoEn: "desc" }, take: MAX_RESUELTOS }),
    ]);
    res.json({ ok: true, pendientes: pendientes.map(presentar), resueltos: resueltos.map(presentar) });
  });

  /** Bloquea al repartidor, como las entregas, y lee el depósito ya bloqueado. */
  async function abrir(tx, id) {
    const { repartidorId } = (await tx.depositoRepartidor.findUnique({ where: { id }, select: { repartidorId: true } })) ?? {};
    if (!repartidorId) throw new ErrorEntrada("Comprobante no encontrado", 404);
    await bloquearRepartidor(tx, repartidorId);
    return tx.depositoRepartidor.findUnique({ where: { id }, include: INCLUIR });
  }

  // Cuenta completo aunque ya deba menos: el dinero sí llegó, y lo que sobre Pedimo se lo queda a deber.
  router.post("/depositos/:id/aprobar", async (req, res) => {
    const id = leerId(req.params.id, "del comprobante");
    const corregido = req.body?.montoCentavos === undefined ? null : leerCentavos(req.body.montoCentavos, "El monto");
    const { repetido, deposito } = await prisma.$transaction(async (tx) => {
      const anterior = await abrir(tx, id);
      const monto = corregido ?? aCentavos(anterior.montoDeclarado);
      if (anterior.estado === "APROBADO" && aCentavos(anterior.montoAprobado) === monto) return { repetido: true, deposito: anterior };
      if (anterior.estado !== "PENDIENTE") throw new ErrorEntrada("Ese comprobante ya se revisó", 409);
      const { pendienteCentavos } = (await leerCuenta(tx, anterior.repartidorId, ahora())).cuenta;
      const entrega = await tx.entregaEfectivo.create({
        data: {
          repartidorId: anterior.repartidorId, idRegistro: `deposito-${id}`, fecha: ahora(), metodo: anterior.metodo,
          montoEntregado: aPesos(monto), montoPendiente: aPesos(pendienteCentavos - monto),
        },
      });
      const actual = await tx.depositoRepartidor.update({ where: { id }, data: { estado: "APROBADO", montoAprobado: aPesos(monto), resueltoEn: ahora() }, include: INCLUIR });
      await auditar(tx, {
        entidad: "DepositoRepartidor", entidadId: id, accion: "APROBADO", valorAnterior: { pendienteCentavos, montoDeclaradoCentavos: aCentavos(anterior.montoDeclarado) },
        valorNuevo: { montoCentavos: monto, entregaId: entrega.id, repartidorId: anterior.repartidorId },
      });
      return { repetido: false, deposito: actual };
    });
    res.json({ ok: true, repetido, deposito: presentar(deposito) });
    if (!repetido) avisar(deposito.repartidorId, "Recibimos tu pago", `Ya contamos $${aPesos(aCentavos(deposito.montoAprobado))} en tu cuenta`);
  });

  router.post("/depositos/:id/rechazar", async (req, res) => {
    const id = leerId(req.params.id, "del comprobante");
    const motivo = leerTexto(req.body?.motivo, "el motivo", 300);
    const deposito = await prisma.$transaction(async (tx) => {
      if ((await abrir(tx, id)).estado !== "PENDIENTE") throw new ErrorEntrada("Ese comprobante ya se revisó", 409);
      // Sin folioVigente puede mandarlo otra vez, corregido.
      const actual = await tx.depositoRepartidor.update({ where: { id }, data: { estado: "RECHAZADO", motivoRechazo: motivo, folioVigente: null, resueltoEn: ahora() }, include: INCLUIR });
      await auditar(tx, { entidad: "DepositoRepartidor", entidadId: id, accion: "RECHAZADO", valorNuevo: { motivo, repartidorId: actual.repartidorId } });
      return actual;
    });
    res.json({ ok: true, deposito: presentar(deposito) });
    avisar(deposito.repartidorId, "No pudimos contar tu pago", "Revisa el motivo en Tu dinero");
  });
}

module.exports = { registrarDepositosAdmin };
