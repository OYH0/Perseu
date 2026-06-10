-- ADR-013 (ajustes): papelSistema extensível no lugar do boolean `plataforma`
-- + tabela Impersonacao (trilha de suporte).

-- 1) papelSistema ('dev' | 'suporte' | 'auditoria' | NULL) com backfill do flag antigo
ALTER TABLE "Usuario" ADD COLUMN "papelSistema" TEXT;
UPDATE "Usuario" SET "papelSistema" = 'dev' WHERE "plataforma" = true;
ALTER TABLE "Usuario" DROP COLUMN "plataforma";

-- 2) Impersonacao: quem assumiu, quem foi assumido, quando, ip, motivo
CREATE TABLE "Impersonacao" (
    "id" TEXT NOT NULL,
    "plataformaUserId" TEXT NOT NULL,
    "usuarioAlvoId" TEXT NOT NULL,
    "grupoId" TEXT,
    "ip" TEXT,
    "motivo" TEXT NOT NULL,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "encerradoEm" TIMESTAMP(3),

    CONSTRAINT "Impersonacao_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Impersonacao_plataformaUserId_criadoEm_idx" ON "Impersonacao"("plataformaUserId", "criadoEm");
CREATE INDEX "Impersonacao_usuarioAlvoId_criadoEm_idx" ON "Impersonacao"("usuarioAlvoId", "criadoEm");
