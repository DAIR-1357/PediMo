// Búsqueda del catálogo. Funciones puras: sin importar acentos ni mayúsculas, y con errores pequeños al escribir.
// Se compara en memoria: el catálogo de un pueblo es chico.

const PUNTOS = Object.freeze({ IGUAL: 4, INICIO: 3, PARTE: 2, PARECIDA: 1 });
const VACIAS = new Set(["a", "al", "con", "de", "del", "el", "en", "la", "las", "los", "o", "para", "por", "sin", "un", "una", "y"]);
const MINIMO_PARTE = 3; // letras para buscar en medio de una palabra
const MINIMO_INICIO_PARECIDO = 6; // letras para aceptar errores en una palabra a medio escribir

/** "Café Olé" → "cafe ole" */
const normalizar = (texto) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const separar = (texto) => normalizar(texto ?? "").match(/[\p{L}\p{N}]+/gu) ?? [];

/** Letras distintas que se perdonan. */
const erroresPermitidos = (palabra) => (palabra.length < 4 ? 0 : palabra.length < 8 ? 1 : 2);

/** Cuántas letras hay que cambiar, quitar o agregar para ir de una a otra. */
function distancia(a, b) {
  let previa = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const fila = [i];
    for (let j = 1; j <= b.length; j += 1) {
      fila[j] = Math.min(previa[j] + 1, fila[j - 1] + 1, previa[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    previa = fila;
  }
  return previa[b.length];
}

function esParecida(buscada, palabra) {
  const maximo = erroresPermitidos(buscada);
  if (maximo === 0 || palabra.length < buscada.length - maximo) return false;
  if (Math.abs(palabra.length - buscada.length) <= maximo && distancia(buscada, palabra) <= maximo) return true;
  return buscada.length >= MINIMO_INICIO_PARECIDO && distancia(buscada, palabra.slice(0, buscada.length)) <= maximo;
}

/** "tacos" también encuentra "taco", y "panes", "pan". */
const esPlural = (buscada, palabra) => palabra.length >= 3 && (buscada === `${palabra}s` || buscada === `${palabra}es`);

function puntosDePalabra(buscada, palabra) {
  if (buscada === palabra) return PUNTOS.IGUAL;
  if (palabra.startsWith(buscada) || esPlural(buscada, palabra)) return PUNTOS.INICIO;
  if (buscada.length >= MINIMO_PARTE && palabra.includes(buscada)) return PUNTOS.PARTE;
  return esParecida(buscada, palabra) ? PUNTOS.PARECIDA : 0;
}

const mejorEntre = (buscada, palabras) => palabras.reduce((mejor, p) => Math.max(mejor, puntosDePalabra(buscada, p)), 0);

/** @returns {{ puntos:number, parecida:boolean } | null} null si falta alguna de las palabras buscadas */
function calificar(buscadas, { nombre, otros }) {
  const delNombre = separar(nombre);
  const delResto = otros.flatMap(separar);
  let puntos = 0;
  let parecida = false;
  for (const buscada of buscadas) {
    const enNombre = mejorEntre(buscada, delNombre);
    const enResto = mejorEntre(buscada, delResto);
    const mejor = Math.max(enNombre, enResto);
    if (mejor === 0) return null;
    if (mejor === PUNTOS.PARECIDA) parecida = true;
    puntos += Math.max(enNombre * 2, enResto); // el nombre vale el doble
  }
  return { puntos, parecida };
}

/** Las palabras que se buscan. "de" y similares solo cuentan si no hay otra. */
function palabrasDe(texto) {
  const todas = [...new Set(separar(texto))];
  const utiles = todas.filter((p) => !VACIAS.has(p));
  return utiles.length > 0 ? utiles : todas;
}

/**
 * Busca en varias listas a la vez. Las coincidencias con errores solo cuentan si en ninguna lista hay una buena.
 * @param texto lo que escribió el cliente
 * @param listas cada una de { nombre, otros: (string|null)[], ... }
 * @returns una lista por cada recibida, de la mejor a la peor; los empates conservan su orden
 */
function buscarEn(texto, ...listas) {
  const buscadas = palabrasDe(texto);
  if (buscadas.length === 0) return listas.map(() => []);
  const encontrados = listas.map((lista) =>
    lista.map((elemento) => ({ elemento, ...calificar(buscadas, elemento) })).filter((e) => e.puntos !== undefined)
  );
  const hayBuenas = encontrados.some((lista) => lista.some((e) => !e.parecida));
  return encontrados.map((lista) =>
    lista.filter((e) => !hayBuenas || !e.parecida).sort((a, b) => b.puntos - a.puntos).map((e) => e.elemento)
  );
}

module.exports = { buscarEn, distancia, normalizar };
