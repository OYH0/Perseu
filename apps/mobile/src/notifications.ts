/**
 * AUTO Fase D — Push no celular (Expo Notifications).
 *
 * IMPORTANTE: o Expo Go (SDK 53+) REMOVEU o push remoto. Por isso este módulo
 * NUNCA importa `expo-notifications` no topo — fazê-lo quebraria o app inteiro no
 * Expo Go. Em vez disso detectamos o ambiente em runtime e só carregamos o módulo
 * (import dinâmico) quando rodando num dev/standalone build. Tudo é no-op seguro:
 * sem permissão, sem device físico, sem projectId (EAS) ou em Expo Go, o registro
 * simplesmente não acontece — e nunca lança para o chamador.
 */
import { Platform } from 'react-native';
import Constants from 'expo-constants';
import { api } from './api';

/**
 * Detecta o Expo Go de forma robusta. `appOwnership === 'expo'` é o sinal mais
 * confiável (presente em todas as versões); `executionEnvironment === 'storeClient'`
 * é o reforço moderno. Em alguns aparelhos o executionEnvironment vem vazio — por
 * isso NÃO dá pra confiar só nele (foi o que deixou o push tentar carregar o módulo
 * nativo de notificações dentro do Expo Go e disparar "requires newer Expo Go").
 */
function ehExpoGo(): boolean {
  const c = Constants as { appOwnership?: string | null; executionEnvironment?: string };
  return c.appOwnership === 'expo' || c.executionEnvironment === 'storeClient';
}

/**
 * Push remoto só funciona em build real (dev-client/standalone/bare), NUNCA no Expo Go.
 * Abordagem afirmativa: só liga quando temos CERTEZA de que é build real. Em Expo Go
 * ou ambiente desconhecido (campos vazios) fica desligado — assim nunca tocamos o
 * módulo nativo de notificações onde ele não existe.
 */
function podeUsarPush(): boolean {
  if (ehExpoGo()) return false;
  const env = (Constants as { executionEnvironment?: string }).executionEnvironment;
  return env === 'standalone' || env === 'bare';
}

function resolverProjectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? (Constants as { easConfig?: { projectId?: string } }).easConfig?.projectId;
}

/** Pede permissão, obtém o token do Expo e registra na API. Best-effort. */
export async function registrarPushToken(): Promise<void> {
  if (!podeUsarPush()) return; // Expo Go → no-op silencioso (push remoto indisponível)
  try {
    // Imports dinâmicos: só avaliados em dev/standalone build, nunca no Expo Go.
    const Device = await import('expo-device');
    const Notifications = await import('expo-notifications');

    // Como exibir a notificação com o app aberto.
    Notifications.setNotificationHandler({
      handleNotification: async () =>
        ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }) as unknown as import('expo-notifications').NotificationBehavior,
    });

    if (!Device.isDevice) return; // push não funciona em emulador

    const { status: atual } = await Notifications.getPermissionsAsync();
    let status = atual;
    if (status !== 'granted') {
      const pedido = await Notifications.requestPermissionsAsync();
      status = pedido.status;
    }
    if (status !== 'granted') return;

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('default', {
        name: 'Alertas',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    const projectId = resolverProjectId();
    const { data: token } = await Notifications.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
    if (token) await api.post('/auth/push-token', { token });
  } catch (e) {
    // Sem EAS/projectId, sem permissão ou offline: apenas ignora.
    console.log('[push] não registrado:', (e as Error)?.message ?? e);
  }
}

/** Remove o token deste device na API (ao sair). Best-effort — não usa expo-notifications. */
export async function limparPushToken(): Promise<void> {
  try {
    await api.post('/auth/push-token', { token: null });
  } catch {
    /* ignore */
  }
}

/**
 * Notificação LOCAL — a bandeja do aparelho, disparada pelo próprio app.
 *
 * ── Por que NÃO usa o mesmo gate do push ──
 *
 * A primeira versão ficou atrás de `podeUsarPush()`, e com isso não aparecia no
 * Expo Go — que é onde o app roda hoje. O gate estava errado: são capacidades
 * DIFERENTES. O que o Expo Go removeu (SDK 53+) foi o push REMOTO, que depende de
 * token, projectId EAS e de um servidor mandando a mensagem. Notificação local é
 * o app pedindo ao próprio sistema para mostrar algo agora — sem token, sem
 * servidor, sem EAS.
 *
 * Então aqui a política é tentar e absorver a falha, em vez de decidir de
 * antemão: o import é dinâmico (nunca no topo, para não tocar o módulo nativo em
 * ambiente que não o tem) e TUDO está dentro de um try. Onde não funcionar,
 * devolve `false` e quem chamou mostra o aviso dentro do app.
 *
 * ── MEDIDO NO EXPO GO (SDK 56, emulador Android 16, 2026-08-29) ──
 *
 * O módulo importa sem quebrar, mas vem VAZIO: `scheduleNotificationAsync`,
 * `presentNotificationAsync`, `setNotificationChannelAsync` e `AndroidImportance`
 * são todos `undefined`. Não é falta de permissão nem de canal — não há o que
 * chamar. Portanto: **notificação de sistema no celular exige development build**
 * (ou standalone); no Expo Go o aviso interno é o único canal possível, e este
 * arquivo devolve `false` para que ele assuma. Não adianta insistir em código.
 *
 * Nunca lança: um aviso que quebra a tela é pior que um aviso que não aparece.
 */
export async function notificarLocal(titulo: string, corpo: string): Promise<boolean> {
  try {
    const Notifications = await import('expo-notifications');
    // A checagem de permissão é BEST-EFFORT, e isso não é desleixo: no Expo Go a
    // própria API de permissões lança o erro de "push removido do Expo Go" —
    // tratar isso como negativa faria o app desistir de uma notificação local que
    // ele consegue postar. Se a consulta falha, seguimos e deixamos o SISTEMA
    // decidir: sem permissão ele descarta, e o chamador cai no aviso interno.
    let permitido = true;
    try {
      const { status } = await Notifications.getPermissionsAsync();
      permitido = status === 'granted';
    } catch {
      permitido = true; // API indisponível ≠ permissão negada
    }
    if (!permitido) return false;

    // Canal próprio no Android, para o aviso sair com prioridade alta e vibração.
    // Isolado num try porque no Expo Go `AndroidImportance` vem UNDEFINED — e a
    // exceção disso derrubava a função inteira ANTES de agendar, ou seja, o canal
    // (um detalhe de apresentação) impedia a notificação (o essencial). Se falhar,
    // segue sem canal e o sistema usa o padrão.
    let canal: string | undefined;
    if (Platform.OS === 'android') {
      try {
        const alta = Notifications.AndroidImportance?.HIGH ?? 4; // 4 = IMPORTANCE_HIGH
        await Notifications.setNotificationChannelAsync('alertas-criticos', {
          name: 'Alertas críticos',
          importance: alta,
          vibrationPattern: [0, 250, 250, 250],
        });
        canal = 'alertas-criticos';
      } catch {
        canal = undefined;
      }
    }

    await Notifications.scheduleNotificationAsync({
      content: { title: titulo, body: corpo, ...(canal && { channelId: canal }) },
      trigger: null, // já
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Prepara o canal local: permissão + como exibir com o app aberto.
 *
 * Chamado no login, junto do registro de push. Separado dele de propósito —
 * o push exige build real, este funciona em qualquer ambiente que tenha o módulo.
 * `shouldShowBanner` é o que faz o aviso aparecer POR CIMA da tela mesmo com o
 * app em primeiro plano, que é o comportamento de qualquer outro aplicativo.
 */
export async function prepararNotificacoes(): Promise<void> {
  try {
    const Notifications = await import('expo-notifications');

    Notifications.setNotificationHandler({
      handleNotification: async () =>
        ({
          shouldShowAlert: true,
          shouldPlaySound: true,
          shouldSetBadge: false,
          shouldShowBanner: true,
          shouldShowList: true,
        }) as unknown as import('expo-notifications').NotificationBehavior,
    });

    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') await Notifications.requestPermissionsAsync();
  } catch {
    /* ambiente sem o módulo nativo: o aviso interno cobre */
  }
}
