// El dueño maneja aquí las cuentas de sus empleados: /api/restaurante/empleados. Un empleado no entra a estas rutas.
// Como con las altas del administrador, quien las crea envía el enlace por WhatsApp y cada quien elige su contraseña.

const { conTelefonoUnico, prepararActivacion } = require("../credenciales");
const { ErrorEntrada, leerId, leerTelefono, leerTexto } = require("../entrada");
const { auditar, bloquearRestaurante, INCLUIR_ACCESO, leerAcceso } = require("./admin/comun");

const MAX_EMPLEADOS = 10;

const presentarEmpleado = (e) => ({ id: e.id, nombre: e.nombre, ...leerAcceso(e) });

function registrarEmpleados(router, prisma, { ahora }) {
  async function buscar(tx, req) {
    const empleado = await tx.empleado.findFirst({ where: { id: leerId(req.params.id, "del empleado"), restauranteId: req.restaurante.id, bajaEn: null } });
    if (!empleado) throw new ErrorEntrada("Empleado no encontrado", 404);
    return empleado;
  }

  /** accion(tx) hace el cambio y devuelve la respuesta. Con la fila del negocio bloqueada, dos altas a la vez no pasan del máximo. */
  const enOrden = (req, accion) =>
    conTelefonoUnico(() =>
      prisma.$transaction(async (tx) => {
        await bloquearRestaurante(tx, req.restaurante.id);
        return accion(tx);
      })
    );

  router.get("/empleados", async (req, res) => {
    const empleados = await prisma.empleado.findMany({ where: { restauranteId: req.restaurante.id, bajaEn: null }, include: INCLUIR_ACCESO, orderBy: { id: "asc" } });
    res.json({ ok: true, empleados: empleados.map(presentarEmpleado) });
  });

  router.post("/empleados", async (req, res) => {
    const restauranteId = req.restaurante.id;
    const nombre = leerTexto(req.body?.nombre, "el nombre", 100);
    const telefono = leerTelefono(req.body?.telefono);
    const respuesta = await enOrden(req, async (tx) => {
      if ((await tx.empleado.count({ where: { restauranteId, bajaEn: null } })) >= MAX_EMPLEADOS) {
        throw new ErrorEntrada(`Puedes tener hasta ${MAX_EMPLEADOS} empleados`, 409);
      }
      const { id } = await tx.empleado.create({ data: { restauranteId, nombre, creadoEn: ahora() } });
      const activacion = await prepararActivacion(tx, { rol: "EMPLEADO", empleadoId: id }, telefono, ahora());
      await auditar(tx, { entidad: "Empleado", entidadId: id, accion: "ALTA", valorNuevo: { nombre, restauranteId }, usuario: req.usuario });
      return { empleado: { id, nombre }, activacion };
    });
    res.status(201).set("Cache-Control", "no-store").json({ ok: true, ...respuesta });
  });

  // Enlace nuevo: olvidó su contraseña, venció el anterior o cambió de teléfono. Cierra sus sesiones.
  router.post("/empleados/:id/activacion", async (req, res) => {
    const telefono = leerTelefono(req.body?.telefono);
    const respuesta = await enOrden(req, async (tx) => {
      const { id, nombre } = await buscar(tx, req);
      const activacion = await prepararActivacion(tx, { rol: "EMPLEADO", empleadoId: id }, telefono, ahora());
      await auditar(tx, { entidad: "Empleado", entidadId: id, accion: "ENLACE DE ACCESO GENERADO", usuario: req.usuario });
      return { empleado: { id, nombre }, activacion };
    });
    res.set("Cache-Control", "no-store").json({ ok: true, ...respuesta });
  });

  // Pierde el acceso en ese momento: con la credencial se van sus sesiones, y el teléfono queda libre.
  router.delete("/empleados/:id", async (req, res) => {
    await enOrden(req, async (tx) => {
      const { id, nombre } = await buscar(tx, req);
      await tx.credencial.deleteMany({ where: { empleadoId: id } });
      await tx.empleado.update({ where: { id }, data: { bajaEn: ahora() } });
      await auditar(tx, { entidad: "Empleado", entidadId: id, accion: "BAJA", valorAnterior: { nombre }, usuario: req.usuario });
    });
    res.json({ ok: true });
  });
}

module.exports = { registrarEmpleados, MAX_EMPLEADOS };
