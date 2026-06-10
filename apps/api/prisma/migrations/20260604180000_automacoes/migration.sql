-- Automações: flags por empresa, recorrências financeiras e push token (Fase A)
ALTER TABLE "Usuario" ADD COLUMN "expoPushToken" TEXT;
ALTER TABLE "EmpresaConfig" ADD COLUMN "automacoes" JSONB;

CREATE TABLE "RecorrenciaFinanceira" (
  "id"             TEXT NOT NULL,
  "empresaId"      TEXT NOT NULL,
  "tipo"           TEXT NOT NULL,
  "descricao"      TEXT NOT NULL,
  "categoria"      TEXT NOT NULL,
  "subcategoria"   TEXT,
  "valor"          DECIMAL(12,2) NOT NULL,
  "diaVencimento"  INTEGER NOT NULL,
  "ativa"          BOOLEAN NOT NULL DEFAULT true,
  "proximaGeracao" TIMESTAMP(3) NOT NULL,
  "ultimaGeracao"  TIMESTAMP(3),
  "observacoes"    TEXT,
  "createdById"    TEXT,
  "createdAt"      TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"      TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RecorrenciaFinanceira_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "RecorrenciaFinanceira_ativa_proximaGeracao_idx" ON "RecorrenciaFinanceira"("ativa", "proximaGeracao");
CREATE INDEX "RecorrenciaFinanceira_empresaId_idx" ON "RecorrenciaFinanceira"("empresaId");

ALTER TABLE "RecorrenciaFinanceira"
  ADD CONSTRAINT "RecorrenciaFinanceira_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;
