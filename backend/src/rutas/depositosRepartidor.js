// Pagar lo que debe a Pedimo: /api/repartidor/depositos. Con foto del comprobante, que revisa el administrador
// (rutas/admin/depositos.js), o con una ficha de Mercado Pago para pagar en tienda, que se confirma sola (pagos/deudas.js).

const { aCentavos, aPesos } = require("../calculos/dinero");
const { leerCuenta } = require("../cuentaRepartidor");
const { ErrorEntrada, leerTexto } = require("../entrada");
const { leerFotos } = require("../fotos");
const { MINIMO_FICHA_CENTAVOS } = require("../pagos/deudas");
const { leerCentavos } = require("./admin/comun");

const METODOS = ["TRANSFERENCIA", "DEPOSITO"];
const MAXIMO_CENTAVOS = 1_000_000; // $10,000: un cero de más se nota antes de enviarlo
const MAX_PENDIENTES = 5;
const MAX_LISTA = 20;

/** Lo que escribe en la transferencia: con él se sabe quién pagó. */
const conceptoDe = (repartidorId) => `PEDIMO-R${repartidorId}`;

const presentarDeposito = (d) => ({
  id: d.id,
  metodo: d.metodo,
  folio: d.folio,
  estado: d.estado,
  montoDeclaradoCentavos: aCentavos(d.montoDeclarado),
  montoAprobadoCentavos: d.montoAprobado === null ? null : aCentavos(d.montoAprobado),
  motivoRechazo: d.motivoRechazo,
  creadoEn: d.creadoEn.toISOString(),
  resueltoEn: d.resueltoEn?.toISOString() ?? null,
});

const presentarDatos = (d) => (d === null ? null : { titular: d.titular, banco: d.banco, clabe: d.clabe, tarjeta: d.tarjeta });

/** El mismo folio con espacios, guiones o minúsculas es el mismo comprobante. */
function leerFolio(valor) {
  const folio = leerTexto(valor, "el folio del comprobante", 60).toUpperCase().replace(/[\s-]/g, "");
  if (folio.length < 4) throw new ErrorEntrada("Escribe el folio completo, como sale en el comprobante");
  return folio;
}

function leerDeposito(cuerpo) {
  const c = cuerpo ?? {};
  if (!METODOS.includes(c.metodo)) throw new ErrorEntrada("Elige cómo pagaste");
  const monto = leerCentavos(c.montoCentavos, "El monto");
  if (monto > MAXIMO_CENTAVOS) throw new ErrorEntrada("El monto no puede pasar de $10,000");
  const folio = leerFolio(c.folio);
  return {
    idRegistro: leerTexto(c.idRegistro, "idRegistro", 100),
    metodo: c.metodo,
    folio,
    folioVigente: `${c.metodo}:${folio}`,
    montoDeclarado: aPesos(monto),
    fotos: { create: leerFotos([{ tipo: "DEPOSITO", imagen: c.foto }], { DEPOSITO: [1, 1] }) },
  };
}

function registrarDepositos(router, prisma, { ahora, pagos }) {
  router.get("/depositos", async (req, res) => {
    const repartidorId = req.repartidor.id;
    const [datos, depositos, { cuenta }] = await Promise.all([
      prisma.datosDeposito.findUnique({ where: { id: 1 } }),
      prisma.depositoRepartidor.findMany({ where: { repartidorId }, orderBy: { id: "desc" }, take: MAX_LISTA }),
      leerCuenta(prisma, repartidorId, ahora()),
    ]);
    res.set("Cache-Control", "no-store").json({
      ok: true,
      datos: presentarDatos(datos),
      concepto: conceptoDe(repartidorId),
      fichaDisponible: pagos !== null && cuenta.pendienteCentavos >= MINIMO_FICHA_CENTAVOS,
      depositos: depositos.map(presentarDeposito),
    });
  });

  router.post("/depositos", async (req, res) => {
    const repartidorId = req.repartidor.id;
    const datos = leerDeposito(req.body);
    const { repetido, deposito } = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${repartidorId} FOR UPDATE`;
      const previo = await tx.depositoRepartidor.findUnique({ where: { idRegistro: datos.idRegistro } });
      if (previo) {
        if (previo.repartidorId !== repartidorId) throw new ErrorEntrada("idRegistro no disponible; genera uno nuevo", 409);
        return { repetido: true, deposito: previo };
      }
      if ((await tx.depositoRepartidor.count({ where: { repartidorId, estado: "PENDIENTE" } })) >= MAX_PENDIENTES) {
        throw new ErrorEntrada(`Ya tienes ${MAX_PENDIENTES} comprobantes en revisión. Espera a que se revise alguno`, 429);
      }
      return { repetido: false, deposito: await tx.depositoRepartidor.create({ data: { ...datos, repartidorId, creadoEn: ahora() } }) };
    }).catch((error) => {
      if (error.code === "P2002") throw new ErrorEntrada("Ese folio ya se registró. Revisa que sea el de este comprobante", 409);
      throw error;
    });
    res.status(repetido ? 200 : 201).json({ ok: true, repetido, deposito: presentarDeposito(deposito) });
  });

  // Por todo lo que debe en este momento. Si ya tiene una vigente por ese monto, regresa la misma.
  router.post("/depositos/ficha", async (req, res) => {
    if (!pagos) throw new ErrorEntrada("Por ahora no hay fichas de pago. Paga con transferencia o depósito", 409);
    const { pendienteCentavos } = (await leerCuenta(prisma, req.repartidor.id, ahora())).cuenta;
    if (pendienteCentavos < MINIMO_FICHA_CENTAVOS) throw new ErrorEntrada(`La ficha es para montos desde $${aPesos(MINIMO_FICHA_CENTAVOS)}`, 409);
    const { url, venceEn } = await pagos.crearFicha({ repartidorId: req.repartidor.id, montoCentavos: pendienteCentavos, ahora: ahora() });
    res.json({ ok: true, url, montoCentavos: pendienteCentavos, venceEn: venceEn.toISOString() });
  });
}

module.exports = { registrarDepositos, presentarDeposito, conceptoDe };
