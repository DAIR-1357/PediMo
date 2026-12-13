// Catálogo de la app del cliente: /api/catalogo/... Público: se puede explorar sin cuenta.
// Solo muestra negocios ACTIVO, con recibePedidosApp y ubicación en el mapa (sin ella no se calcula el envío).
// Nunca expone contacto, comisión ni datos internos del negocio.

const express = require("express");
const { ErrorEntrada, leerId, leerUuid } = require("../entrada");
const { aCentavos } = require("../calculos/dinero");
const { precioVigente, resumirPromociones } = require("../calculos/promocion");
const { promocionesVigentes } = require("../promociones");
const { cargarParametros } = require("../configuracion");
const { estaAbierto, proximaApertura } = require("../horario");
const { urlImagen } = require("../imagenes");

const MINUTOS_TRASLADO = 15; // Estimado fijo para el rango "25–35 min" hasta tener la distancia real
const MAX_BUSQUEDA = 60;
const MAX_RESULTADOS = 30;
const SECCION_SIN_NOMBRE = "Menú";

const VISIBLE = { estado: "ACTIVO", recibePedidosApp: true, latitud: { not: null }, longitud: { not: null } };

function leerBusqueda(valor) {
  if (valor === undefined) return null;
  const texto = typeof valor === "string" ? valor.trim() : "";
  if (texto.length > MAX_BUSQUEDA || texto.includes("\0")) throw new ErrorEntrada("La búsqueda es muy larga");
  return texto === "" ? null : texto;
}

/** @param promociones Map de promocionesVigentes() */
function presentarNegocio(r, instante, envioDesdeCentavos, promociones) {
  const abierto = estaAbierto(r, instante);
  return {
    id: r.id,
    nombre: r.nombre,
    categoria: r.categoria ? { id: r.categoria.id, nombre: r.categoria.nombre } : null,
    portada: urlImagen(r.portadaId),
    logo: urlImagen(r.logoId),
    abierto,
    abre: abierto ? null : proximaApertura(r.horario, instante),
    tiempoMin: r.tiempoPreparacionMin + MINUTOS_TRASLADO,
    tiempoMax: r.tiempoPreparacionMin + MINUTOS_TRASLADO + 10,
    envioDesdeCentavos,
    pedidoMinimoCentavos: aCentavos(r.pedidoMinimo), // solo productos; 0: sin mínimo
    promocion: resumirPromociones(promociones.get(r.id) ?? []),
    calificacion: null, // Se llena con las calificaciones de los clientes
  };
}

/** precioCentavos es lo que paga: con promoción, precioListaCentavos trae el precio sin descuento. */
function presentarProducto(p, promociones) {
  return {
    id: p.id,
    nombre: p.nombre,
    descripcion: p.descripcion,
    ...precioVigente({ productoId: p.id, precioCentavos: aCentavos(p.precio) }, promociones),
    imagen: urlImagen(p.imagenId),
  };
}

/** Agrupa por sección respetando el orden del negocio; las secciones salen en el orden de su primer producto. */
function agruparMenu(productos, promociones = []) {
  const secciones = new Map();
  for (const p of productos) {
    const nombre = p.seccion ?? SECCION_SIN_NOMBRE;
    if (!secciones.has(nombre)) secciones.set(nombre, []);
    secciones.get(nombre).push(presentarProducto(p, promociones));
  }
  return [...secciones].map(([nombre, lista]) => ({ nombre, productos: lista }));
}

const ORDEN_PRODUCTOS = [{ orden: "asc" }, { nombre: "asc" }, { id: "asc" }];

function crearRutasCatalogo(prisma, { ahora }) {
  const router = express.Router();

  /** Envío más barato vigente: "Envío desde $20". Sin tarifas configuradas, null. */
  async function envioDesde(instante) {
    try {
      const { tramos } = await cargarParametros(prisma, instante);
      return aCentavos(tramos[0].tarifaCliente);
    } catch {
      return null;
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
    const instante = ahora();
    const negocios = await prisma.restaurante.findMany({
      where: {
        ...VISIBLE,
        ...(categoriaId ? { categoriaId } : {}),
        ...(q ? { nombre: { contains: q, mode: "insensitive" } } : {}),
      },
      include: { categoria: true },
    });
    const [envio, promociones] = await Promise.all([envioDesde(instante), promocionesVigentes(prisma, negocios.map((r) => r.id), instante)]);
    res.json({ ok: true, negocios: ordenar(negocios.map((r) => presentarNegocio(r, instante, envio, promociones))) });
  });

  router.get("/negocios/:id", async (req, res) => {
    const id = leerId(req.params.id, "del negocio");
    const instante = ahora();
    const r = await prisma.restaurante.findFirst({
      where: { id, ...VISIBLE },
      include: { categoria: true, productos: { where: { activo: true }, orderBy: ORDEN_PRODUCTOS } },
    });
    if (!r) throw new ErrorEntrada("Este negocio no está disponible", 404);
    const promociones = await promocionesVigentes(prisma, [r.id], instante);
    res.json({
      ok: true,
      negocio: {
        ...presentarNegocio(r, instante, await envioDesde(instante), promociones),
        direccion: r.direccion,
        horario: r.horario,
        secciones: agruparMenu(r.productos, promociones.get(r.id)),
      },
    });
  });

  router.get("/buscar", async (req, res) => {
    const q = leerBusqueda(req.query.q);
    if (!q) return res.json({ ok: true, negocios: [], productos: [] });
    const instante = ahora();
    const coincide = { contains: q, mode: "insensitive" };
    const [negocios, productos, envio] = await Promise.all([
      prisma.restaurante.findMany({ where: { ...VISIBLE, nombre: coincide }, include: { categoria: true }, take: MAX_RESULTADOS }),
      prisma.productoMenu.findMany({
        where: { activo: true, restaurante: VISIBLE, OR: [{ nombre: coincide }, { descripcion: coincide }] },
        include: { restaurante: { select: { id: true, nombre: true, abierto: true, horario: true } } },
        orderBy: ORDEN_PRODUCTOS,
        take: MAX_RESULTADOS,
      }),
      envioDesde(instante),
    ]);
    const ids = new Set([...negocios.map((r) => r.id), ...productos.map((p) => p.restauranteId)]);
    const promociones = await promocionesVigentes(prisma, [...ids], instante);
    res.json({
      ok: true,
      negocios: ordenar(negocios.map((r) => presentarNegocio(r, instante, envio, promociones))),
      productos: productos.map((p) => ({
        ...presentarProducto(p, promociones.get(p.restauranteId) ?? []),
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
