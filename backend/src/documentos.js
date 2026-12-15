// Vigencia de la licencia y el seguro de quien reparte en motocicleta. Vencidos, no puede activarse ni tomar pedidos;
// los que ya lleva los termina. En bicicleta no se piden, y a las altas manuales sin fechas no se les bloquea.
// También su selfie: cada Parametros.diasSelfie se le pide una al activarse. Trabaja mientras se revisa; rechazada, no toma pedidos.

const { PERFIL } = require("./avisos/destinos");
const { avisarCuenta: avisarCuentaReal } = require("./avisos/avisarCuenta");
const { diaMexico, sumarDias } = require("./semana");

const DIAS_AVISO = 15;
const DOCUMENTOS = Object.freeze([
  { tipo: "LICENCIA", campo: "licenciaVence", avisado: "licenciaAvisadaEn", nombre: "licencia", vencio: "Tu licencia está vencida" },
  { tipo: "SEGURO", campo: "seguroVence", avisado: "seguroAvisadoEn", nombre: "seguro", vencio: "El seguro de tu moto está vencido" },
]);
/** Lo que hay que leer de un repartidor para saber si puede tomar pedidos. */
const CAMPOS_VIGENCIA = Object.freeze({ tipoVehiculo: true, licenciaVence: true, seguroVence: true, selfieEn: true, selfieRechazada: true });
const DIA_MS = 24 * 60 * 60 * 1000;

/** Vence al terminar ese día. @param hoy día en México (diaMexico) */
const vencidos = (repartidor, hoy) =>
  repartidor.tipoVehiculo === "MOTOCICLETA" ? DOCUMENTOS.filter(({ campo }) => repartidor[campo] !== null && repartidor[campo] < hoy) : [];

/** Qué documento tiene vencido, o null. */
function motivoVencidos(repartidor, instante) {
  const lista = vencidos(repartidor, diaMexico(instante));
  return lista.length === 0 ? null : `${lista.map((d) => d.vencio).join(". ")}. Manda el nuevo en Mi perfil para volver a recibir pedidos`;
}

/** Por qué no puede tomar pedidos, o null: documentos vencidos o su selfie rechazada. */
function motivoSinPermiso(repartidor, instante) {
  return motivoVencidos(repartidor, instante) ?? (repartidor.selfieRechazada ? "No aceptamos tu última selfie. Manda otra en Disponibles: podrás tomar pedidos cuando la aprobemos" : null);
}

/** Ya le toca mandar una selfie para activarse. Función pura. @param diasSelfie en 0 no se pide */
const tocaSelfie = ({ selfieEn }, diasSelfie, instante) => diasSelfie > 0 && (selfieEn === null || instante - selfieEn >= diasSelfie * DIA_MS);

/**
 * Se avisa DIAS_AVISO días antes y el día que vence, una vez cada uno. Función pura: días a medianoche UTC.
 * @param avisadoEn el último día que se avisó, o null
 */
function tocaAvisar(vence, hoy, avisadoEn) {
  if (vence === null) return false;
  const etapa = [vence, sumarDias(vence, -DIAS_AVISO)].find((dia) => dia <= hoy);
  return etapa !== undefined && (avisadoEn === null || avisadoEn < etapa);
}

/** La corre la limpieza, cada 6 horas. La fecha se guarda antes de enviar: si el aviso falla, no se repite todo el día. */
async function avisarDocumentos(prisma, ahora, { enviarAviso = null, avisarCuenta = avisarCuentaReal } = {}) {
  if (!enviarAviso) return;
  const hoy = diaMexico(ahora);
  const limite = sumarDias(hoy, DIAS_AVISO);
  const repartidores = await prisma.repartidor.findMany({
    where: { estado: "ACTIVO", tipoVehiculo: "MOTOCICLETA", OR: DOCUMENTOS.map(({ campo }) => ({ [campo]: { lte: limite } })) },
  });
  for (const r of repartidores) {
    for (const { campo, avisado, nombre } of DOCUMENTOS) {
      if (!tocaAvisar(r[campo], hoy, r[avisado])) continue;
      const { count } = await prisma.repartidor.updateMany({ where: { id: r.id, [avisado]: r[avisado] }, data: { [avisado]: hoy } });
      if (count === 0) continue;
      const titulo = r[campo] < hoy ? `Venció tu ${nombre}` : r[campo].getTime() === hoy.getTime() ? `Hoy vence tu ${nombre}` : `Tu ${nombre} está por vencer`;
      await avisarCuenta(prisma, enviarAviso, { repartidorId: r.id }, { titulo, texto: "Manda el nuevo en Mi perfil. Vencido no puedes tomar pedidos", ...PERFIL }, { ahora });
    }
  }
}

module.exports = { CAMPOS_VIGENCIA, DOCUMENTOS, avisarDocumentos, motivoSinPermiso, motivoVencidos, tocaAvisar, tocaSelfie };
