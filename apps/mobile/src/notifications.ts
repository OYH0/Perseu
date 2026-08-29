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
 * Diferente do push remoto acima: não precisa de EAS, de projectId nem de
 * servidor. O app já está rodando, já descobriu o alerta crítico na consulta, e
 * só quer que ele apareça fora da tela quando o usuário está em outro aplicativo.
 *
 * Mantém a mesma disciplina do resto do módulo: `expo-notifications` só é
 * importado dinamicamente e apenas quando NÃO estamos no Expo Go — tocar no
 * módulo nativo lá derruba o app. Em Expo Go isto devolve `false` e quem chamou
 * cai no aviso interno, que funciona em qualquer ambiente.
 *
 * Nunca lança: um aviso que quebra a tela é pior que um aviso que não aparece.
 */
export async function notificarLocal(titulo: string, corpo: string): Promise<boolean> {
  if (!podeUsarPush()) return false; // Expo Go / ambiente desconhecido
  try {
    const Notifications = await import('expo-notifications');

    const { status } = await Notifications.getPermissionsAsync();
    if (status !== 'granted') return false; // permissão é pedida no login, não aqui

    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('alertas-criticos', {
        name: 'Alertas críticos',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
      });
    }

    await Notifications.scheduleNotificationAsync({
      content: {
        title: titulo,
        body: corpo,
        ...(Platform.OS === 'android' && { channelId: 'alertas-criticos' }),
      },
      trigger: null, // já
    });
    return true;
  } catch {
    return false;
  }
}
