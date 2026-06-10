/**
 * AUTO Fase D — Notificações (canais de baixo nível).
 *
 * Dois canais, ambos *no-op seguros*: funcionam sem credencial (apenas registram
 * em log e retornam `{ enviado: false }`), e passam a enviar de verdade assim que
 * o cliente configurar as variáveis de ambiente. Nenhuma dependência nova — usamos
 * `fetch` (global no Node 18+).
 *
 * E-mail  → Resend (HTTP API).  Configurar: RESEND_API_KEY + EMAIL_FROM.
 * Push    → Expo Push API.      Não exige credencial; basta o device ter token.
 *
 * Importante: nada aqui lança erro para o chamador — falha de rede vira log +
 * `{ enviado: false }`, para nunca derrubar um job de automação.
 */

export interface ResultadoEnvio {
  enviado: boolean;
  motivo?: string;
  /** quantos destinos receberam (push pode ter vários) */
  enviados?: number;
}

/* ───────────────────────── E-mail (Resend) ───────────────────────── */

/** Lê as credenciais no momento da chamada (facilita testes e hot-reload). */
function configEmail() {
  const apiKey = process.env['RESEND_API_KEY'] ?? '';
  const from = process.env['EMAIL_FROM'] ?? '';
  return { apiKey, from, ok: Boolean(apiKey && from) };
}

export function provedorEmailConfigurado(): boolean {
  return configEmail().ok;
}

export interface EmailInput {
  para: string | string[];
  assunto: string;
  html?: string;
  texto?: string;
}

export async function enviarEmail(input: EmailInput): Promise<ResultadoEnvio> {
  const { apiKey, from, ok } = configEmail();
  const destinatarios = (Array.isArray(input.para) ? input.para : [input.para]).filter(Boolean);

  if (destinatarios.length === 0) return { enviado: false, motivo: 'sem-destinatario' };
  if (!ok) {
    // No-op silencioso: o canal ainda não foi conectado pelo cliente.
    console.log(`[notify:email] no-op (sem RESEND_API_KEY/EMAIL_FROM) → "${input.assunto}" para ${destinatarios.join(', ')}`);
    return { enviado: false, motivo: 'sem-credencial' };
  }

  try {
    const resp = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        from,
        to: destinatarios,
        subject: input.assunto,
        html: input.html ?? undefined,
        text: input.texto ?? (input.html ? undefined : input.assunto),
      }),
    });
    if (!resp.ok) {
      const corpo = await resp.text().catch(() => '');
      console.error(`[notify:email] Resend respondeu ${resp.status}: ${corpo.slice(0, 200)}`);
      return { enviado: false, motivo: `http-${resp.status}` };
    }
    return { enviado: true, enviados: destinatarios.length };
  } catch (e) {
    console.error('[notify:email] falha de rede:', (e as Error).message);
    return { enviado: false, motivo: 'erro-rede' };
  }
}

/* ───────────────────────── Push (Expo) ───────────────────────── */

const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';

/** Token de push válido do Expo: `ExponentPushToken[...]` ou `ExpoPushToken[...]`. */
export function tokenPushValido(token: string | null | undefined): boolean {
  if (!token) return false;
  return /^Expo(nent)?PushToken\[.+\]$/.test(token.trim());
}

export interface PushInput {
  tokens: Array<string | null | undefined>;
  titulo: string;
  corpo: string;
  data?: Record<string, unknown>;
}

export async function enviarPush(input: PushInput): Promise<ResultadoEnvio> {
  const validos = Array.from(new Set(input.tokens.filter(tokenPushValido) as string[]));
  if (validos.length === 0) return { enviado: false, motivo: 'sem-token' };

  const mensagens = validos.map((to) => ({
    to,
    sound: 'default',
    title: input.titulo,
    body: input.corpo,
    data: input.data ?? {},
    priority: 'high',
  }));

  try {
    const resp = await fetch(EXPO_PUSH_URL, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify(mensagens),
    });
    if (!resp.ok) {
      const corpo = await resp.text().catch(() => '');
      console.error(`[notify:push] Expo respondeu ${resp.status}: ${corpo.slice(0, 200)}`);
      return { enviado: false, motivo: `http-${resp.status}` };
    }
    return { enviado: true, enviados: validos.length };
  } catch (e) {
    console.error('[notify:push] falha de rede:', (e as Error).message);
    return { enviado: false, motivo: 'erro-rede' };
  }
}
