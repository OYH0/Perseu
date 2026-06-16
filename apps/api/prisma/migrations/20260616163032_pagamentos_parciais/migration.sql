-- CreateTable
CREATE TABLE "PagamentoDespesa" (
    "id" TEXT NOT NULL,
    "despesaId" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "juros" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "multa" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "data" TIMESTAMP(3) NOT NULL,
    "formaPagamento" TEXT,
    "contaBanco" TEXT,
    "comprovanteUrl" TEXT,
    "observacao" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PagamentoDespesa_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "RecebimentoReceita" (
    "id" TEXT NOT NULL,
    "receitaId" TEXT NOT NULL,
    "valor" DECIMAL(12,2) NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "formaPagamento" TEXT,
    "observacao" TEXT,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "RecebimentoReceita_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PagamentoDespesa_despesaId_idx" ON "PagamentoDespesa"("despesaId");

-- CreateIndex
CREATE INDEX "PagamentoDespesa_data_idx" ON "PagamentoDespesa"("data");

-- CreateIndex
CREATE INDEX "RecebimentoReceita_receitaId_idx" ON "RecebimentoReceita"("receitaId");

-- CreateIndex
CREATE INDEX "RecebimentoReceita_data_idx" ON "RecebimentoReceita"("data");

-- AddForeignKey
ALTER TABLE "PagamentoDespesa" ADD CONSTRAINT "PagamentoDespesa_despesaId_fkey" FOREIGN KEY ("despesaId") REFERENCES "Despesa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "RecebimentoReceita" ADD CONSTRAINT "RecebimentoReceita_receitaId_fkey" FOREIGN KEY ("receitaId") REFERENCES "Receita"("id") ON DELETE CASCADE ON UPDATE CASCADE;
