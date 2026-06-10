-- AUTO Fase D — Notificações
-- Marca quando o alerta foi notificado (push/e-mail), garantindo envio único
-- mesmo com o job de alertas rodando de hora em hora.
ALTER TABLE "Alerta" ADD COLUMN "notificadoEm" TIMESTAMP(3);
