// Cómo se ve y cuándo recibe pedidos el negocio en la app del cliente: /api/restaurante/tienda e /imagenes.
// Los datos de alta (nombre, dirección, ubicación) siguen cambiándolos solo el administrador.

const { ErrorEntrada } = require("../entrada");
const { leerCambios, auditar, bloquearRestaurante } = require("./admin/comun");
const { Prisma } = require("@prisma/client");
const { estaAbierto, estaPausado, finDePausa, leerFechasEspeciales, leerHorario, proximaApertura } = require("../horario");
const { guardarImagen, borrarSiHuerfana, urlImagen } = require("../imagenes");

const { aCentavos, aPesos } = require("../calculos/dinero");

const MAX_PEDIDO_MINIMO_CENTAVOS = 100_000; // $1,000
const IMAGENES = { portada: "portadaId", logo: "logoId" };

const booleano = (campo) => (v) => {
  if (typeof v !== "boolean") throw new ErrorEntrada(`${campo} debe ser verdadero o falso`);
  return { [campo]: v };
};

/** Prisma distingue el null de JSON del de la columna. */
const jsonONull = (valor) => valor ?? Prisma.DbNull;

const LECTORES = {
  // Lo decidió el negocio: deja de contar como cerrado por no responder.
  abierto: (v) => ({ ...booleano("abierto")(v), cerradoSinRespuestaEn: null }),
  recibePedidosApp: booleano("recibePedidosApp"),
  aceptaRecoger: booleano("aceptaRecoger"),
  // Qué no puede vender: se acepta una vez, antes de aparecer en la app.
  aceptaReglasMenu: (v) => {
    if (v !== true) throw new ErrorEntrada("aceptaReglasMenu debe ser verdadero");
    return { aceptaReglasMenu: true };
  },
  // Las dos dependen de la hora: se resuelven en resolverTiempos().
  pausa: (v) => ({ pausa: v }),
  fechasEspeciales: (v) => ({ fechasEspeciales: v }),
  horario: (v) => ({ horario: jsonONull(leerHorario(v)) }),
  tiempoPreparacionMin: (v) => {
    if (!Number.isInteger(v) || v < 5 || v > 120) throw new ErrorEntrada("El tiempo de preparación debe ser de 5 a 120 minutos");
    return { tiempoPreparacionMin: v };
  },
  pedidoMinimoCentavos: (v) => {
    if (!Number.isInteger(v) || v < 0 || v > MAX_PEDIDO_MINIMO_CENTAVOS) throw new ErrorEntrada("El pedido mínimo debe ser de $0 a $1,000");
    return { pedidoMinimo: aPesos(v) };
  },
  categoriaId: (v) => {
    if (v !== null && (!Number.isInteger(v) || v <= 0)) throw new ErrorEntrada("La categoría no es válida");
    return { categoriaId: v };
  },
};

/**
 * Abrir termina la pausa. Termina "ahora" y no null: los pedidos programados que llegaron durante ella conservan su
 * plazo completo para responderse (inicioDeRespuesta).
 */
function resolverTiempos({ pausa, ...cambios }, anterior, instante) {
  const { abierto, fechasEspeciales } = cambios;
  if (fechasEspeciales !== undefined) cambios.fechasEspeciales = jsonONull(leerFechasEspeciales(fechasEspeciales, instante));
  if (pausa != null) {
    if (abierto !== undefined) throw new ErrorEntrada("Elige abrir, cerrar o pausar");
    if (!anterior.abierto) throw new ErrorEntrada("Tu negocio ya está cerrado en la app", 409);
    cambios.pausadoHasta = finDePausa(pausa, anterior, instante);
  } else if ((pausa === null || abierto === true) && estaPausado(anterior, instante)) cambios.pausadoHasta = instante;
  return cambios;
}

/** @param conTarjeta si Pedimo cobra con tarjeta: sin ella no se ofrece recoger en el local */
function presentarTienda(r, instante, conTarjeta) {
  return {
    abierto: r.abierto,
    cerradoSinRespuesta: !r.abierto && r.cerradoSinRespuestaEn !== null,
    abiertoAhora: estaAbierto(r, instante),
    abre: proximaApertura(r, instante),
    pausadoHasta: estaPausado(r, instante) ? r.pausadoHasta.toISOString() : null,
    horario: r.horario,
    fechasEspeciales: r.fechasEspeciales,
    recibePedidosApp: r.recibePedidosApp,
    aceptaRecoger: r.aceptaRecoger,
    reglasMenuAceptadas: r.aceptaReglasMenuEn !== null,
    puedeRecoger: conTarjeta,
    tiempoPreparacionMin: r.tiempoPreparacionMin,
    pedidoMinimoCentavos: aCentavos(r.pedidoMinimo),
    categoriaId: r.categoriaId,
    portada: urlImagen(r.portadaId),
    logo: urlImagen(r.logoId),
    tieneUbicacion: r.latitud !== null && r.longitud !== null,
  };
}

/** El router ya debe tener identificarRestaurante. */
function registrarTienda(router, prisma, { ahora, conTarjeta }) {
  router.get("/tienda", async (req, res) => {
    const [r, categorias] = await Promise.all([
      prisma.restaurante.findUnique({ where: { id: req.restaurante.id } }),
      prisma.categoria.findMany({ where: { activa: true }, orderBy: [{ orden: "asc" }, { nombre: "asc" }], select: { id: true, nombre: true } }),
    ]);
    res.json({ ok: true, tienda: presentarTienda(r, ahora(), conTarjeta), categorias });
  });

  router.patch("/tienda", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const { aceptaReglasMenu = false, ...leidos } = leerCambios(req.body, LECTORES);
    if (leidos.aceptaRecoger && !conTarjeta) throw new ErrorEntrada("Todavía no se puede: recoger en el local se paga con tarjeta, y Pedimo aún no la acepta", 409);
    const tienda = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.restaurante.findUnique({ where: { id: restauranteId } });
      const instante = ahora();
      const cambios = resolverTiempos(leidos, anterior, instante);
      if (aceptaReglasMenu && anterior.aceptaReglasMenuEn === null) cambios.aceptaReglasMenuEn = instante;
      const nuevo = { ...anterior, ...cambios };
      if (nuevo.recibePedidosApp && (nuevo.latitud === null || nuevo.longitud === null)) {
        throw new ErrorEntrada("Para aparecer en la app falta tu ubicación en el mapa. Pídela al administrador", 409);
      }
      if (cambios.recibePedidosApp && !anterior.recibePedidosApp && nuevo.aceptaReglasMenuEn === null) {
        throw new ErrorEntrada("Antes de aparecer en la app, acepta qué productos no se pueden vender. Si no ves dónde, actualiza la app", 409);
      }
      if (cambios.categoriaId) {
        const existe = await tx.categoria.findFirst({ where: { id: cambios.categoriaId, activa: true } });
        if (!existe) throw new ErrorEntrada("Esa categoría no existe", 404);
      }
      const editado = await tx.restaurante.update({ where: { id: restauranteId }, data: cambios });
      // Abrir, cerrar y pausar se hace varias veces al día: solo se audita lo demás.
      const { abierto, cerradoSinRespuestaEn, pausadoHasta, ...auditables } = cambios;
      if (Object.keys(auditables).length > 0) {
        await auditar(tx, {
          entidad: "Restaurante",
          entidadId: restauranteId,
          accion: "TIENDA",
          valorAnterior: Object.fromEntries(Object.keys(auditables).map((k) => [k, anterior[k]])),
          valorNuevo: Object.fromEntries(Object.keys(auditables).map((k) => [k, editado[k]])),
          usuario: `restaurante:${restauranteId}`,
        });
      }
      return presentarTienda(editado, instante, conTarjeta);
    });
    res.json({ ok: true, tienda });
  });

  // imagen: JPEG en base64; null la quita.
  router.put("/imagenes/:tipo", async (req, res) => {
    const campo = IMAGENES[req.params.tipo];
    if (!campo) throw new ErrorEntrada("Solo se puede cambiar la portada o el logo", 404);
    const base64 = req.body?.imagen;
    if (base64 !== null && typeof base64 !== "string") throw new ErrorEntrada("Falta la imagen");
    const restauranteId = req.restaurante.id;
    const tienda = await prisma.$transaction(async (tx) => {
      await bloquearRestaurante(tx, restauranteId);
      const anterior = await tx.restaurante.findUnique({ where: { id: restauranteId } });
      const id = base64 === null ? null : await guardarImagen(tx, base64, req.params.tipo === "logo" ? "del logo" : "de la portada");
      const editado = await tx.restaurante.update({ where: { id: restauranteId }, data: { [campo]: id } });
      await borrarSiHuerfana(tx, anterior[campo]);
      return presentarTienda(editado, ahora(), conTarjeta);
    });
    res.json({ ok: true, tienda });
  });
}

module.exports = { registrarTienda };
