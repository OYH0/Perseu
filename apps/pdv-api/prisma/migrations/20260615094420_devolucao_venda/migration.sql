-- AlterTable
ALTER TABLE "ItemVenda" ADD COLUMN     "quantidadeDevolvida" DECIMAL(12,3) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "DevolucaoVenda" (
    "id" TEXT NOT NULL,
    "vendaId" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "caixaId" TEXT,
    "clienteId" TEXT,
    "tipo" TEXT NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "formaReembolso" TEXT NOT NULL,
    "motivo" TEXT NOT NULL,
    "operador" TEXT NOT NULL,
    "operadorId" TEXT,
    "supervisorId" TEXT,
    "supervisorNome" TEXT,
    "criadaEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DevolucaoVenda_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ItemDevolucao" (
    "id" TEXT NOT NULL,
    "devolucaoId" TEXT NOT NULL,
    "itemVendaId" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "produtoNome" TEXT NOT NULL,
    "quantidade" DECIMAL(12,3) NOT NULL,
    "precoUnitario" DECIMAL(12,2) NOT NULL,
    "subtotal" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "ItemDevolucao_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "DevolucaoVenda_vendaId_idx" ON "DevolucaoVenda"("vendaId");

-- CreateIndex
CREATE INDEX "DevolucaoVenda_empresaId_criadaEm_idx" ON "DevolucaoVenda"("empresaId", "criadaEm");

-- CreateIndex
CREATE INDEX "ItemDevolucao_devolucaoId_idx" ON "ItemDevolucao"("devolucaoId");

-- AddForeignKey
ALTER TABLE "DevolucaoVenda" ADD CONSTRAINT "DevolucaoVenda_vendaId_fkey" FOREIGN KEY ("vendaId") REFERENCES "Venda"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemDevolucao" ADD CONSTRAINT "ItemDevolucao_devolucaoId_fkey" FOREIGN KEY ("devolucaoId") REFERENCES "DevolucaoVenda"("id") ON DELETE CASCADE ON UPDATE CASCADE;
