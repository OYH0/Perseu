/**
 * Vigia de alertas críticos no celular.
 *
 * Mesma regra da web (`decidirAnuncio`, em @churrascaria/shared) e mesma ordem de
 * canais: **a notificação do sistema vem primeiro, sempre**. No celular ela é o
 * comportamento esperado de qualquer app — banner por cima da tela com o app
 * aberto, bandeja com ele fechado —, e quem cuida dessa diferença é o próprio
 * sistema operacional, não este código.
 *
 * O toast interno é o plano B: em Expo Go a bandeja não está disponível (o módulo
 * nativo não pode ser tocado lá — ver notifications.ts) e `notificarLocal` devolve
 * false. Aí o aviso aparece dentro do app: nunca perdido.
 */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { decidirAnuncio } from '@churrascaria/shared';
import { api } from './api';
import { useToasts } from './Toasts';
import { notificarLocal } from './notifications';

const INTERVALO = 60_000;

interface AlertaCritico {
  id: string;
  titulo: string;
  descricao: string;
}

export function useAvisosCriticos(empresaId?: string) {
  const { mostrar } = useToasts();
  const vistos = useRef<string[] | null>(null);

  const { data } = useQuery({
    queryKey: ['alertas', 'criticos-pendentes', empresaId],
    queryFn: async () =>
      (
        await api.get<{ data: AlertaCritico[] }>('/alertas', {
          params: { empresaId, severidade: 'critico', lido: 'false', pageSize: 50 },
        })
      ).data.data,
    enabled: !!empresaId,
    refetchInterval: INTERVALO,
  });

  useEffect(() => { vistos.current = null; }, [empresaId]);

  useEffect(() => {
    if (!data) return;
    const { anunciar, excedente, vistos: proximos } = decidirAnuncio(data, vistos.current);
    vistos.current = proximos;
    if (anunciar.length === 0) return;

    void (async () => {
      for (const a of anunciar) {
        if (!(await notificarLocal(a.titulo, a.descricao))) {
          mostrar({ titulo: a.titulo, descricao: a.descricao, para: '/alertas' });
        }
      }
      if (excedente > 0) {
        const t = `E mais ${excedente} alerta${excedente > 1 ? 's' : ''} crítico${excedente > 1 ? 's' : ''}`;
        if (!(await notificarLocal(t, 'Toque para ver a lista.'))) {
          mostrar({ titulo: t, para: '/alertas' });
        }
      }
    })();
  }, [data, mostrar]);
}
