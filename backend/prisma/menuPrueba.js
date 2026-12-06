// Restaurante y menú de prueba, solo para desarrollo. Uso: node prisma/menuPrueba.js
// Repetible: si el restaurante ya existe, no cambia nada. No toca pedidos.

require("dotenv").config({ quiet: true });
const { PrismaClient } = require("@prisma/client");

const RESTAURANTE = { nombre: "Taquería de prueba", direccion: "Centro, Atliaca", contacto: "555-0100" };
const PRODUCTOS = [
  { nombre: "Orden de tacos al pastor", precio: "75.00" },
  { nombre: "Orden de tacos de bistec", precio: "85.00" },
  { nombre: "Quesadilla", precio: "35.00" },
  { nombre: "Agua de jamaica", precio: "20.00" },
  { nombre: "Refresco", precio: "25.00" },
];

async function main() {
  if (process.env.NODE_ENV === "production") throw new Error("Este script no corre en producción");

  const prisma = new PrismaClient();
  try {
    const [{ base }] = await prisma.$queryRaw`SELECT current_database() AS base`;
    const existente = await prisma.restaurante.findFirst({ where: { nombre: RESTAURANTE.nombre }, orderBy: { id: "asc" } });
    // Restaurante y productos se crean juntos o no se crea nada.
    const restaurante =
      existente ?? (await prisma.restaurante.create({ data: { ...RESTAURANTE, productos: { create: PRODUCTOS } } }));
    console.log(`${existente ? "Ya existía" : "Creado"} en ${base}: ${restaurante.nombre}. Id del restaurante: ${restaurante.id}`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error("No se creó el menú de prueba:", error.message);
  process.exitCode = 1;
});
