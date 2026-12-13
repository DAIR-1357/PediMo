const { test } = require("node:test");
const assert = require("node:assert/strict");
const { capitalDelPedido, capitalDisponible, razonSinEfectivo } = require("../../src/calculos/capital");

const efectivo = (montoComidaCentavos) => ({ montoComidaCentavos, metodoPago: "EFECTIVO", pagadoAnticipado: false });

test("capital: con $500 y el pedido de $300 del ejemplo le quedan $200", () => {
  assert.equal(capitalDisponible(50000, [efectivo(30000)]), 20000);
  assert.equal(capitalDisponible(50000, []), 50000);
});

test("capital: tarjeta y pago anticipado no lo usan; nunca queda negativo", () => {
  assert.equal(capitalDelPedido({ ...efectivo(30000), metodoPago: "TARJETA" }), 0);
  assert.equal(capitalDelPedido({ ...efectivo(30000), pagadoAnticipado: true }), 0);
  assert.equal(capitalDisponible(20000, [efectivo(30000)]), 0);
  assert.throws(() => capitalDisponible(200.5, []), TypeError);
});

test("cliente nuevo: el tope exacto pasa, un centavo más no, y con 2 entregados ya no aplica", () => {
  const base = { montoComidaCentavos: 30000, entregados: 0, efectivoEnCurso: 0, pedidosParaConfianza: 2, topeEfectivoNuevoCentavos: 30000, capitalMayorCentavos: 50000 };
  const razon = (cambios) => razonSinEfectivo({ ...base, ...cambios });
  assert.equal(razon({}), null);
  assert.equal(razon({ montoComidaCentavos: 30001 }), "TOPE");
  assert.equal(razon({ montoComidaCentavos: 30001, entregados: 1 }), "TOPE");
  assert.equal(razon({ montoComidaCentavos: 30001, entregados: 2 }), null);
  assert.equal(razon({ efectivoEnCurso: 1 }), "EN_CURSO");
  assert.equal(razon({ efectivoEnCurso: 1, entregados: 2 }), null);
  assert.equal(razon({ montoComidaCentavos: 30001, pedidosParaConfianza: 0 }), null, "en 0, nadie es nuevo");
});

test("capital mayor: limita a todos, también a los clientes de confianza; sin repartidores no limita", () => {
  const base = { entregados: 9, efectivoEnCurso: 0, pedidosParaConfianza: 2, topeEfectivoNuevoCentavos: 30000 };
  assert.equal(razonSinEfectivo({ ...base, montoComidaCentavos: 50001, capitalMayorCentavos: 50000 }), "CAPITAL");
  assert.equal(razonSinEfectivo({ ...base, montoComidaCentavos: 50000, capitalMayorCentavos: 50000 }), null);
  assert.equal(razonSinEfectivo({ ...base, montoComidaCentavos: 90000, capitalMayorCentavos: null }), null);
});
