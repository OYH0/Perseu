-- AlterTable
ALTER TABLE "Caixa" ADD COLUMN     "operadorId" TEXT;

-- AlterTable
ALTER TABLE "Venda" ADD COLUMN     "operadorId" TEXT;

-- CreateTable
CREATE TABLE "OperadorPdv" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "empresas" JSONB NOT NULL,
    "atualizadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OperadorPdv_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "OperadorPdv_codigo_key" ON "OperadorPdv"("codigo");
