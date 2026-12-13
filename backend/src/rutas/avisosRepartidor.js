// Teléfono que recibe los avisos de pedido nuevo: POST /api/repartidor/push con { token }.

const { ErrorEntrada } = require("../entrada");
const { exigirApp } = require("../middleware/exigirApp");
const { leerToken } = require("../middleware/leerSesion");
const { resumirToken } = require("../sesiones");

const LARGO_MAXIMO = 4096;

function registrarAvisos(router, prisma) {
  // Siempre solo desde la app, aunque la web también pueda tomar pedidos.
  router.post("/push", exigirApp(true), async (req, res) => {
    const tokenPush = req.body?.token;
    if (typeof tokenPush !== "string" || !/^[\w:.-]+$/.test(tokenPush) || tokenPush.length > LARGO_MAXIMO) {
      throw new ErrorEntrada("Se espera { token } con el identificador del teléfono");
    }
    const tokenHash = resumirToken(leerToken(req));
    // Un teléfono avisa a una sola sesión: la última que lo registró.
    await prisma.$transaction([
      prisma.sesion.updateMany({ where: { tokenPush, tokenHash: { not: tokenHash } }, data: { tokenPush: null } }),
      prisma.sesion.updateMany({ where: { tokenHash }, data: { tokenPush } }),
    ]);
    res.json({ ok: true });
  });
}

module.exports = { registrarAvisos };
