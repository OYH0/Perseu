-- "motivo" deixa de ter default 'ajuste' e passa a ser nullable.
-- Antes: TODA movimentação simples (entrada/saída via /movimentacoes, entrega de
-- pedido, transferência) herdava motivo='ajuste', poluindo o extrato/auditoria —
-- uma entrada de compra aparecia como "ajuste". Agora motivo só é gravado em
-- ajustes manuais (POST /estoque/ajustes, referenceType='ajuste'); o resto fica NULL.
ALTER TABLE "MovimentacaoEstoque"
  ALTER COLUMN "motivo" DROP DEFAULT,
  ALTER COLUMN "motivo" DROP NOT NULL;

-- Backfill: limpa o default 'ajuste' herdado pelas movimentações que NÃO são
-- ajustes reais. Preserva ajustes genuínos (referenceType='ajuste', inclusive os
-- com motivo='ajuste' = "ajuste de contagem") e motivos significativos já
-- gravados (ex.: 'devolucao' em estornos de pedido).
UPDATE "MovimentacaoEstoque"
  SET "motivo" = NULL
  WHERE "motivo" = 'ajuste'
    AND ("referenceType" IS NULL OR "referenceType" <> 'ajuste');
