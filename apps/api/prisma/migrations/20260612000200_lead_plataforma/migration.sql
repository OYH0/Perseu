-- #67: leads da landing page (camada comercial da plataforma).
CREATE TABLE "LeadPlataforma" (
    "id" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "empresa" TEXT NOT NULL,
    "telefone" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "origem" TEXT NOT NULL DEFAULT 'landing',
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LeadPlataforma_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "LeadPlataforma_criadoEm_idx" ON "LeadPlataforma"("criadoEm");
