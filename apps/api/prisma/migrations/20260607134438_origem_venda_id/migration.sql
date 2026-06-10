-- AlterTable
ALTER TABLE "Pedido" ADD COLUMN     "origemVendaId" TEXT;

-- AlterTable
ALTER TABLE "Receita" ADD COLUMN     "origemVendaId" TEXT;

-- CreateIndex
CREATE INDEX "Pedido_origemVendaId_idx" ON "Pedido"("origemVendaId");
