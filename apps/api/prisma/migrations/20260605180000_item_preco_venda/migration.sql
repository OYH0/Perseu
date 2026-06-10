-- PDV — preço de venda do produto (usado no caixa). Null = não precificado.
ALTER TABLE "ItemEstoque" ADD COLUMN "precoVenda" DECIMAL(12,2);
