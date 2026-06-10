-- AlterTable
ALTER TABLE "ClientePdv" ADD COLUMN     "cashback" DECIMAL(12,2) NOT NULL DEFAULT 0,
ADD COLUMN     "email" TEXT,
ADD COLUMN     "nascimento" TIMESTAMP(3),
ADD COLUMN     "nivel" TEXT NOT NULL DEFAULT 'bronze',
ADD COLUMN     "observacoes" TEXT,
ADD COLUMN     "pontos" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "ClientePdv_empresaId_documento_idx" ON "ClientePdv"("empresaId", "documento");
