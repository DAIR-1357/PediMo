// Opciones que el cliente elige de un producto ("Tamaño", "Extras"). Funciones puras, en centavos enteros.
// Las promociones rebajan solo el precio del producto: los extras se cobran completos.

/** La elección no cumple un grupo o incluye algo que el negocio ya quitó. El mensaje es para el cliente. */
class ErrorOpciones extends Error {
  constructor(mensaje) {
    super(mensaje);
    this.name = "ErrorOpciones";
  }
}

function validarCentavos(valor, nombre) {
  if (!Number.isSafeInteger(valor) || valor < 0) throw new TypeError(`${nombre} debe ser un entero de centavos no negativo (recibido: ${valor})`);
}

/**
 * Revisa lo elegido contra los grupos vigentes del producto.
 * @param grupos [{ nombre, minimo, maximo, opciones: [{ id, nombre, precioExtraCentavos }] }] solo los activos
 * @param {number[]} opcionIds sin repetidos
 * @returns {{ opciones: Array<{opcionId:number, grupo:string, nombre:string, precioExtraCentavos:number}>, extraCentavos: number }}
 *   en el orden del negocio
 * @throws {ErrorOpciones}
 */
function elegirOpciones({ producto, grupos, opcionIds }) {
  const elegidas = new Set(opcionIds);
  const opciones = grupos.flatMap((g) => {
    const delGrupo = g.opciones.filter((o) => elegidas.has(o.id));
    if (delGrupo.length < g.minimo) {
      throw new ErrorOpciones(`Elige ${g.minimo === 1 ? "una opción" : `${g.minimo} opciones`} de ${g.nombre} en ${producto}`);
    }
    if (delGrupo.length > g.maximo) throw new ErrorOpciones(`En ${g.nombre} de ${producto} puedes elegir máximo ${g.maximo}`);
    return delGrupo.map((o) => ({ opcionId: o.id, grupo: g.nombre, nombre: o.nombre, precioExtraCentavos: o.precioExtraCentavos }));
  });
  if (opciones.length !== elegidas.size) throw new ErrorOpciones(`Una opción de ${producto} ya no está disponible. Quítalo y vuelve a agregarlo`);
  const extraCentavos = opciones.reduce((total, o) => {
    validarCentavos(o.precioExtraCentavos, "El precio extra");
    return total + o.precioExtraCentavos;
  }, 0);
  return { opciones, extraCentavos };
}

/** Suma los extras al precio de una unidad. @param precio lo que devuelve precioVigente() (promocion.js) */
function sumarExtras({ precioCentavos, precioListaCentavos }, extraCentavos) {
  validarCentavos(precioCentavos, "El precio");
  validarCentavos(extraCentavos, "El precio extra");
  return {
    precioCentavos: precioCentavos + extraCentavos,
    precioListaCentavos: precioListaCentavos === null ? null : precioListaCentavos + extraCentavos,
  };
}

module.exports = { ErrorOpciones, elegirOpciones, sumarExtras };
