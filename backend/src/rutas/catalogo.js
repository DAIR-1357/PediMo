// Catálogo de la app del cliente: /api/catalogo/... Público: se puede explorar sin cuenta.
// Solo muestra negocios ACTIVO, con recibePedidosApp y ubicación en el mapa (sin ella no se calcula el envío).
// Nunca expone contacto, comisión ni datos internos del negocio.

const express = require("express");
const { ErrorEntrada, leerId, leerUuid } = require("../entrada");
const { aCentavos } = require("../calculos/dinero");
const { precioVigente, resumirPromociones } = require("../calculos/promocion");
const { promocionesVigentes } = require("../promociones");
const { promediosPublicos } = require("../calificaciones");
const { INCLUIR_GRUPOS, presentarGrupos } = require("../opciones");
const { cargarParametros } = require("../configuracion");
const { estaAbierto, horasParaProgramar, proximaApertura } = require("../horario");
const { crearLimiteIp } = require("../limiteIp");
const { MINUTOS_TRASLADO } = require("../limites");
const { urlImagen } = require("../imagenes");
const { buscarEn } = require("../busqueda");
const { fueraDeHorario, quedanPocos } = require("../existencias");
const { productosVisibles } = require("../productosApp");

const MAX_BUSQUEDA = 60;
const MAX_RESULTADOS = 30;
const SECCION_SIN_NOMBRE = "Menú";

/** Para src/busqueda.js: por nombre o por categoría ("farmacia"). */
const negocioBuscable = (r) => ({ nombre: r.nombre, otros: [r.categoria?.nombre ?? null], negocio: r });

const VISIBLE = { estado: "ACTIVO", recibePedidosApp: true, latitud: { not: null }, longitud: { not: null } };

function leerBusqueda(valor) {
  if (valor === undefined) return null;
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (texto.length > MAX_BUSQUEDA || texto.includes("\0")) throw new ErrorEntrada("La búsqueda es muy larga");
  return texto === "" ? null : texto;
}

/**
 * @param promociones Map de promocionesVigentes()
 * @param promedios Map de promediosPublicos()
 * @param conTarjeta si Pedimo cobra con tarjeta: sin ella no se ofrece recoger
 */
function presentarNegocio(r, instante, { envio, promociones, promedios, conTarjeta }) {
  const abierto = estaAbierto(r, instante);
  return {
    id: r.id,
    nombre: r.nombre,
    categoria: r.categoria ? { id: r.categoria.id, nombre: r.categoria.nombre } : null,
    portada: urlImagen(r.portadaId),
    logo: urlImagen(r.logoId),
    abierto,
    abre: abierto ? null : proximaApertura(r, instante),
    programable: horasParaProgramar(r, instante).length > 0, // para más tarde, hoy mismo; también cerrado
    tiempoMin: r.tiempoPreparacionMin + MINUTOS_TRASLADO,
    tiempoMax: r.tiempoPreparacionMin + MINUTOS_TRASLADO + 10,
    envioDesdeCentavos: envio,
    recoger: r.aceptaRecoger && conTarjeta, // el cliente puede pasar por su pedido
    pedidoMinimoCentavos: aCentavos(r.pedidoMinimo), // solo productos; 0: sin mínimo
    promocion: resumirPromociones(promociones.get(r.id) ?? []),
    calificacion: promedios.get(r.id) ?? null, // { promedio, cantidad }; null mientras tenga pocas
  };
}

/**
 * precioCentavos es lo que paga: con promoción, precioListaCentavos trae el precio sin descuento.
 * @param cuando { instante, horas }: ahora, y las horas de hoy para las que el negocio acepta pedidos programados
 */
function presentarProducto(p, promociones, { instante, horas }) {
  return {
    id: p.id,
    nombre: p.nombre,
    descripcion: p.descripcion,
    ...precioVigente({ productoId: p.id, precioCentavos: aCentavos(p.precio) }, promociones),
    imagen: urlImagen(p.imagenId),
    esAlcohol: p.esAlcohol === true, // solo para mayores de edad
    quedan: quedanPocos(p), // null: hay suficientes
    fueraDeHorario: fueraDeHorario(p, instante, horas), // null: se vende ahora
  };
}

/** Agrupa por sección respetando el orden del negocio; las secciones salen en el orden de su primer producto. */
function agruparMenu(productos, promociones = [], cuando) {
  const secciones = new Map();
  for (const p of productos) {
    const nombre = p.seccion ?? SECCION_SIN_NOMBRE;
    if (!secciones.has(nombre)) secciones.set(nombre, []);
    secciones.get(nombre).push({ ...presentarProducto(p, promociones, cuando), grupos: presentarGrupos(p) });
  }
  return [...secciones].map(([nombre, lista]) => ({ nombre, productos: lista }));
}

const ORDEN_PRODUCTOS = [{ orden: "asc" }, { nombre: "asc" }, { id: "asc" }];

/** @param limiteBusqueda búsquedas por IP (src/limiteIp.js): cada una compara todo el catálogo */
function crearRutasCatalogo(prisma, { ahora, conTarjeta = false, limiteBusqueda }) {
  const router = express.Router();
  const busquedas = crearLimiteIp({ ...limiteBusqueda, ahora });

  /** envio: el más barato vigente ("Envío desde $20"); sin tarifas configuradas, null. visibles: filtro de los productos que se muestran. */
  async function leerReglas(instante) {
    try {
      const parametros = await cargarParametros(prisma, instante);
      return { envio: aCentavos(parametros.tramos[0].tarifaCliente), visibles: productosVisibles(parametros) };
    } catch {
      return { envio: null, visibles: productosVisibles({ ventaAlcohol: false }) };
    }
  }

  /** Abiertos primero; dentro de cada grupo, por nombre. */
  function ordenar(lista) {
    return lista.sort((a, b) => Number(b.abierto) - Number(a.abierto) || a.nombre.localeCompare(b.nombre, "es"));
  }

  router.get("/categorias", async (req, res) => {
    const categorias = await prisma.categoria.findMany({
      where: { activa: true, restaurantes: { some: VISIBLE } },
      orderBy: [{ orden: "asc" }, { nombre: "asc" }],
      select: { id: true, nombre: true, icono: true },
    });
    res.json({ ok: true, categorias });
  });

  router.get("/negocios", async (req, res) => {
    const categoriaId = req.query.categoria === undefined ? null : leerId(String(req.query.categoria), "de la categoría");
    const q = leerBusqueda(req.query.q);
    if (q) busquedas.contar(req.ip);
    const instante = ahora();
    const visibles = await prisma.restaurante.findMany({ where: { ...VISIBLE, ...(categoriaId ? { categoriaId } : {}) }, include: { categoria: true } });
    const negocios = q ? buscarEn(q, visibles.map(negocioBuscable))[0].map((e) => e.negocio) : visibles;
    const ids = negocios.map((r) => r.id);
    const [{ envio }, promociones, promedios] = await Promise.all([
      leerReglas(instante), promocionesVigentes(prisma, ids, instante), promediosPublicos(prisma, ids),
    ]);
    res.json({ ok: true, negocios: ordenar(negocios.map((r) => presentarNegocio(r, instante, { envio, promociones, promedios, conTarjeta }))) });
  });

  router.get("/negocios/:id", async (req, res) => {
    const id = leerId(req.params.id, "del negocio");
    const instante = ahora();
    const { envio, visibles } = await leerReglas(instante);
    const r = await prisma.restaurante.findFirst({
      where: { id, ...VISIBLE },
      include: { categoria: true, productos: { where: visibles, orderBy: ORDEN_PRODUCTOS, include: INCLUIR_GRUPOS } },
    });
    if (!r) throw new ErrorEntrada("Este negocio no está disponible", 404);
    const [promociones, promedios] = await Promise.all([promocionesVigentes(prisma, [r.id], instante), promediosPublicos(prisma, [r.id])]);
    res.json({
      ok: true,
      negocio: {
        ...presentarNegocio(r, instante, { envio, promociones, promedios, conTarjeta }),
        direccion: r.direccion,
        horario: r.horario,
        secciones: agruparMenu(r.productos, promociones.get(r.id), { instante, horas: horasParaProgramar(r, instante) }),
      },
    });
  });

  router.get("/buscar", async (req, res) => {
    const q = leerBusqueda(req.query.q);
    if (!q) return res.json({ ok: true, negocios: [], productos: [] });
    busquedas.contar(req.ip);
    const instante = ahora();
    const { envio, visibles: productosEnApp } = await leerReglas(instante);
    const [visibles, menu] = await Promise.all([
      prisma.restaurante.findMany({ where: VISIBLE, include: { categoria: true } }),
      prisma.productoMenu.findMany({ where: { ...productosEnApp, restaurante: VISIBLE }, select: { id: true, nombre: true, descripcion: true }, orderBy: ORDEN_PRODUCTOS }),
    ]);
    const [porNegocio, porProducto] = buscarEn(q, visibles.map(negocioBuscable), menu.map((p) => ({ id: p.id, nombre: p.nombre, otros: [p.descripcion] })));
    const negocios = porNegocio.slice(0, MAX_RESULTADOS).map((e) => e.negocio);
    const idsProductos = porProducto.slice(0, MAX_RESULTADOS).map((e) => e.id);
    const completos = new Map(
      (await prisma.productoMenu.findMany({
        where: { id: { in: idsProductos } },
        include: { restaurante: { select: { id: true, nombre: true, abierto: true, horario: true, fechasEspeciales: true, pausadoHasta: true, tiempoPreparacionMin: true } } },
      })).map((p) => [p.id, p])
    );
    const productos = idsProductos.map((id) => completos.get(id)).filter(Boolean); // uno pudo borrarse entre las dos consultas
    const ids = new Set([...negocios.map((r) => r.id), ...productos.map((p) => p.restauranteId)]);
    const [promociones, promedios] = await Promise.all([
      promocionesVigentes(prisma, [...ids], instante), promediosPublicos(prisma, negocios.map((r) => r.id)),
    ]);
    res.json({
      ok: true,
      // Abiertos primero; dentro de cada grupo, el que más se parece a lo buscado.
      negocios: negocios
        .map((r) => presentarNegocio(r, instante, { envio, promociones, promedios, conTarjeta }))
        .sort((a, b) => Number(b.abierto) - Number(a.abierto)),
      productos: productos.map((p) => ({
        ...presentarProducto(p, promociones.get(p.restauranteId) ?? [], { instante, horas: horasParaProgramar(p.restaurante, instante) }),
        negocio: { id: p.restaurante.id, nombre: p.restaurante.nombre, abierto: estaAbierto(p.restaurante, instante) },
      })),
    });
  });

  // El id es un uuid nuevo en cada cambio: la imagen de un id nunca cambia y se puede guardar en caché.
  router.get("/imagenes/:id", async (req, res) => {
    let id;
    try {
      id = leerUuid(req.params.id);
    } catch {
      throw new ErrorEntrada("Imagen no encontrada", 404);
    }
    const imagen = await prisma.imagen.findUnique({ where: { id } });
    if (!imagen) throw new ErrorEntrada("Imagen no encontrada", 404);
    res.set({ "Content-Type": imagen.tipoMime, "Cache-Control": "public, max-age=31536000, immutable" });
    res.send(Buffer.from(imagen.contenido));
  });

  router.use((error, req, res, next) => {
    if (error instanceof ErrorEntrada) return res.status(error.status).json({ ok: false, error: error.message });
    next(error);
  });

  return router;
}

module.exports = { crearRutasCatalogo, agruparMenu, VISIBLE };
