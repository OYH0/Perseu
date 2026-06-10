import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach, vi } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, closeAll, type SeedSimples } from './helpers';
import { tokenPushValido, enviarEmail, enviarPush, provedorEmailConfigurado } from '../src/modules/notify/notify.service';
import { donosDaEmpresa, notificarAlertasCriticos, enviarResumoDiario } from '../src/modules/notify/notificacoes.service';

/**
 * AUTO Fase D — Notificações.
 * Canais são no-op seguros (sem credencial → não envia, não quebra). A orquestração
 * respeita as flags por empresa e notifica cada alerta crítico uma única vez.
 */

const TOKEN_A = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const TOKEN_B = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';

async function criarAlertaCritico(empresaId: string, titulo = 'Item X em ruptura') {
  return getPrisma().alerta.create({
    data: {
      empresaId,
      severidade: 'critico',
      fonte: 'estoque',
      titulo,
      descricao: 'estoque zerado',
      chaveUnica: `${empresaId}:estoque:${Math.random()}:${Date.now()}`,
    },
  });
}

async function setFlags(empresaId: string, automacoes: Record<string, unknown>) {
  await getPrisma().empresaConfig.upsert({
    where: { empresaId },
    create: { empresaId, automacoes },
    update: { automacoes },
  });
}

function mockFetchOk() {
  return vi.spyOn(globalThis, 'fetch').mockResolvedValue({
    ok: true,
    status: 200,
    text: async () => '{}',
  } as Response);
}

describe('notify.service — canais no-op seguros', () => {
  afterEach(() => {
    delete process.env['RESEND_API_KEY'];
    delete process.env['EMAIL_FROM'];
    vi.restoreAllMocks();
  });

  it('valida formato do token de push do Expo', () => {
    expect(tokenPushValido('ExponentPushToken[xxxxx]')).toBe(true);
    expect(tokenPushValido('ExpoPushToken[yyyyy]')).toBe(true);
    expect(tokenPushValido('abc123')).toBe(false);
    expect(tokenPushValido('')).toBe(false);
    expect(tokenPushValido(null)).toBe(false);
    expect(tokenPushValido(undefined)).toBe(false);
  });

  it('enviarEmail sem credencial é no-op (não lança)', async () => {
    const r = await enviarEmail({ para: 'dono@x.com', assunto: 'Oi' });
    expect(r.enviado).toBe(false);
    expect(r.motivo).toBe('sem-credencial');
    expect(provedorEmailConfigurado()).toBe(false);
  });

  it('enviarEmail sem destinatário retorna sem-destinatario', async () => {
    const r = await enviarEmail({ para: [], assunto: 'Oi' });
    expect(r.enviado).toBe(false);
    expect(r.motivo).toBe('sem-destinatario');
  });

  it('enviarPush sem token válido é no-op', async () => {
    const r = await enviarPush({ tokens: ['nope', null, undefined], titulo: 'T', corpo: 'C' });
    expect(r.enviado).toBe(false);
    expect(r.motivo).toBe('sem-token');
  });

  it('enviarEmail com credencial chama o provedor (Resend)', async () => {
    process.env['RESEND_API_KEY'] = 're_teste';
    process.env['EMAIL_FROM'] = 'Sistema <no@x.com>';
    const spy = mockFetchOk();
    const r = await enviarEmail({ para: 'dono@x.com', assunto: 'Oi', texto: 'corpo' });
    expect(r.enviado).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]![0])).toContain('api.resend.com');
  });

  it('enviarPush com token válido chama a API do Expo', async () => {
    const spy = mockFetchOk();
    const r = await enviarPush({ tokens: [TOKEN_A, TOKEN_B, TOKEN_A], titulo: 'T', corpo: 'C' });
    expect(r.enviado).toBe(true);
    expect(r.enviados).toBe(2); // dedup
    expect(String(spy.mock.calls[0]![0])).toContain('exp.host');
  });
});

describe('notificarAlertasCriticos / resumo diário', () => {
  let seed: SeedSimples;

  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => {
    await resetDb();
    seed = await seedSimples();
  });
  afterEach(() => {
    delete process.env['RESEND_API_KEY'];
    delete process.env['EMAIL_FROM'];
    vi.restoreAllMocks();
  });

  it('donosDaEmpresa retorna admin e master, nunca staff', async () => {
    const donos = await donosDaEmpresa(seed.empresa.id);
    const emails = donos.map((d) => d.email).sort();
    expect(emails).toEqual([seed.admin.email, seed.master.email].sort());
    expect(emails).not.toContain(seed.staff.email);
  });

  it('processa só alertas críticos (ignora atenção)', async () => {
    await criarAlertaCritico(seed.empresa.id);
    await getPrisma().alerta.create({
      data: { empresaId: seed.empresa.id, severidade: 'atencao', fonte: 'estoque', titulo: 'quase', descricao: 'x', chaveUnica: `k-${Date.now()}` },
    });
    const r = await notificarAlertasCriticos();
    expect(r.alertasNotificados).toBe(1);
  });

  it('marca notificadoEm e é idempotente (não renotifica)', async () => {
    await criarAlertaCritico(seed.empresa.id);
    await setFlags(seed.empresa.id, {}); // canais desligados
    const r1 = await notificarAlertasCriticos();
    expect(r1.alertasNotificados).toBe(1);
    expect(r1.empresasNotificadas).toBe(0); // nenhum canal ligado → nada enviado
    const r2 = await notificarAlertasCriticos();
    expect(r2.alertasNotificados).toBe(0);
  });

  it('canais desligados não chamam fetch, mas marcam o alerta como tratado', async () => {
    const a = await criarAlertaCritico(seed.empresa.id);
    await setFlags(seed.empresa.id, { pushAlertas: false, emailAlertas: false });
    const spy = mockFetchOk();
    await notificarAlertasCriticos();
    expect(spy).not.toHaveBeenCalled();
    const atual = await getPrisma().alerta.findUnique({ where: { id: a.id } });
    expect(atual!.notificadoEm).not.toBeNull();
  });

  it('pushAlertas ligado + token do dono → envia push (Expo)', async () => {
    await criarAlertaCritico(seed.empresa.id);
    await setFlags(seed.empresa.id, { pushAlertas: true });
    await getPrisma().usuario.update({ where: { id: seed.admin.id }, data: { expoPushToken: TOKEN_A } });
    await getPrisma().usuario.update({ where: { id: seed.master.id }, data: { expoPushToken: TOKEN_B } });
    const spy = mockFetchOk();
    const r = await notificarAlertasCriticos();
    expect(spy).toHaveBeenCalledTimes(1);
    expect(String(spy.mock.calls[0]![0])).toContain('exp.host');
    expect(r.pushEnviados).toBe(2);
    expect(r.empresasNotificadas).toBe(1);
  });

  it('emailAlertas ligado + credencial → envia e-mail (Resend)', async () => {
    process.env['RESEND_API_KEY'] = 're_teste';
    process.env['EMAIL_FROM'] = 'Sistema <no@x.com>';
    await criarAlertaCritico(seed.empresa.id);
    await setFlags(seed.empresa.id, { emailAlertas: true });
    const spy = mockFetchOk();
    const r = await notificarAlertasCriticos();
    expect(spy).toHaveBeenCalled();
    expect(String(spy.mock.calls[0]![0])).toContain('api.resend.com');
    expect(r.emailsEnviados).toBeGreaterThan(0);
  });

  it('resumo diário não envia quando a flag está desligada', async () => {
    const r = await enviarResumoDiario();
    expect(r.empresasResumo).toBe(0);
    expect(r.emailsEnviados).toBe(0);
  });

  it('resumo diário com flag + dados + credencial → envia e-mail', async () => {
    process.env['RESEND_API_KEY'] = 're_teste';
    process.env['EMAIL_FROM'] = 'Sistema <no@x.com>';
    await setFlags(seed.empresa.id, { emailResumo: true });
    await getPrisma().despesa.create({
      data: { empresaId: seed.empresa.id, descricao: 'Aluguel', categoria: 'Fixo', valor: 1000, dataVencimento: new Date(), status: 'Pendente' },
    });
    const spy = mockFetchOk();
    const r = await enviarResumoDiario();
    expect(spy).toHaveBeenCalled();
    expect(r.empresasResumo).toBe(1);
  });

  it('resumo diário não envia e-mail vazio (sem despesas/alertas/itens)', async () => {
    process.env['RESEND_API_KEY'] = 're_teste';
    process.env['EMAIL_FROM'] = 'Sistema <no@x.com>';
    await setFlags(seed.empresa.id, { emailResumo: true });
    const spy = mockFetchOk();
    const r = await enviarResumoDiario();
    expect(spy).not.toHaveBeenCalled();
    expect(r.empresasResumo).toBe(0);
  });
});
