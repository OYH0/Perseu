-- CreateTable
CREATE TABLE "ContaBancaria" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "banco" TEXT,
    "agencia" TEXT,
    "numero" TEXT,
    "bankId" TEXT,
    "acctId" TEXT,
    "saldoInicial" DECIMAL(14,2),
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ContaBancaria_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExtratoBancario" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "contaBancariaId" TEXT NOT NULL,
    "origem" TEXT NOT NULL,
    "nomeArquivo" TEXT,
    "hashArquivo" TEXT NOT NULL,
    "periodoInicio" TIMESTAMP(3),
    "periodoFim" TIMESTAMP(3),
    "totalCreditos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalDebitos" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "qtdTransacoes" INTEGER NOT NULL DEFAULT 0,
    "importadoPorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExtratoBancario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransacaoBancaria" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "contaBancariaId" TEXT NOT NULL,
    "extratoId" TEXT NOT NULL,
    "data" TIMESTAMP(3) NOT NULL,
    "valor" DECIMAL(14,2) NOT NULL,
    "tipo" TEXT NOT NULL,
    "descricao" TEXT NOT NULL,
    "documento" TEXT,
    "dedupeKey" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pendente',
    "vinculoTipo" TEXT,
    "vinculoId" TEXT,
    "conciliadoPorId" TEXT,
    "conciliadoEm" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransacaoBancaria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ContaBancaria_empresaId_ativo_idx" ON "ContaBancaria"("empresaId", "ativo");

-- CreateIndex
CREATE INDEX "ExtratoBancario_empresaId_idx" ON "ExtratoBancario"("empresaId");

-- CreateIndex
CREATE UNIQUE INDEX "ExtratoBancario_contaBancariaId_hashArquivo_key" ON "ExtratoBancario"("contaBancariaId", "hashArquivo");

-- CreateIndex
CREATE INDEX "TransacaoBancaria_empresaId_status_idx" ON "TransacaoBancaria"("empresaId", "status");

-- CreateIndex
CREATE INDEX "TransacaoBancaria_extratoId_idx" ON "TransacaoBancaria"("extratoId");

-- CreateIndex
CREATE UNIQUE INDEX "TransacaoBancaria_contaBancariaId_dedupeKey_key" ON "TransacaoBancaria"("contaBancariaId", "dedupeKey");

-- AddForeignKey
ALTER TABLE "ContaBancaria" ADD CONSTRAINT "ContaBancaria_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtratoBancario" ADD CONSTRAINT "ExtratoBancario_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ExtratoBancario" ADD CONSTRAINT "ExtratoBancario_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "ContaBancaria"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransacaoBancaria" ADD CONSTRAINT "TransacaoBancaria_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransacaoBancaria" ADD CONSTRAINT "TransacaoBancaria_contaBancariaId_fkey" FOREIGN KEY ("contaBancariaId") REFERENCES "ContaBancaria"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TransacaoBancaria" ADD CONSTRAINT "TransacaoBancaria_extratoId_fkey" FOREIGN KEY ("extratoId") REFERENCES "ExtratoBancario"("id") ON DELETE CASCADE ON UPDATE CASCADE;
