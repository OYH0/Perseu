-- CreateTable
CREATE TABLE "Backup" (
    "id" TEXT NOT NULL,
    "empresaId" TEXT NOT NULL,
    "empresaNome" TEXT NOT NULL,
    "versao" INTEGER NOT NULL,
    "tamanhoBytes" INTEGER NOT NULL,
    "checksum" TEXT NOT NULL,
    "totais" JSONB NOT NULL,
    "conteudo" TEXT NOT NULL,
    "criadoPorId" TEXT,
    "criadoPorNome" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Backup_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Backup_empresaId_createdAt_idx" ON "Backup"("empresaId", "createdAt");

-- AddForeignKey
ALTER TABLE "Backup" ADD CONSTRAINT "Backup_empresaId_fkey" FOREIGN KEY ("empresaId") REFERENCES "Empresa"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
