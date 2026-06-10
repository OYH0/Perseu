-- Histórico/linha do tempo de pedidos (Fase 4 — Pedidos completos)
CREATE TABLE "PedidoHistorico" (
  "id"           TEXT NOT NULL,
  "pedidoId"     TEXT NOT NULL,
  "evento"       TEXT NOT NULL,
  "descricao"    TEXT NOT NULL,
  "usuarioId"    TEXT,
  "usuarioEmail" TEXT,
  "antes"        JSONB,
  "depois"       JSONB,
  "createdAt"    TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PedidoHistorico_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PedidoHistorico_pedidoId_createdAt_idx" ON "PedidoHistorico"("pedidoId", "createdAt");

ALTER TABLE "PedidoHistorico"
  ADD CONSTRAINT "PedidoHistorico_pedidoId_fkey"
  FOREIGN KEY ("pedidoId") REFERENCES "Pedido"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
