/**
 * Vigia de alertas críticos — o que transforma um registro no banco em aviso.
 *
 * Consulta os críticos PENDENTES de tempos em tempos e anuncia os que chegaram
 * desde a última olhada (a decisão é pura: `decidirAnuncio`, em @churrascaria/shared).
 *
 * ── Onde o aviso aparece ──
 * **A notificação do sistema operacional é o canal principal, sempre** — como em
 * qualquer outro aplicativo: ela flutua no canto da tela, entra na central de
 * notificações e continua lá depois. O toast interno é o PLANO B, para quando
 * esse canal não existe (navegador sem permissão concedida).
 *
 * A primeira versão fazia o contrário — decidia pelo foco da janela e só usava o
 * sistema com o app atrás. O efeito prático foi o aviso nativo nunca aparecer
 * para quem estava trabalhando no app, que é justamente quem está por perto para
 * agir. Nunca os dois pelo mesmo alerta: aviso duplicado treina o usuário a
 * ignorar os dois.
 *
 * ── Por que polling, e não push ──
 * O alerta nasce de um job no servidor (estoque/inadimplência), não de uma ação
 * do usuário. Não existe canal aberto entre API e front (nem SSE nem WebSocket) e
 * abrir um por causa disto seria infra nova para um evento que acontece poucas
 * vezes por dia. A consulta é a mesma que a tela de Alertas já faz: quando as
 * duas estão montadas, o TanStack Query serve uma só.
 */
import { useEffect, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { decidirAnuncio, type AlertaAnunciavel } from '@churrascaria/shared';
import { api } from '../lib/api';
import { useToasts } from '../ui/Toasts';

const INTERVALO = 60_000;

interface AlertaCritico extends AlertaAnunciavel {
  id: string;
  titulo: string;
  descricao: string;
}

/** A ponte do Electron, quando existe. No navegador comum `window.perseu` é undefined. */
interface PontePerseu {
  notificar?: (titulo: string, corpo: string) => Promise<boolean>;
}
function ponte(): PontePerseu | undefined {
  return (window as unknown as { perseu?: PontePerseu }).perseu;
}

/** Estamos no desktop (Electron)? A ponte só existe lá. */
export function ehDesktop(): boolean {
  return typeof ponte()?.notificar === 'function';
}

/**
 * Aviso pelo sistema operacional.
 *
 * No DESKTOP vai pelo processo principal do Electron, que não precisa de permissão
 * do navegador — é o caminho que este recurso foi feito para atender.
 *
 * No navegador comum, a Notification API só dispara se a permissão JÁ estiver
 * concedida. Não pedimos aqui de propósito: um prompt do nada, sem o usuário ter
 * pedido para ser avisado, é o padrão que faz todo mundo clicar em "bloquear" — e
 * aí nem o desktop nem o navegador avisam mais. Hoje NÃO existe tela que peça essa
 * permissão; quem usa pelo navegador recebe o aviso interno quando volta à aba.
 * Ligar isso é uma decisão de produto, não um esquecimento.
 */
async function avisarSistema(titulo: string, corpo: string): Promise<boolean> {
  const p = ponte();
  if (p?.notificar) {
    try { return await p.notificar(titulo, corpo); } catch { return false; }
  }
  if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
    try { new Notification(titulo, { body: corpo, tag: titulo }); return true; } catch { return false; }
  }
  return false;
}

export function useAvisosCriticos(empresaId: string | undefined) {
  const { mostrar } = useToasts();
  // `null` = ainda não observamos nada nesta sessão. A primeira leitura só
  // registra o que já existia, senão o login vira uma saraivada de pop-ups.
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
    refetchOnWindowFocus: true,
  });

  // Troca de empresa recomeça a memória: os críticos são outros, e comparar as
  // duas listas anunciaria a empresa nova inteira de uma vez.
  useEffect(() => { vistos.current = null; }, [empresaId]);

  useEffect(() => {
    if (!data) return;
    const { anunciar, excedente, vistos: proximos } = decidirAnuncio(data, vistos.current);
    vistos.current = proximos;
    if (anunciar.length === 0) return;

    void (async () => {
      for (const a of anunciar) {
        // Sem canal do sistema (navegador sem permissão), cai no toast: melhor um
        // aviso dentro do app do que nenhum.
        if (!(await avisarSistema(a.titulo, a.descricao))) {
          mostrar({ titulo: a.titulo, descricao: a.descricao, tom: 'danger', href: '/alertas' });
        }
      }
      if (excedente > 0) {
        const t = `E mais ${excedente} alerta${excedente > 1 ? 's' : ''} crítico${excedente > 1 ? 's' : ''}`;
        if (!(await avisarSistema(t, 'Abra os Alertas para ver a lista.'))) {
          mostrar({ titulo: t, tom: 'danger', href: '/alertas' });
        }
      }
    })();
  }, [data, mostrar]);
}
