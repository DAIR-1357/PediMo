-- La INE completa deja de guardarse: quedan un HMAC y los últimos 4 caracteres.
ALTER TABLE "repartidores" ADD COLUMN "ineHash" TEXT, ADD COLUMN "ineUltimos4" TEXT;

-- SQL no conoce la clave HMAC: las filas existentes quedan por recapturar.
UPDATE "repartidores" SET "ineUltimos4" = right("ine", 4), "ineHash" = 'RECAPTURAR-' || "id";

ALTER TABLE "repartidores"
  ALTER COLUMN "ineHash" SET NOT NULL,
  ALTER COLUMN "ineUltimos4" SET NOT NULL,
  DROP COLUMN "ine";

-- CreateIndex
CREATE UNIQUE INDEX "repartidores_ineHash_key" ON "repartidores"("ineHash");
