// Los pedidos nuevos solo se ven y se toman desde la app instalada. Va después de identificarRepartidor.

const ERROR_SOLO_APP = "Para ver y tomar pedidos nuevos usa la app de Pedimo";

/** @param soloApp false: la web también puede (PEDIMO_SOLO_APP) */
function exigirApp(soloApp) {
  return (req, res, next) => {
    if (soloApp && req.origenSesion !== "APP") return res.status(403).json({ ok: false, error: ERROR_SOLO_APP });
    next();
  };
}

module.exports = { ERROR_SOLO_APP, exigirApp };
