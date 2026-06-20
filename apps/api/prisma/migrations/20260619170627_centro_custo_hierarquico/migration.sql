-- AlterTable
ALTER TABLE "Despesa" ADD COLUMN     "centroCustoId" TEXT;

-- AlterTable
ALTER TABLE "Receita" ADD COLUMN     "centroCustoId" TEXT;

-- CreateTable
CREATE TABLE "CentroCusto" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "paiId" TEXT,
    "nome" TEXT NOT NULL,
    "codigo" TEXT,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CentroCusto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CentroCusto_empresaId_ativo_idx" ON "CentroCusto"("empresaId", "ativo");

-- CreateIndex
CREATE INDEX "CentroCusto_paiId_idx" ON "CentroCusto"("paiId");

-- AddForeignKey
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "CentroCusto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Receita" ADD CONSTRAINT "Receita_centroCustoId_fkey" FOREIGN KEY ("centroCustoId") REFERENCES "CentroCusto"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CentroCusto" ADD CONSTRAINT "CentroCusto_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CentroCusto" ADD CONSTRAINT "CentroCusto_paiId_fkey" FOREIGN KEY ("paiId") REFERENCES "CentroCusto"("id") ON DELETE SET NULL ON UPDATE CASCADE;
