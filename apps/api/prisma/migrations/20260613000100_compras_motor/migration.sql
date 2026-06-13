-- #68 / ADR-016: Compras como motor (origem de verdade).
-- Documento do fornecedor -> extração -> vínculo -> aprovação -> cascata.

-- DocumentoCompra (pedido recebido)
CREATE TABLE "DocumentoCompra" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'upload',
    "tipoArquivo" TEXT,
    "arquivoUrl" TEXT,
    "status" TEXT NOT NULL DEFAULT 'recebido',
    "fornecedorNome" TEXT,
    "fornecedorCnpj" TEXT,
    "numeroNota" TEXT,
    "chaveNfe" TEXT,
    "serie" TEXT,
    "dataEmissao" TIMESTAMP(3),
    "valorTotal" DECIMAL(12,2),
    "condicaoPagamento" TEXT,
    "parcelas" JSONB,
    "extracaoBruta" JSONB,
    "confiancaMedia" DECIMAL(5,2),
    "erro" TEXT,
    "fornecedorId" TEXT,
    "pedidoId" TEXT,
    "lancadoEm" TIMESTAMP(3),
    "lancadoPorId" TEXT,
    "recebidoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "DocumentoCompra_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "DocumentoCompra_pedidoId_key" ON "DocumentoCompra"("pedidoId");
CREATE INDEX "DocumentoCompra_empresaId_status_idx" ON "DocumentoCompra"("empresaId", "status");
CREATE INDEX "DocumentoCompra_empresaId_recebidoEm_idx" ON "DocumentoCompra"("empresaId", "recebidoEm");

-- ItemDocumentoCompra (linha extraída + matching)
CREATE TABLE "ItemDocumentoCompra" (
    "id" TEXT NOT NULL,
    "documentoId" TEXT NOT NULL,
    "descricaoNota" TEXT NOT NULL,
    "codigoFornecedor" TEXT,
    "quantidade" DECIMAL(10,3) NOT NULL,
    "unidade" TEXT,
    "valorUnitario" DECIMAL(12,4) NOT NULL,
    "valorTotal" DECIMAL(12,2) NOT NULL,
    "produtoId" TEXT,
    "produtoNomeSnapshot" TEXT,
    "confianca" DECIMAL(5,2),
    "statusVinculo" TEXT NOT NULL DEFAULT 'pendente',
    "ordem" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "ItemDocumentoCompra_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ItemDocumentoCompra_documentoId_idx" ON "ItemDocumentoCompra"("documentoId");

-- VinculoProdutoFornecedor (aprendizado descrição -> produto)
CREATE TABLE "VinculoProdutoFornecedor" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "descricaoNorm" TEXT NOT NULL,
    "produtoId" TEXT NOT NULL,
    "fornecedorCnpj" TEXT,
    "acertos" INTEGER NOT NULL DEFAULT 1,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "VinculoProdutoFornecedor_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "VinculoProdutoFornecedor_empresaId_descricaoNorm_key" ON "VinculoProdutoFornecedor"("empresaId", "descricaoNorm");
CREATE INDEX "VinculoProdutoFornecedor_empresaId_idx" ON "VinculoProdutoFornecedor"("empresaId");

-- Despesa ganha vínculo opcional com o documento de compra que a gerou
ALTER TABLE "Despesa" ADD COLUMN "documentoCompraId" TEXT;
CREATE INDEX "Despesa_documentoCompraId_idx" ON "Despesa"("documentoCompraId");

-- FKs
ALTER TABLE "DocumentoCompra" ADD CONSTRAINT "DocumentoCompra_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "DocumentoCompra" ADD CONSTRAINT "DocumentoCompra_fornecedorId_fkey" FOREIGN KEY ("fornecedorId") REFERENCES "Fornecedor"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "DocumentoCompra" ADD CONSTRAINT "DocumentoCompra_pedidoId_fkey" FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ItemDocumentoCompra" ADD CONSTRAINT "ItemDocumentoCompra_documentoId_fkey" FOREIGN KEY ("documentoId") REFERENCES "DocumentoCompra"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ItemDocumentoCompra" ADD CONSTRAINT "ItemDocumentoCompra_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "ItemEstoque"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "VinculoProdutoFornecedor" ADD CONSTRAINT "VinculoProdutoFornecedor_produtoId_fkey" FOREIGN KEY ("produtoId") REFERENCES "ItemEstoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Despesa" ADD CONSTRAINT "Despesa_documentoCompraId_fkey" FOREIGN KEY ("documentoCompraId") REFERENCES "DocumentoCompra"("id") ON DELETE SET NULL ON UPDATE CASCADE;
