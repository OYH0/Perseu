import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Fase 6 — Auditoria. Ações sensíveis devem gerar AuditLog;
 * campos sensíveis sanitizados; leitura restrita ao master.
 */
describe('Auditoria — trilha de ações', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('login gera registro de auditoria (acao=login, modulo=auth)', async () => {
    const seed = await seedSimples();
    await login(seed.master.email, seed.master.senha);

    const logs = await getPrisma().auditLog.findMany({ where: { acao: 'login' } });
    expect(logs.length).toBeGreaterThanOrEqual(1);
    expect(logs[0]!.modulo).toBe('auth');
    expect(logs[0]!.usuarioEmail).toBe(seed.master.email);
  });

  it('criar despesa gera AuditLog create com snapshot "depois"', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    await app.inject({
      method: 'POST', url: '/despesas',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, descricao: 'Conta de luz', categoria: 'Fixas', dataVencimento: '2026-06-10', valor: 300 },
    });

    const logs = await getPrisma().auditLog.findMany({ where: { modulo: 'despesa', acao: 'create' } });
    expect(logs.length).toBe(1);
    expect(logs[0]!.empresaId).toBe(seed.empresa.id);
    expect((logs[0]!.depois as { descricao?: string }).descricao).toBe('Conta de luz');
  });

  it('editar despesa registra antes E depois', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const criada = await app.inject({
      method: 'POST', url: '/despesas',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, descricao: 'Água', categoria: 'Fixas', dataVencimento: '2026-06-10', valor: 100 },
    });
    const id = criada.json().id;
    await app.inject({
      method: 'PUT', url: `/despesas/${id}`,
      headers: { authorization: `Bearer ${token}` },
      payload: { valor: 150 },
    });
    const log = await getPrisma().auditLog.findFirst({ where: { modulo: 'despesa', acao: 'update' } });
    expect(log).not.toBeNull();
    expect(Number((log!.antes as { valor: number }).valor)).toBe(100);
    expect(Number((log!.depois as { valor: number }).valor)).toBe(150);
  });

  it('GET /admin/auditoria é restrito ao master (staff → 403)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const res = await app.inject({
      method: 'GET', url: '/admin/auditoria',
      headers: { authorization: `Bearer ${staffTk}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('aprovar ajuste de estoque gera AuditLog approve', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const item = await p.itemEstoque.create({
      data: { empresaId: seed.empresa.id, tipoEstoque: 'camara-fria', nome: 'Costela', categoria: 'Bovina', quantidadeAtual: 20, quantidadeMinima: 2, custoUnitario: 40 },
    });
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const masterTk = await login(seed.master.email, seed.master.senha);

    const aj = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'quebra', quantidade: 5, justificativa: 'caixa danificada' },
    });
    await app.inject({
      method: 'PATCH', url: `/estoque/ajustes/${aj.json().id}/aprovar`,
      headers: { authorization: `Bearer ${masterTk}` },
    });

    const log = await p.auditLog.findFirst({ where: { modulo: 'estoque-ajuste', acao: 'approve' } });
    expect(log).not.toBeNull();
    expect(log!.entidadeId).toBe(aj.json().id);
  });
});
