-- CreateEnum
CREATE TYPE "TipoBono" AS ENUM ('META', 'REFERIDO');

-- AlterTable
ALTER TABLE "parametros" ADD COLUMN     "bonoMeta" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "bonoReferido" DECIMAL(10,2) NOT NULL DEFAULT 0,
ADD COLUMN     "metaEntregas" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "referidoDias" INTEGER NOT NULL DEFAULT 30,
ADD COLUMN     "referidoEntregas" INTEGER NOT NULL DEFAULT 20;

-- AlterTable
ALTER TABLE "repartidores" ADD COLUMN     "codigoInvitacion" TEXT,
ADD COLUMN     "invitadoPorId" INTEGER;

-- AlterTable
ALTER TABLE "solicitudes" ADD COLUMN     "invitadoPorId" INTEGER;

-- CreateTable
CREATE TABLE "bonos_repartidor" (
    "id" SERIAL NOT NULL,
    "repartidorId" INTEGER NOT NULL,
    "tipo" "TipoBono" NOT NULL,
    "monto" DECIMAL(10,2) NOT NULL,
    "entregas" INTEGER NOT NULL,
    "dia" DATE NOT NULL,
    "semana" DATE,
    "invitadoId" INTEGER,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bonos_repartidor_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "bonos_repartidor_invitadoId_key" ON "bonos_repartidor"("invitadoId");

-- CreateIndex
CREATE INDEX "bonos_repartidor_dia_idx" ON "bonos_repartidor"("dia");

-- CreateIndex
CREATE UNIQUE INDEX "bonos_repartidor_repartidorId_semana_key" ON "bonos_repartidor"("repartidorId", "semana");

-- CreateIndex
CREATE UNIQUE INDEX "repartidores_codigoInvitacion_key" ON "repartidores"("codigoInvitacion");

-- AddForeignKey
ALTER TABLE "repartidores" ADD CONSTRAINT "repartidores_invitadoPorId_fkey" FOREIGN KEY ("invitadoPorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_invitadoPorId_fkey" FOREIGN KEY ("invitadoPorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bonos_repartidor" ADD CONSTRAINT "bonos_repartidor_repartidorId_fkey" FOREIGN KEY ("repartidorId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bonos_repartidor" ADD CONSTRAINT "bonos_repartidor_invitadoId_fkey" FOREIGN KEY ("invitadoId") REFERENCES "repartidores"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reglas que Prisma no expresa.
ALTER TABLE "bonos_repartidor" ADD CONSTRAINT "bonos_monto" CHECK ("monto" > 0 AND "entregas" > 0);
ALTER TABLE "bonos_repartidor" ADD CONSTRAINT "bonos_segun_tipo" CHECK (
  ("tipo" = 'META') = ("semana" IS NOT NULL) AND ("tipo" = 'REFERIDO') = ("invitadoId" IS NOT NULL)
);
ALTER TABLE "bonos_repartidor" ADD CONSTRAINT "bonos_no_a_si_mismo" CHECK ("invitadoId" IS NULL OR "invitadoId" <> "repartidorId");
ALTER TABLE "repartidores" ADD CONSTRAINT "repartidores_no_se_invita" CHECK ("invitadoPorId" IS NULL OR "invitadoPorId" <> "id");
ALTER TABLE "solicitudes" ADD CONSTRAINT "solicitudes_invitado_repartidor" CHECK ("invitadoPorId" IS NULL OR "tipo" = 'REPARTIDOR');
ALTER TABLE "parametros" ADD CONSTRAINT "parametros_bonos" CHECK (
  "metaEntregas" > 0 AND "bonoMeta" >= 0 AND "referidoEntregas" > 0 AND "referidoDias" > 0 AND "bonoReferido" >= 0
);
