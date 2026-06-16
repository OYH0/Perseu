-- AlterTable
ALTER TABLE "Despesa" ADD COLUMN     "centroCusto" TEXT,
ADD COLUMN     "contaBanco" TEXT,
ADD COLUMN     "dataPagamento" TIMESTAMP(3),
ADD COLUMN     "desconto" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "formaPagamento" TEXT,
ADD COLUMN     "grupoParcelamento" TEXT,
ADD COLUMN     "juros" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "multa" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "parcelaNumero" INTEGER,
ADD COLUMN     "parcelaTotal" INTEGER,
ADD COLUMN     "valorPago" DECIMAL(12,2);

-- CreateIndex
CREATE INDEX "Despesa_grupoParcelamento_idx" ON "Despesa"("grupoParcelamento");
