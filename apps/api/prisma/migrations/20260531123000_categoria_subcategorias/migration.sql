-- Categoria: subcategorias via auto-relacionamento (categoria pai → filhas)
ALTER TABLE "Categoria" ADD COLUMN "categoriaPaiId" TEXT;

-- Substitui o índice único para incluir a categoria pai
DROP INDEX "Categoria_grupoId_escopo_tipoEstoqueId_nome_key";
CREATE UNIQUE INDEX "Categoria_grupoId_escopo_tipoEstoqueId_categoriaPaiId_nome_key"
  ON "Categoria"("grupoId", "escopo", "tipoEstoqueId", "categoriaPaiId", "nome");
CREATE INDEX "Categoria_categoriaPaiId_idx" ON "Categoria"("categoriaPaiId");

ALTER TABLE "Categoria"
  ADD CONSTRAINT "Categoria_categoriaPaiId_fkey"
  FOREIGN KEY ("categoriaPaiId") REFERENCES "Categoria"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

-- Subcategoria escolhida nos lançamentos financeiros
ALTER TABLE "Despesa" ADD COLUMN "subcategoria" TEXT;
ALTER TABLE "Receita" ADD COLUMN "subcategoria" TEXT;
