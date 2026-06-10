-- Idempotência de eventos recebidos do ecossistema (PDV → CRM).
CREATE TABLE "EventoProcessado" (
    "id" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "processadoEm" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventoProcessado_pkey" PRIMARY KEY ("id")
);
