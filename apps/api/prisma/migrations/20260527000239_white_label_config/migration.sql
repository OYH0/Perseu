-- AlterTable
ALTER TABLE "Grupo" ADD COLUMN     "corAccent" TEXT,
ADD COLUMN     "logoUrl" TEXT,
ADD COLUMN     "modulosAtivos" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "slogan" TEXT;

-- AlterTable
ALTER TABLE "ItemEstoque" ADD COLUMN     "tipoEstoqueId" TEXT;

-- CreateTable
CREATE TABLE "TipoEstoque" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "nome" TEXT NOT NULL,
    "plural" TEXT,
    "icone" TEXT,
    "corHex" TEXT,
    "exibirLocal" BOOLEAN NOT NULL DEFAULT true,
    "destacarZero" BOOLEAN NOT NULL DEFAULT false,
    "exigirValidade" BOOLEAN NOT NULL DEFAULT false,
    "layout" TEXT NOT NULL DEFAULT 'tabela',
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TipoEstoque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Categoria" (
    "id" TEXT NOT NULL,
    "grupoId" TEXT NOT NULL,
    "escopo" TEXT NOT NULL,
    "tipoEstoqueId" TEXT,
    "nome" TEXT NOT NULL,
    "corHex" TEXT,
    "ordem" INTEGER NOT NULL DEFAULT 0,
    "ativo" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Categoria_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TipoEstoque_grupoId_ativo_ordem_idx" ON "TipoEstoque"("grupoId", "ativo", "ordem");

-- CreateIndex
CREATE UNIQUE INDEX "TipoEstoque_grupoId_slug_key" ON "TipoEstoque"("grupoId", "slug");

-- CreateIndex
CREATE INDEX "Categoria_grupoId_escopo_idx" ON "Categoria"("grupoId", "escopo");

-- CreateIndex
CREATE UNIQUE INDEX "Categoria_grupoId_escopo_tipoEstoqueId_nome_key" ON "Categoria"("grupoId", "escopo", "tipoEstoqueId", "nome");

-- CreateIndex
CREATE INDEX "ItemEstoque_tipoEstoqueId_idx" ON "ItemEstoque"("tipoEstoqueId");

-- AddForeignKey
ALTER TABLE "TipoEstoque" ADD CONSTRAINT "TipoEstoque_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "Grupo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Categoria" ADD CONSTRAINT "Categoria_grupoId_fkey" FOREIGN KEY ("grupoId") REFERENCES "Grupo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Categoria" ADD CONSTRAINT "Categoria_tipoEstoqueId_fkey" FOREIGN KEY ("tipoEstoqueId") REFERENCES "TipoEstoque"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ItemEstoque" ADD CONSTRAINT "ItemEstoque_tipoEstoqueId_fkey" FOREIGN KEY ("tipoEstoqueId") REFERENCES "TipoEstoque"("id") ON DELETE SET NULL ON UPDATE CASCADE;
