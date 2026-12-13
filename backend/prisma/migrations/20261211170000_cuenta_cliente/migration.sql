-- AlterEnum
ALTER TYPE "RolAcceso" ADD VALUE 'CLIENTE';

-- AlterTable
ALTER TABLE "credenciales" ADD COLUMN     "clienteId" INTEGER,
ADD COLUMN     "telefonoCliente" TEXT;

-- CreateTable
CREATE TABLE "clientes" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "telefono" TEXT NOT NULL,
    "estado" "EstadoAlta" NOT NULL DEFAULT 'ACTIVO',
    "bloqueadoPorImpago" BOOLEAN NOT NULL DEFAULT false,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "direcciones_cliente" (
    "id" SERIAL NOT NULL,
    "clienteId" INTEGER NOT NULL,
    "etiqueta" TEXT NOT NULL,
    "direccion" TEXT NOT NULL,
    "referencias" TEXT,
    "latitud" DECIMAL(9,6) NOT NULL,
    "longitud" DECIMAL(9,6) NOT NULL,
    "predeterminada" BOOLEAN NOT NULL DEFAULT false,
    "creadaEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "direcciones_cliente_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "direcciones_cliente_clienteId_idx" ON "direcciones_cliente"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_clienteId_key" ON "credenciales"("clienteId");

-- CreateIndex
CREATE UNIQUE INDEX "credenciales_telefonoCliente_key" ON "credenciales"("telefonoCliente");

-- AddForeignKey
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "direcciones_cliente" ADD CONSTRAINT "direcciones_cliente_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "clientes"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Agregado a mano (Prisma no genera CHECK ni índices parciales).
-- El dueño debe corresponder al rol, ahora también para el cliente. Se compara como texto porque
-- PostgreSQL no deja usar el valor nuevo del enum en la misma transacción en que se agrega.
ALTER TABLE "credenciales" DROP CONSTRAINT "credenciales_dueno_segun_rol";
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_dueno_segun_rol" CHECK (
  ("repartidorId" IS NOT NULL) = ("rol"::text = 'REPARTIDOR')
  AND ("restauranteId" IS NOT NULL) = ("rol"::text = 'RESTAURANTE')
  AND ("clienteId" IS NOT NULL) = ("rol"::text = 'CLIENTE')
);
-- El cliente entra con telefonoCliente y nunca con telefonoAcceso; los demás roles al revés.
ALTER TABLE "credenciales" ADD CONSTRAINT "credenciales_telefono_segun_rol" CHECK (
  ("rol"::text = 'CLIENTE' AND "telefonoAcceso" IS NULL AND "telefonoCliente" IS NOT NULL)
  OR ("rol"::text <> 'CLIENTE' AND "telefonoCliente" IS NULL)
);
-- Una sola dirección predeterminada por cliente.
CREATE UNIQUE INDEX "direcciones_cliente_una_predeterminada" ON "direcciones_cliente"("clienteId") WHERE "predeterminada";
