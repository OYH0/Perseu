/**
 * Vigia de alertas críticos no celular.
 *
 * Mesma regra da web (`decidirAnuncio`, em @churrascaria/shared) e mesma divisão:
 * app na frente → aviso flutuante dentro do app; app em segundo plano → bandeja
 * do sistema. Nunca os dois pelo mesmo alerta.
 *
 * O `AppState` é a peça que falta na web: no celular "estar em segundo plano" é o
 * estado normal — o usuário sai do app o tempo todo. Quando ele volta, o
 * TanStack Query refaz a consulta e o que chegou nesse meio-tempo já foi para a
 * bandeja.
 *
 * Em Expo Go a bandeja não está disponível (o módulo nativo não pode ser tocado
 * lá — ver notifications.ts). `notificarLocal` devolve false e o aviso vira toast
 * interno: atrasado, mas nunca perdido.
 */
import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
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
      const ativo = AppState.currentState === 'active';
      for (const a of anunciar) {
        if (ativo) mostrar({ titulo: a.titulo, descricao: a.descricao, para: '/alertas' });
        else if (!(await notificarLocal(a.titulo, a.descricao))) {
          mostrar({ titulo: a.titulo, descricao: a.descricao, para: '/alertas' });
        }
      }
      if (excedente > 0) {
        const t = `E mais ${excedente} alerta${excedente > 1 ? 's' : ''} crítico${excedente > 1 ? 's' : ''}`;
        if (ativo) mostrar({ titulo: t, para: '/alertas' });
        else await notificarLocal(t, 'Toque para ver a lista.');
      }
    })();
  }, [data, mostrar]);
}
