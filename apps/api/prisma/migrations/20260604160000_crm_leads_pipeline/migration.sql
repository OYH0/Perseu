-- CRM comercial: Leads, Oportunidades (pipeline) e histórico (Fase 8)
CREATE TABLE "Lead" (
  "id"            TEXT NOT NULL,
  "empresaId"     TEXT NOT NULL,
  "nome"          TEXT NOT NULL,
  "email"         TEXT,
  "telefone"      TEXT,
  "origem"        TEXT NOT NULL DEFAULT 'manual',
  "status"        TEXT NOT NULL DEFAULT 'novo',
  "responsavelId" TEXT,
  "observacoes"   TEXT,
  "clienteId"     TEXT,
  "createdById"   TEXT,
  "deletedAt"     TIMESTAMP(3),
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Lead_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Lead_empresaId_status_idx" ON "Lead"("empresaId", "status");

CREATE TABLE "Oportunidade" (
  "id"                     TEXT NOT NULL,
  "empresaId"              TEXT NOT NULL,
  "leadId"                 TEXT,
  "clienteId"             TEXT,
  "titulo"                 TEXT NOT NULL,
  "etapa"                  TEXT NOT NULL DEFAULT 'novo',
  "valorEstimado"          DECIMAL(12,2) NOT NULL DEFAULT 0,
  "probabilidade"          INTEGER NOT NULL DEFAULT 50,
  "dataFechamentoPrevista" TIMESTAMP(3),
  "motivoPerda"            TEXT,
  "responsavelId"          TEXT,
  "createdById"            TEXT,
  "deletedAt"              TIMESTAMP(3),
  "createdAt"              TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"              TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Oportunidade_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "Oportunidade_empresaId_etapa_idx" ON "Oportunidade"("empresaId", "etapa");

CREATE TABLE "LeadHistorico" (
  "id"           TEXT NOT NULL,
  "leadId"       TEXT NOT NULL,
  "evento"       TEXT NOT NULL,
  "descricao"    TEXT NOT NULL,
  "usuarioEmail" TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "LeadHistorico_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "LeadHistorico_leadId_createdAt_idx" ON "LeadHistorico"("leadId", "createdAt");

ALTER TABLE "Lead" ADD CONSTRAINT "Lead_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Lead" ADD CONSTRAINT "Lead_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Oportunidade" ADD CONSTRAINT "Oportunidade_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Oportunidade" ADD CONSTRAINT "Oportunidade_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Oportunidade" ADD CONSTRAINT "Oportunidade_clienteId_fkey" FOREIGN KEY ("clienteId") REFERENCES "Cliente"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "LeadHistorico" ADD CONSTRAINT "LeadHistorico_leadId_fkey" FOREIGN KEY ("leadId") REFERENCES "Lead"("id") ON DELETE CASCADE ON UPDATE CASCADE;
