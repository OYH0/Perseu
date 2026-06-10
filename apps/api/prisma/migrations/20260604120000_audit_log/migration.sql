-- Trilha de auditoria de ações sensíveis (Fase 6 — Observabilidade)
CREATE TABLE "AuditLog" (
  "id"           TEXT NOT NULL,
  "usuarioId"    TEXT,
  "usuarioEmail" TEXT,
  "empresaId"    TEXT,
  "acao"         TEXT NOT NULL,
  "modulo"       TEXT NOT NULL,
  "entidadeId"   TEXT,
  "descricao"    TEXT,
  "antes"        JSONB,
  "depois"       JSONB,
  "ip"           TEXT,
  "userAgent"    TEXT,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AuditLog_empresaId_createdAt_idx" ON "AuditLog"("empresaId", "createdAt");
CREATE INDEX "AuditLog_modulo_createdAt_idx" ON "AuditLog"("modulo", "createdAt");
CREATE INDEX "AuditLog_usuarioId_idx" ON "AuditLog"("usuarioId");
