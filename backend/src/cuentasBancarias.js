// Validación de CLABE y de tarjeta para recibir depósitos. Funciones puras: solo revisan el dígito de control, no que exista.

const { ErrorEntrada } = require("./entrada");

const PESOS_CLABE = [3, 7, 1];
const soloDigitos = (valor) => (typeof valor === "string" ? valor.replace(/[\s-]/g, "") : "");

function clabeValida(clabe) {
  if (!/^\d{18}$/.test(clabe) || /^0+$/.test(clabe)) return false;
  const suma = [...clabe.slice(0, 17)].reduce((total, d, i) => total + ((Number(d) * PESOS_CLABE[i % 3]) % 10), 0);
  return (10 - (suma % 10)) % 10 === Number(clabe[17]);
}

/** Luhn, de 16 dígitos. */
function tarjetaValida(tarjeta) {
  if (!/^\d{16}$/.test(tarjeta) || /^0+$/.test(tarjeta)) return false;
  const suma = [...tarjeta].reduce((total, d, i) => {
    const n = Number(d) * (i % 2 === 0 ? 2 : 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return suma % 10 === 0;
}

function leerClabe(valor) {
  const clabe = soloDigitos(valor);
  if (clabe.length !== 18) throw new ErrorEntrada("La CLABE debe tener 18 dígitos");
  if (!clabeValida(clabe)) throw new ErrorEntrada("Esa CLABE no es correcta. Revisa los números");
  return clabe;
}

function leerTarjeta(valor) {
  const tarjeta = soloDigitos(valor);
  if (tarjeta.length !== 16) throw new ErrorEntrada("La tarjeta debe tener 16 dígitos");
  if (!tarjetaValida(tarjeta)) throw new ErrorEntrada("Ese número de tarjeta no es correcto. Revísalo");
  return tarjeta;
}

module.exports = { clabeValida, leerClabe, leerTarjeta, tarjetaValida };
