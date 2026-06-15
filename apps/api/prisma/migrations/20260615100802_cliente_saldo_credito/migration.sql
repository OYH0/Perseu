-- AlterTable
ALTER TABLE "Cliente" ADD COLUMN     "saldoCredito" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- RenameIndex
ALTER INDEX "VinculoProdutoFornecedor_empresaId_fornecedorCnpj_codigoForn_id" RENAME TO "VinculoProdutoFornecedor_empresaId_fornecedorCnpj_codigoFor_idx";
