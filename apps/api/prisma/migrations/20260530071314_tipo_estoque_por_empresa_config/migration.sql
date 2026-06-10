-- TipoEstoque ganha escopo por empresa (null = todo o grupo)
ALTER TABLE "TipoEstoque" ADD COLUMN "empresaId" TEXT;

-- Substituir o índice único antigo (grupo+slug) por um que considere também empresaId.
DROP INDEX "TipoEstoque_grupoId_slug_key";
CREATE UNIQUE INDEX "TipoEstoque_grupoId_slug_empresaId_key"
  ON "TipoEstoque"("grupoId", "slug", "empresaId");

CREATE INDEX "TipoEstoque_empresaId_idx" ON "TipoEstoque"("empresaId");

ALTER TABLE "TipoEstoque"
  ADD CONSTRAINT "TipoEstoque_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Configuração por empresa (override do grupo): módulos ativos, cor, slogan.
CREATE TABLE "EmpresaConfig" (
  "id"            TEXT PRIMARY KEY,
  "empresaId"     TEXT NOT NULL UNIQUE,
  "modulosAtivos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "corAccent"     TEXT,
  "slogan"        TEXT,
  "createdAt"     TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"     TIMESTAMP(3) NOT NULL,
  CONSTRAINT "EmpresaConfig_empresaId_fkey"
    FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
