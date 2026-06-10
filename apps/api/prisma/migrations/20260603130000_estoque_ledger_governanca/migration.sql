-- MovimentacaoEstoque vira ledger de governança (motivo, custo, referência, aprovação)
ALTER TABLE "MovimentacaoEstoque"
  ADD COLUMN "motivo"        TEXT NOT NULL DEFAULT 'ajuste',
  ADD COLUMN "custoUnitario" DECIMAL(12,2),
  ADD COLUMN "referenceType" TEXT,
  ADD COLUMN "referenceId"   TEXT,
  ADD COLUMN "status"        TEXT NOT NULL DEFAULT 'aprovada',
  ADD COLUMN "aprovadoPorId" TEXT,
  ADD COLUMN "aprovadoEm"    TIMESTAMP(3),
  ADD COLUMN "motivoRecusa"  TEXT;

-- Backfill: movimentações existentes herdam motivo coerente com o tipo
UPDATE "MovimentacaoEstoque" SET "motivo" = 'entrada_nf'    WHERE "tipo" = 'entrada';
UPDATE "MovimentacaoEstoque" SET "motivo" = 'transferencia' WHERE "tipo" = 'transferencia';
UPDATE "MovimentacaoEstoque" SET "motivo" = 'venda'         WHERE "tipo" = 'saida' AND "pedidoId" IS NOT NULL;

CREATE INDEX "MovimentacaoEstoque_status_idx" ON "MovimentacaoEstoque"("status");
CREATE INDEX "MovimentacaoEstoque_motivo_idx" ON "MovimentacaoEstoque"("motivo");

ALTER TABLE "MovimentacaoEstoque"
  ADD CONSTRAINT "MovimentacaoEstoque_aprovadoPorId_fkey"
  FOREIGN KEY ("aprovadoPorId") REFERENCES "Usuario"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
