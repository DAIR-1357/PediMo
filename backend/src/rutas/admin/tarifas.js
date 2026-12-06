// Tarifas por tramo, con historial: un cambio cierra el tramo vigente y crea otro. Los pedidos guardan su propia tarifa.

const { ErrorEntrada } = require("../../entrada");
const { cargarParametros } = require("../../configuracion");
const { tarifaMinimaCentavos } = require("../../tarifaMinima");
const { aCentavos, aPesos, escalarEntero, porcentajeABasePuntos } = require("../../calculos/dinero");
const { leerCentavos, auditar, bloquearRecurso } = require("./comun");

const MAX_TRAMOS = 50;
const MAX_CENTESIMAS_KM = 9999; // Decimal(4,2)

const centesimasKm = (valor) => escalarEntero(valor, 2, "Distancia");
const textoKm = (centesimas) => aPesos(centesimas); // mismo formato con 2 decimales

/** Lista ordenada de { km: centésimas, tarifa: centavos }. */
function leerTramos(lista) {
  if (!Array.isArray(lista) || lista.length === 0) throw new ErrorEntrada("Se necesita al menos un tramo");
  if (lista.length > MAX_TRAMOS) throw new ErrorEntrada(`Máximo ${MAX_TRAMOS} tramos`);
  const tramos = lista.map((t, i) => {
    let km;
    try {
      km = centesimasKm(t?.hastaKm);
    } catch {
      throw new ErrorEntrada(`Tramo ${i + 1}: hastaKm debe ser un número con máximo 2 decimales`);
    }
    if (km <= 0 || km > MAX_CENTESIMAS_KM) {
      throw new ErrorEntrada(`Tramo ${i + 1}: hastaKm debe ser mayor que 0 y menor que 100`);
    }
    return { km, tarifa: leerCentavos(t.tarifaClienteCentavos, `Tramo ${i + 1}: tarifaClienteCentavos`) };
  });
  if (new Set(tramos.map((t) => t.km)).size !== tramos.length) throw new ErrorEntrada("Hay tramos con la misma distancia");
  return tramos.sort((a, b) => a.km - b.km);
}

async function leerTarifaMinima(prisma, fecha) {
  const { comisionEnvioPorcentaje, pagoMinimo } = await cargarParametros(prisma, fecha);
  return tarifaMinimaCentavos({
    comisionEnvioPb: porcentajeABasePuntos(comisionEnvioPorcentaje),
    pagoMinimoCentavos: aCentavos(pagoMinimo),
  });
}

function validarTarifas(tramos, minima) {
  if (minima === null) throw new ErrorEntrada("Con la comisión de envío vigente, ninguna tarifa cubre el pago mínimo", 409);
  for (const { km, tarifa } of tramos) {
    const tramo = `Hasta ${textoKm(km)} km`;
    if (tarifa % 100 !== 0) throw new ErrorEntrada(`${tramo}: la tarifa debe ser en pesos enteros`);
    if (tarifa < minima) throw new ErrorEntrada(`${tramo}: la tarifa mínima es $${minima / 100}`);
  }
}

const buscarVigentes = (cliente) => cliente.tarifa.findMany({ where: { vigenteHasta: null }, orderBy: { hastaKm: "asc" } });

function presentarTarifa(t) {
  return { hastaKm: t.hastaKm.toFixed(2), tarifaClienteCentavos: aCentavos(t.tarifaCliente) };
}

function registrarTarifas(router, prisma, { ahora }) {
  router.get("/tarifas", async (req, res) => {
    const [tarifas, minima] = await Promise.all([buscarVigentes(prisma), leerTarifaMinima(prisma, ahora())]);
    res.json({ ok: true, tarifaMinimaCentavos: minima, tramos: tarifas.map(presentarTarifa) });
  });

  // Recibe la lista completa. Los tramos que no vengan se cierran; los iguales no se tocan.
  router.put("/tarifas", async (req, res) => {
    const tramos = leerTramos(req.body?.tramos);
    const vigentes = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "tarifas");
      const fecha = ahora();
      validarTarifas(tramos, await leerTarifaMinima(tx, fecha));

      const anteriores = await buscarVigentes(tx);
      const llave = (t) => `${t.km}:${t.tarifa}`;
      const llaveGuardada = (t) => llave({ km: centesimasKm(t.hastaKm), tarifa: aCentavos(t.tarifaCliente) });
      const deseadas = new Set(tramos.map(llave));
      const guardadas = new Set(anteriores.map(llaveGuardada));
      const cerrar = anteriores.filter((t) => !deseadas.has(llaveGuardada(t)));
      const crear = tramos.filter((t) => !guardadas.has(llave(t)));
      if (cerrar.length === 0 && crear.length === 0) return anteriores;

      await tx.tarifa.updateMany({ where: { id: { in: cerrar.map((t) => t.id) } }, data: { vigenteHasta: fecha } });
      await tx.tarifa.createMany({
        data: crear.map((t) => ({ hastaKm: textoKm(t.km), tarifaCliente: aPesos(t.tarifa), vigenteDesde: fecha })),
      });
      const nuevas = await buscarVigentes(tx);
      await auditar(tx, {
        entidad: "Tarifa",
        entidadId: "vigentes",
        accion: "EDICION",
        valorAnterior: anteriores.map(presentarTarifa),
        valorNuevo: nuevas.map(presentarTarifa),
      });
      return nuevas;
    });
    res.json({ ok: true, tramos: vigentes.map(presentarTarifa) });
  });
}

module.exports = { registrarTarifas };
