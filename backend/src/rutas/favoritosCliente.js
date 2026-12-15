// Negocios que el cliente marcó con el corazón: /api/cliente/cuenta/favoritos. Solo da sus ids: la app ya tiene el catálogo.

const { ErrorEntrada, leerId } = require("../entrada");
const { VISIBLE } = require("./catalogo");

function registrarFavoritos(router, prisma) {
  const listar = async (clienteId) =>
    (await prisma.favoritoCliente.findMany({ where: { clienteId }, select: { restauranteId: true }, orderBy: [{ creadoEn: "desc" }, { restauranteId: "asc" }] })).map((f) => f.restauranteId);

  router.get("/favoritos", async (req, res) => {
    res.json({ ok: true, favoritos: await listar(req.cliente.id) });
  });

  router.put("/favoritos/:id", async (req, res) => {
    const llave = { clienteId: req.cliente.id, restauranteId: leerId(req.params.id, "del negocio") };
    const negocio = await prisma.restaurante.findFirst({ where: { id: llave.restauranteId, ...VISIBLE }, select: { id: true } });
    if (!negocio) throw new ErrorEntrada("Este negocio no está disponible", 404);
    await prisma.favoritoCliente.createMany({ data: [llave], skipDuplicates: true }); // un doble toque no falla
    res.json({ ok: true, favoritos: await listar(llave.clienteId) });
  });

  router.delete("/favoritos/:id", async (req, res) => {
    const clienteId = req.cliente.id;
    await prisma.favoritoCliente.deleteMany({ where: { clienteId, restauranteId: leerId(req.params.id, "del negocio") } });
    res.json({ ok: true, favoritos: await listar(clienteId) });
  });
}

module.exports = { registrarFavoritos };
