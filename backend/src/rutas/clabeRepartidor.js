// Cuenta donde el repartidor recibe sus pagos: GET y POST /api/repartidor/clabe.
// Él solo vuelve a ver los últimos 4 dígitos: con su sesión abierta en otro teléfono no se lee completa.

const { leerClabe } = require("../cuentasBancarias");
const { leerTexto } = require("../entrada");

const presentar = (r) =>
  r.clabe === null ? null : { terminacion: r.clabe.slice(-4), banco: r.banco, titular: r.titularCuenta, cambiadaEn: r.clabeCambiadaEn.toISOString() };

function registrarClabe(router, prisma, { ahora }) {
  const leer = (cliente, id) => cliente.repartidor.findUnique({ where: { id } });

  router.get("/clabe", async (req, res) => {
    res.set("Cache-Control", "no-store").json({ ok: true, cuenta: presentar(await leer(prisma, req.repartidor.id)) });
  });

  router.post("/clabe", async (req, res) => {
    const id = req.repartidor.id;
    const datos = {
      clabe: leerClabe(req.body?.clabe),
      banco: leerTexto(req.body.banco, "el banco", 60),
      titularCuenta: leerTexto(req.body.titular, "el nombre del titular", 100),
    };
    const guardado = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM repartidores WHERE id = ${id} FOR UPDATE`;
      const anterior = await leer(tx, id);
      if (Object.keys(datos).every((campo) => datos[campo] === anterior[campo])) return anterior;
      const actual = await tx.repartidor.update({ where: { id }, data: { ...datos, clabeCambiadaEn: ahora() } });
      // Sin la CLABE completa: la Auditoría solo debe decir que cambió.
      await tx.auditoria.create({
        data: {
          entidad: "Repartidor",
          entidadId: String(id),
          accion: "CLABE_CAMBIADA",
          valorAnterior: anterior.clabe === null ? undefined : { terminacion: anterior.clabe.slice(-4), banco: anterior.banco },
          valorNuevo: { terminacion: datos.clabe.slice(-4), banco: datos.banco },
          usuario: `repartidor:${id}`,
        },
      });
      return actual;
    });
    res.set("Cache-Control", "no-store").json({ ok: true, cuenta: presentar(guardado) });
  });
}

module.exports = { registrarClabe };
