-- CreateTable
CREATE TABLE "Assinatura" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "plano" TEXT NOT NULL DEFAULT 'pro',
    "status" TEXT NOT NULL DEFAULT 'trial',
    "trialAte" TIMESTAMP(3),
    "expiraEm" TIMESTAMP(3),
    "pagamentoManual" BOOLEAN NOT NULL DEFAULT true,
    "liberadoPor" TEXT,
    "criadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "atualizadoEm" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Assinatura_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Assinatura_grupoId_key" ON "Assinatura"("grupoId");

-- AddForeignKey
ALTER TABLE "Assinatura" ADD CONSTRAINT "Assinatura_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "Grupo"("id") ON DELETE CASCADE ON UPDATE CASCADE;
