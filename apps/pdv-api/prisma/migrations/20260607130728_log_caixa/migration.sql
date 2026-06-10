-- CreateTable
CREATE TABLE "LogCaixa" (
    "id" TEXT NOT NULL,
    "caixaId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "operadorId" TEXT,
    "operadorNome" TEXT NOT NULL,
    "detalhe" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LogCaixa_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "LogCaixa_caixaId_criadoEm_idx" ON "LogCaixa"("caixaId", "criadoEm");
