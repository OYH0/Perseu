-- #68 / ADR-016: produto UNIVERSAL (qualquer segmento) + matching por identificadores.
-- Campos genéricos no produto (GTIN/SKU/unidade/NCM/marca) e código do fornecedor no aprendizado.

ALTER TABLE "ItemEstoque" ADD COLUMN "gtin" TEXT;
ALTER TABLE "ItemEstoque" ADD COLUMN "sku" TEXT;
ALTER TABLE "ItemEstoque" ADD COLUMN "unidadeMedida" TEXT;
ALTER TABLE "ItemEstoque" ADD COLUMN "ncm" TEXT;
ALTER TABLE "ItemEstoque" ADD COLUMN "marca" TEXT;
CREATE INDEX "ItemEstoque_empresaId_gtin_idx" ON "ItemEstoque"("empresaId", "gtin");
CREATE INDEX "ItemEstoque_empresaId_sku_idx" ON "ItemEstoque"("empresaId", "sku");

ALTER TABLE "ItemDocumentoCompra" ADD COLUMN "gtin" TEXT;

ALTER TABLE "VinculoProdutoFornecedor" ADD COLUMN "codigoFornecedor" TEXT;
CREATE INDEX "VinculoProdutoFornecedor_empresaId_fornecedorCnpj_codigoForn_idx" ON "VinculoProdutoFornecedor"("empresaId", "fornecedorCnpj", "codigoFornecedor");
