-- Operador de caixa do PDV (gerenciado no CRM, autentica por código + PIN).
CREATE TABLE "OperadorCaixa" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "codigo" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "empresasAutorizadas" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "OperadorCaixa_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "OperadorCaixa_codigo_key" ON "OperadorCaixa"("codigo");
CREATE INDEX "OperadorCaixa_grupoId_ativo_idx" ON "OperadorCaixa"("grupoId", "ativo");
