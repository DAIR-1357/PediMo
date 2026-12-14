// Corte semanal por restaurante: consultar, generar y registrar el pago.

const { ErrorEntrada, ID_MAXIMO, fechaISO, leerDia, leerId, leerTexto } = require("../../entrada");
const { COBRABLES, consultarCorte } = require("../../cortes");
const { esLunes, fechaLarga, lunesDe, sumarDias } = require("../../semana");
const { aPesos } = require("../../calculos/dinero");
const { auditar, bloquearRestaurante } = require("./comun");

function leerSemana(texto) {
  const lunes = leerDia(texto);
  if (!esLunes(lunes)) throw new ErrorEntrada("semana debe ser la fecha de un lunes");
  return lunes;
}

/** Función pura. Devuelve null si el corte se puede generar, o { error, semana? } con el motivo. */
function razonNoGenerable({ lunes, ahora, calculo }) {
  if (lunes >= lunesDe(ahora)) {
    return { error: `La semana no ha terminado; el corte se puede generar desde el ${fechaLarga(sumarDias(lunes, 7))}` };
  }
  if (calculo.ultimo !== null && lunes < calculo.ultimo) {
    return { error: "Ya hay un corte de una semana posterior; lo pendiente pasa al siguiente corte" };
  }
  if (calculo.anteriorPendiente !== null) {
    const semana = calculo.anteriorPendiente;
    return { error: `Primero genera el corte de la semana del ${fechaLarga(semana)}`, semana: fechaISO(semana) };
  }
  if (calculo.pedidos.length + calculo.reclamos.length + calculo.cargos.length === 0) {
    return { error: "No hay pedidos entregados, reclamos aprobados ni reembolsos por cortar en esa semana" };
  }
  return null;
}

async function presentarCorte(cliente, restaurante, lunes) {
  const { corte, calculo, datos } = await consultarCorte(cliente, restaurante.id, lunes);
  return {
    corte,
    calculo,
    datos: {
      id: corte?.id ?? null,
      restaurante: { id: restaurante.id, nombre: restaurante.nombre, estado: restaurante.estado },
      ...datos,
    },
  };
}

/** Une los pedidos, reclamos y reembolsos al corte. Si alguno ya tuviera corte, se deshace todo. */
async function asignarAlCorte(modelo, filas, condicion, corteId) {
  const { count } = await modelo.updateMany({
    where: { id: { in: filas.map((f) => f.id) }, corteId: null, ...condicion },
    data: { corteId },
  });
  if (count !== filas.length) throw new Error(`Corte ${corteId}: se asignaron ${count} de ${filas.length} registros`);
}

function registrarCortes(router, prisma, { ahora }) {
  // Todos los restaurantes con corte o con algo por cortar en esa semana, aunque estén suspendidos.
  router.get("/cortes", async (req, res) => {
    const lunes = leerSemana(req.query.semana);
    const restaurantes = await prisma.restaurante.findMany({ orderBy: [{ nombre: "asc" }, { id: "asc" }] });
    const hoy = ahora();
    const cortes = [];
    for (const restaurante of restaurantes) {
      const { corte, calculo, datos } = await presentarCorte(prisma, restaurante, lunes);
      if (!corte && calculo.pedidos.length + calculo.reclamos.length + calculo.cargos.length + datos.enCurso.pedidos === 0) continue;
      const razon = corte ? null : razonNoGenerable({ lunes, ahora: hoy, calculo });
      cortes.push({ ...datos, generable: !corte && razon === null, razonNoGenerable: razon?.error ?? null });
    }
    res.json({ ok: true, semana: fechaISO(lunes), cortes });
  });

  // Repetir la petición devuelve el corte guardado (200) sin crear otro (201).
  router.post("/cortes", async (req, res) => {
    const restauranteId = req.body?.restauranteId;
    if (!Number.isInteger(restauranteId) || restauranteId <= 0 || restauranteId > ID_MAXIMO) {
      throw new ErrorEntrada("restauranteId debe ser un entero positivo");
    }
    const lunes = leerSemana(req.body.semana);

    const { repetido, corte } = await prisma.$transaction(async (tx) => {
      // La misma fila se bloquea al aprobar reclamos: nada cambia mientras se calcula.
      const restaurante = await bloquearRestaurante(tx, restauranteId);
      const previo = await presentarCorte(tx, restaurante, lunes);
      if (previo.corte) return { repetido: true, corte: previo.datos };

      const { calculo } = previo;
      const razon = razonNoGenerable({ lunes, ahora: ahora(), calculo });
      if (razon) throw new ErrorEntrada(razon.error, 409, razon.semana ? { semana: razon.semana } : {});

      const { montos, pedidos, reclamos, cargos } = calculo;
      const { id } = await tx.corte.create({
        data: {
          restauranteId,
          periodoInicio: lunes,
          periodoFin: sumarDias(lunes, 6),
          comisionTotal: aPesos(montos.comisionCentavos),
          descuentos: aPesos(montos.descuentosCentavos),
          saldoAnterior: aPesos(montos.saldoAnteriorCentavos),
          comidaTarjeta: aPesos(montos.comidaTarjetaCentavos),
          compensaciones: aPesos(montos.compensacionesCentavos),
          cargos: aPesos(montos.cargosCentavos),
          iva: aPesos(montos.ivaCentavos),
          retencionIsr: aPesos(montos.retencionIsrCentavos),
          retencionIva: aPesos(montos.retencionIvaCentavos),
          // Sin nada que pagar en ningún sentido queda PAGADO, sin fecha de pago.
          estado: montos.aPagarCentavos === 0 && montos.pagoAlNegocioCentavos === 0 ? "PAGADO" : "PENDIENTE",
        },
      });
      await asignarAlCorte(tx.pedido, pedidos, COBRABLES, id);
      await asignarAlCorte(tx.reclamo, reclamos, { estado: "APROBADO" }, id);
      await asignarAlCorte(tx.reembolso, cargos, { responsable: "NEGOCIO" }, id);

      const { datos } = await presentarCorte(tx, restaurante, lunes);
      await auditar(tx, {
        entidad: "Corte",
        entidadId: id,
        accion: "GENERADO",
        valorNuevo: { ...datos, pedidos: pedidos.map((p) => p.id), reclamos: reclamos.map((r) => r.id) },
      });
      return { repetido: false, corte: datos };
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, corte });
  });

  // Pago completo, con el folio de la transferencia o del recibo firmado. Repetirlo no cambia el primer pago.
  // Con pagoAlNegocioCentavos el pago va de Pedimo al negocio: el folio es el de esa transferencia.
  router.post("/cortes/:id/pagar", async (req, res) => {
    const id = leerId(req.params.id, "del corte");
    const comprobante = leerTexto(req.body?.comprobante, "el comprobante", 200);
    const { repetido, corte } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM cortes WHERE id = ${id} FOR UPDATE`;
      const anterior = await tx.corte.findUnique({ where: { id }, include: { restaurante: true } });
      if (!anterior) throw new ErrorEntrada("Corte no encontrado", 404);
      const presentar = async () => (await presentarCorte(tx, anterior.restaurante, anterior.periodoInicio)).datos;
      if (anterior.estado === "PAGADO") return { repetido: true, corte: await presentar() };

      const fechaPago = ahora();
      await tx.corte.update({ where: { id }, data: { estado: "PAGADO", fechaPago } });
      const datos = await presentar();
      await auditar(tx, {
        entidad: "Corte",
        entidadId: id,
        accion: "PAGADO",
        valorAnterior: { estado: anterior.estado },
        valorNuevo: {
          estado: "PAGADO",
          fechaPago: datos.fechaPago,
          montoCentavos: datos.aPagarCentavos,
          pagoAlNegocioCentavos: datos.pagoAlNegocioCentavos,
          comprobante,
        },
      });
      return { repetido: false, corte: datos };
    });
    res.json({ ok: true, repetido, corte });
  });
}

module.exports = { registrarCortes };
