// CSV que Excel abre con doble clic en México: con BOM para los acentos, comas y fin de línea de Windows.

/** Un texto que empieza con = + - @ Excel lo ejecutaría como fórmula. */
const sinFormula = (texto) => (/^[=+\-@\t\r]/.test(texto) && !/^-?\d+(\.\d+)?$/.test(texto) ? `'${texto}` : texto);

function celda(valor) {
  const texto = sinFormula(String(valor ?? ""));
  return /[",\r\n]/.test(texto) ? `"${texto.replaceAll('"', '""')}"` : texto;
}

/** @param filas listas de celdas; la primera, los títulos */
const aCsv = (filas) => `\uFEFF${filas.map((f) => f.map(celda).join(",")).join("\r\n")}\r\n`;

module.exports = { aCsv };
