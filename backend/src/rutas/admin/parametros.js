// Reglas de los pedidos de la app que cambia el administrador. Con historial, como las tarifas: un cambio cierra los
// parámetros vigentes y crea otros. Los porcentajes y el pago mínimo no se editan aquí.

const { ErrorEntrada } = require("../../entrada");
const { ErrorConfiguracion } = require("../../configuracion");
const { aCentavos, aPesos } = require("../../calculos/dinero");
const { auditar, bloquearRecurso, leerCambios } = require("./comun");

const MAX_TOPE_CENTAVOS = 1_000_000; // $10,000
const MAX_CUOTA_CENTAVOS = 5_000; // $50. También para la prioridad

const entero = (campo, minimo, maximo, mensaje) => (v) => {
  if (!Number.isInteger(v) || v < minimo || v > maximo) throw new ErrorEntrada(mensaje);
  return { [campo]: v };
};

const LECTORES = {
  minutosRespuestaNegocio: entero("minutosRespuestaNegocio", 3, 60, "Los minutos para aceptar deben ser de 3 a 60"),
  minutosSinRepartidor: entero("minutosSinRepartidor", 10, 60, "Los minutos para encontrar repartidor deben ser de 10 a 60"),
  pedidosParaConfianza: entero("pedidosParaConfianza", 0, 20, "Los pedidos de un cliente nuevo deben ser de 0 a 20"),
  topeEfectivoNuevoCentavos: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > MAX_TOPE_CENTAVOS) throw new ErrorEntrada("El tope en efectivo debe ser de $0 a $10,000");
    return { topeEfectivoNuevo: aPesos(v) };
  },
  cuotaServicioCentavos: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > MAX_CUOTA_CENTAVOS) throw new ErrorEntrada("La cuota de servicio debe ser de $0 a $50");
    return { cuotaServicio: aPesos(v) };
  },
  cargoPrioridadCentavos: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > MAX_CUOTA_CENTAVOS) throw new ErrorEntrada("La entrega prioritaria debe ser de $0 a $50");
    return { cargoPrioridad: aPesos(v) };
  },
};

const presentar = (p) => ({
  minutosRespuestaNegocio: p.minutosRespuestaNegocio,
  minutosSinRepartidor: p.minutosSinRepartidor,
  pedidosParaConfianza: p.pedidosParaConfianza,
  topeEfectivoNuevoCentavos: aCentavos(p.topeEfectivoNuevo),
  cuotaServicioCentavos: aCentavos(p.cuotaServicio),
  cargoPrioridadCentavos: aCentavos(p.cargoPrioridad),
});

async function leerVigentes(cliente) {
  const vigentes = await cliente.parametros.findFirst({ where: { vigenteHasta: null }, orderBy: { vigenteDesde: "desc" } });
  if (!vigentes) throw new ErrorConfiguracion("Faltan los parámetros. Ejecuta npm run seed.");
  return vigentes;
}

function registrarParametros(router, prisma, { ahora }) {
  router.get("/parametros", async (req, res) => {
    res.json({ ok: true, parametros: presentar(await leerVigentes(prisma)) });
  });

  router.patch("/parametros", async (req, res) => {
    const cambios = leerCambios(req.body, LECTORES);
    const parametros = await prisma.$transaction(async (tx) => {
      await bloquearRecurso(tx, "parametros");
      const vigentes = await leerVigentes(tx);
      const anterior = presentar(vigentes);
      const { id, ...copia } = vigentes;
      const nuevo = presentar({ ...vigentes, ...cambios });
      if (Object.keys(nuevo).every((k) => nuevo[k] === anterior[k])) return anterior;

      const fecha = ahora();
      await tx.parametros.update({ where: { id }, data: { vigenteHasta: fecha } });
      await tx.parametros.create({ data: { ...copia, ...cambios, vigenteDesde: fecha } });
      await auditar(tx, { entidad: "Parametros", entidadId: "vigentes", accion: "EDICION", valorAnterior: anterior, valorNuevo: nuevo });
      return nuevo;
    });
    res.json({ ok: true, parametros });
  });
}

module.exports = { registrarParametros };
