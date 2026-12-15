// Eliminar la cuenta de un repartidor o de un negocio. La piden ellos, con su contraseña o con Google, pueden arrepentirse, y el
// administrador la cierra cuando ya no hay pedidos ni dinero pendiente. Cerrada no se puede reactivar.

const { aPesos } = require("./calculos/dinero");
const { bloquearCredencial, confirmarIdentidad, formasDeEntrar } = require("./credenciales");
const { COBRABLES, montosGuardados } = require("./cortes");
const { leerCuenta } = require("./cuentaRepartidor");
const { ELIMINADA, TERMINADOS, TRANSACCION, borrarCredenciales, borrarMensajesContacto, crearOcultador, limpiarAuditoria, ocultarTextos } = require("./eliminarCuenta");
const { ErrorEntrada, leerId } = require("./entrada");
const { borrarSiHuerfana } = require("./imagenes");
const { auditar, bloquearRepartidor, bloquearRestaurante, exigirNoEliminada } = require("./rutas/admin/comun");

const CAMPOS_REPARTIDOR = [
  "nombre", "telefono", "placas", "licenciaVence", "seguroVence", "fechaNacimiento", "clabe", "banco", "titularCuenta",
  "vehiculoMarca", "vehiculoModelo", "vehiculoColor", "marca", "modelo", "color",
];
const CAMPOS_NEGOCIO = ["contacto", "direccion", "latitud", "longitud", "ubicacion"];

const cuenta = async (texto, promesa) => ((await promesa) > 0 ? [texto] : []);

/** @returns { pendientes, avisos } pendientes impiden cerrarla */
async function revisarRepartidor(cliente, repartidorId, ahora) {
  const { pendienteCentavos } = (await leerCuenta(cliente, repartidorId, ahora)).cuenta;
  return {
    pendientes: [
      ...(await cuenta("Lleva un pedido", cliente.pedido.count({ where: { repartidorId, estado: { notIn: TERMINADOS } } }))),
      ...(await cuenta("Tiene un pedido con tarjeta por resolver", cliente.pedido.count({ where: { repartidorId, porResolver: true } }))),
      ...(pendienteCentavos > 0 ? [`Debe $${aPesos(pendienteCentavos)}`] : []),
      ...(pendienteCentavos < 0 ? [`Pedimo le debe $${aPesos(-pendienteCentavos)}`] : []),
      ...(await cuenta("Tiene un comprobante de pago en revisión", cliente.depositoRepartidor.count({ where: { repartidorId, estado: "PENDIENTE" } }))),
      ...(await cuenta("Tiene una ficha de pago vigente", cliente.cobroDeuda.count({ where: { repartidorId, pagadoEn: null, venceEn: { gt: ahora } } }))),
      ...(await cuenta("Tiene un reporte sin resolver", cliente.reporteSoporte.count({ where: { repartidorId, estado: "ABIERTO" } }))),
    ],
    avisos: [],
  };
}

async function revisarNegocio(cliente, restauranteId) {
  const suyo = { pedido: { restauranteId } };
  const ultimo = await cliente.corte.findFirst({ where: { restauranteId }, orderBy: { periodoInicio: "desc" } });
  const aFavor = ultimo ? montosGuardados(ultimo).saldoAFavorCentavos : 0;
  return {
    pendientes: [
      ...(await cuenta("Tiene pedidos en curso", cliente.pedido.count({ where: { restauranteId, estado: { notIn: TERMINADOS } } }))),
      ...(await cuenta("Tiene un pedido con tarjeta por resolver", cliente.pedido.count({ where: { restauranteId, porResolver: true } }))),
      ...(await cuenta("Tiene pedidos que todavía no entran a un corte", cliente.pedido.count({ where: { restauranteId, corteId: null, porResolver: false, ...COBRABLES } }))),
      ...(await cuenta("Tiene un corte sin pagar", cliente.corte.count({ where: { restauranteId, estado: "PENDIENTE" } }))),
      ...(await cuenta("Tiene un reclamo sin resolver o sin descontar", cliente.reclamo.count({ where: { ...suyo, OR: [{ estado: "ABIERTO" }, { estado: "APROBADO", corteId: null }] } }))),
      ...(await cuenta("Tiene un reembolso por cobrarle", cliente.reembolso.count({ where: { ...suyo, responsable: "NEGOCIO", corteId: null } }))),
      ...(await cuenta("Tiene una factura por entregar", cliente.factura.count({ where: { restauranteId, estado: "SOLICITADA" } }))),
      ...(await cuenta("Tiene un reporte sin resolver", cliente.reporteSoporte.count({ where: { restauranteId, estado: "ABIERTO" } }))),
    ],
    avisos: aFavor > 0 ? [`Tiene $${aPesos(aFavor)} a favor por reclamos: págaselos antes de cerrar`] : [],
  };
}

/** Borra la cuenta de acceso y las solicitudes con las que entró. @param dueno { repartidorId } o { restauranteId } */
async function borrarAcceso(tx, dueno) {
  const credencial = await tx.credencial.findFirst({ where: dueno, select: { id: true, telefonoAcceso: true, correo: true } });
  if (credencial) await bloquearCredencial(tx, credencial.id);
  const solicitudes = { OR: [dueno, ...(credencial ? [{ credencialId: credencial.id }] : [])] };
  const textos = await tx.solicitud.findMany({ where: solicitudes, select: { id: true, nombre: true, telefono: true, contacto: true } });
  await borrarMensajesContacto(tx, [credencial?.telefonoAcceso, credencial?.correo, ...textos.map((s) => s.telefono)]);
  await tx.solicitud.deleteMany({ where: solicitudes }); // con sus fotos
  await borrarCredenciales(tx, dueno);
  return textos;
}

async function limpiarReportes(tx, dueno, ocultar) {
  const reportes = await tx.reporteSoporte.findMany({ where: dueno, select: { id: true } });
  await tx.reporteSoporte.updateMany({ where: dueno, data: { descripcion: ELIMINADA, respuesta: ELIMINADA, latitud: null, longitud: null } });
  await limpiarAuditoria(tx, "ReporteSoporte", reportes.map((r) => r.id), ["descripcion", "respuesta", "latitud", "longitud"], ocultar);
}

async function cerrarRepartidor(tx, r, ahora) {
  const repartidorId = r.id;
  const solicitudes = await borrarAcceso(tx, { repartidorId });
  const ocultar = crearOcultador([r.nombre, r.telefono, r.clabe, r.titularCuenta, r.placas, ...solicitudes.flatMap((s) => [s.nombre, s.telefono])]);
  await tx.foto.deleteMany({ where: { OR: [{ repartidorId }, { deposito: { repartidorId } }] } });
  await tx.revisionRepartidor.deleteMany({ where: { repartidorId } }); // con sus fotos
  await tx.mensajeChat.deleteMany({ where: { repartidorId } });
  await limpiarReportes(tx, { repartidorId }, ocultar);
  const suyos = await tx.pedido.findMany({ where: { repartidorId, motivoCancelacion: { not: null } }, select: { id: true, motivoCancelacion: true } });
  await ocultarTextos(tx.pedido, suyos, ["motivoCancelacion"], ocultar);
  await limpiarAuditoria(tx, "Repartidor", [repartidorId], CAMPOS_REPARTIDOR, ocultar);
  await limpiarAuditoria(tx, "Solicitud", solicitudes.map((s) => s.id), [], ocultar);
  await tx.repartidor.update({
    where: { id: repartidorId },
    data: {
      nombre: ELIMINADA, telefono: "", estado: "BAJA", eliminadaEn: ahora,
      // Suspendido: su huella se queda, para que no vuelva con otra cuenta. Solo sirve para comparar (src/ine.js).
      ...(r.estado === "SUSPENDIDO" ? {} : { ineHash: `eliminado:${repartidorId}` }),
      ineUltimos4: "", fechaNacimiento: null, placas: null, licenciaVence: null, seguroVence: null, licenciaAvisadaEn: null, seguroAvisadoEn: null,
      vehiculoMarca: null, vehiculoModelo: null, vehiculoColor: null, clabe: null, banco: null, titularCuenta: null, clabeCambiadaEn: null,
      codigoInvitacion: null, perfilPendiente: false, disponibleHasta: null, aceptaAutomatico: false,
    },
  });
}

/** El nombre del negocio se queda: lo llevan los pedidos de sus clientes y las facturas de sus cortes. */
async function cerrarNegocio(tx, r, ahora) {
  const restauranteId = r.id;
  const solicitudes = await borrarAcceso(tx, { restauranteId });
  const empleados = await tx.empleado.findMany({ where: { restauranteId }, select: { id: true, nombre: true } });
  const deEmpleados = empleados.map((e) => e.id);
  const ocultar = crearOcultador([r.contacto, ...empleados.map((e) => e.nombre), ...solicitudes.flatMap((s) => [s.telefono, s.contacto])]);
  await borrarCredenciales(tx, { empleadoId: { in: deEmpleados } });
  // La fila queda: en Auditoria dice quién hizo cada cambio.
  await tx.empleado.updateMany({ where: { restauranteId }, data: { nombre: ELIMINADA, bajaEn: ahora } });
  await tx.foto.deleteMany({ where: { restauranteId } });
  await tx.datosFiscales.deleteMany({ where: { restauranteId } }); // las facturas hechas llevan su copia
  await limpiarReportes(tx, { restauranteId }, ocultar);
  await limpiarAuditoria(tx, "Restaurante", [restauranteId], CAMPOS_NEGOCIO, ocultar);
  await limpiarAuditoria(tx, "Empleado", deEmpleados, ["nombre", "telefono"], ocultar);
  await limpiarAuditoria(tx, "Solicitud", solicitudes.map((s) => s.id), [], ocultar);
  const conFoto = await tx.productoMenu.findMany({ where: { restauranteId, imagenId: { not: null } }, select: { imagenId: true } });
  await tx.productoMenu.updateMany({ where: { restauranteId }, data: { imagenId: null, activo: false } });
  await tx.restaurante.update({
    where: { id: restauranteId },
    data: {
      contacto: ELIMINADA, direccion: ELIMINADA, latitud: null, longitud: null, portadaId: null, logoId: null,
      estado: "BAJA", abierto: false, recibePedidosApp: false, eliminadaEn: ahora,
    },
  });
  for (const id of new Set([r.portadaId, r.logoId, ...conFoto.map((p) => p.imagenId)])) await borrarSiHuerfana(tx, id);
}

const TIPOS = {
  repartidores: {
    modelo: "repartidor", entidad: "Repartidor", de: "del repartidor", rol: "REPARTIDOR", dueno: (id) => ({ repartidorId: id }),
    bloquear: bloquearRepartidor, revisar: revisarRepartidor, cerrar: cerrarRepartidor, contacto: (r) => r.telefono,
  },
  restaurantes: {
    modelo: "restaurante", entidad: "Restaurante", de: "del negocio", rol: "RESTAURANTE", dueno: (id) => ({ restauranteId: id }),
    bloquear: bloquearRestaurante, revisar: revisarNegocio, cerrar: cerrarNegocio, contacto: (r) => r.credencial?.telefonoAcceso ?? r.contacto,
  },
};

/** El dueño la pide, la consulta o se arrepiente: /eliminacion. @param recurso "repartidores" o "restaurantes" @param leerDuenoId (req) => id */
function registrarSolicitudEliminacion(router, prisma, { ahora, google = null, recurso, leerDuenoId }) {
  const { modelo, entidad, rol, dueno, bloquear } = TIPOS[recurso];
  const presentar = ({ eliminacionSolicitadaEn }) => ({ ok: true, solicitadaEn: eliminacionSolicitadaEn?.toISOString() ?? null });

  router.get("/eliminacion", async (req, res) => {
    const id = leerDuenoId(req);
    const { conContrasena, conGoogle } = await formasDeEntrar(prisma, { rol, ...dueno(id) }); // con qué puede confirmar
    res.json({ ...presentar(await prisma[modelo].findUnique({ where: { id }, select: { eliminacionSolicitadaEn: true } })), conContrasena, conGoogle });
  });

  async function cambiar(id, eliminacionSolicitadaEn, accion) {
    return prisma.$transaction(async (tx) => {
      const actual = await bloquear(tx, id);
      exigirNoEliminada(actual);
      if ((actual.eliminacionSolicitadaEn === null) === (eliminacionSolicitadaEn === null)) return actual; // repetirlo no cambia nada
      const cambiado = await tx[modelo].update({ where: { id }, data: { eliminacionSolicitadaEn } });
      await auditar(tx, { entidad, entidadId: id, accion, usuario: `${rol.toLowerCase()}:${id}` });
      return cambiado;
    });
  }

  router.post("/eliminacion", async (req, res) => {
    const id = leerDuenoId(req);
    await confirmarIdentidad(prisma, google, { rol, ...dueno(id) }, req.body ?? {}, ahora());
    res.json(presentar(await cambiar(id, ahora(), "ELIMINACION SOLICITADA")));
  });

  router.delete("/eliminacion", async (req, res) => {
    res.json(presentar(await cambiar(leerDuenoId(req), null, "ELIMINACION RETIRADA")));
  });
}

/** Panel: cuentas que pidieron eliminarse, qué falta y cerrarlas. */
function registrarCierresAdmin(router, prisma, { ahora }) {
  router.get("/eliminaciones", async (req, res) => {
    const cuentas = [];
    for (const [recurso, { modelo, revisar, contacto }] of Object.entries(TIPOS)) {
      const filas = await prisma[modelo].findMany({
        where: { eliminacionSolicitadaEn: { not: null }, eliminadaEn: null },
        include: { credencial: { select: { telefonoAcceso: true } } },
        orderBy: { eliminacionSolicitadaEn: "asc" },
      });
      for (const r of filas) {
        cuentas.push({ recurso, id: r.id, nombre: r.nombre, contacto: contacto(r), solicitadaEn: r.eliminacionSolicitadaEn.toISOString(), ...(await revisar(prisma, r.id, ahora())) });
      }
    }
    res.json({ ok: true, cuentas });
  });

  for (const [recurso, { entidad, de, bloquear, revisar, cerrar }] of Object.entries(TIPOS)) {
    router.post(`/eliminaciones/${recurso}/:id/cerrar`, async (req, res) => {
      const id = leerId(req.params.id, de);
      await prisma.$transaction(async (tx) => {
        const actual = await bloquear(tx, id);
        if (actual.eliminadaEn !== null) return; // repetirlo no es un error
        if (actual.eliminacionSolicitadaEn === null) throw new ErrorEntrada("No ha pedido eliminar su cuenta, o ya se arrepintió", 409);
        const { pendientes } = await revisar(tx, id, ahora());
        if (pendientes.length > 0) throw new ErrorEntrada(`Todavía no se puede cerrar. ${pendientes.join(". ")}`, 409);
        await cerrar(tx, actual, ahora());
        await auditar(tx, { entidad, entidadId: id, accion: "CUENTA ELIMINADA" });
      }, TRANSACCION);
      res.json({ ok: true });
    });
  }
}

module.exports = { registrarSolicitudEliminacion, registrarCierresAdmin };
