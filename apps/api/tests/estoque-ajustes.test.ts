import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Governança de estoque (Fase 1): event sourcing + fluxo de aprovação.
 * Regra de ouro: o saldo só muda via movimentação APROVADA.
 */
describe('Estoque — ajustes/perdas com aprovação', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function criarItem(empresaId: string, qtd = 50) {
    const p = getPrisma();
    return p.itemEstoque.create({
      data: {
        empresaId, tipoEstoque: 'camara-fria', nome: 'Picanha', categoria: 'Bovina',
        quantidadeAtual: qtd, quantidadeMinima: 5, custoUnitario: 60,
      },
    });
  }

  it('STAFF cria ajuste de perda → fica PENDENTE e NÃO altera o saldo', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const token = await login(seed.staff.email, seed.staff.senha);

    const res = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${token}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'quebra', quantidade: 10, justificativa: 'Caiu no chão' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('pendente');

    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(depois!.quantidadeAtual)).toBe(50); // saldo intacto
  });

  it('ADMIN aprova o ajuste pendente → debita o saldo', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const criado = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 10, justificativa: 'Vencido' },
    });
    const ajusteId = criado.json().id;

    const aprov = await app.inject({
      method: 'PATCH', url: `/estoque/ajustes/${ajusteId}/aprovar`,
      headers: { authorization: `Bearer ${adminTk}` },
    });
    expect(aprov.statusCode).toBe(200);
    expect(aprov.json().status).toBe('aprovada');

    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(depois!.quantidadeAtual)).toBe(40); // 50 - 10
  });

  it('ADMIN recusa → saldo NÃO muda mas fica auditável como "recusada"', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const criado = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 10, justificativa: 'suspeito' },
    });
    const ajusteId = criado.json().id;

    const rec = await app.inject({
      method: 'PATCH', url: `/estoque/ajustes/${ajusteId}/recusar`,
      headers: { authorization: `Bearer ${adminTk}` },
      payload: { motivoRecusa: 'Não confere' },
    });
    expect(rec.statusCode).toBe(200);
    expect(rec.json().status).toBe('recusada');

    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(depois!.quantidadeAtual)).toBe(50); // intacto

    // continua no ledger para auditoria
    const extrato = await app.inject({
      method: 'GET', url: `/estoque/itens/${item.id}/extrato`,
      headers: { authorization: `Bearer ${adminTk}` },
    });
    expect(extrato.json().data.some((m: { status: string }) => m.status === 'recusada')).toBe(true);
  });

  it('STAFF não pode aprovar o próprio ajuste (403)', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);

    const criado = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'quebra', quantidade: 5, justificativa: 'teste de permissão' },
    });
    const res = await app.inject({
      method: 'PATCH', url: `/estoque/ajustes/${criado.json().id}/aprovar`,
      headers: { authorization: `Bearer ${staffTk}` },
    });
    expect(res.statusCode).toBe(403);
  });

  it('ADMIN registra ajuste → já entra APROVADO e debita na hora', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${adminTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'consumo_interno', quantidade: 8, justificativa: 'degustação' },
    });
    expect(res.json().status).toBe('aprovada');
    const depois = await getPrisma().itemEstoque.findUnique({ where: { id: item.id } });
    expect(Number(depois!.quantidadeAtual)).toBe(42);
  });

  it('não permite aprovar ajuste de saída maior que o saldo', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 5);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const criado = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 10, justificativa: 'estoque insuficiente' },
    });
    const res = await app.inject({
      method: 'PATCH', url: `/estoque/ajustes/${criado.json().id}/aprovar`,
      headers: { authorization: `Bearer ${adminTk}` },
    });
    expect(res.statusCode).toBe(400);
  });

  it('entrada/saída simples via /movimentacoes NÃO grava motivo (fica null no ledger)', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);

    const entrada = await app.inject({
      method: 'POST', url: '/estoque/movimentacoes',
      headers: { authorization: `Bearer ${token}` },
      payload: { itemId: item.id, tipo: 'entrada', quantidade: 12, data: new Date().toISOString(), responsavel: 'Compra NF 123' },
    });
    expect(entrada.statusCode).toBe(201);
    // O bug: antes herdava motivo='ajuste'. Agora movimentação comum não tem motivo.
    expect(entrada.json().motivo).toBeNull();

    const saida = await app.inject({
      method: 'POST', url: '/estoque/movimentacoes',
      headers: { authorization: `Bearer ${token}` },
      payload: { itemId: item.id, tipo: 'saida', quantidade: 4, data: new Date().toISOString(), responsavel: 'Caixa' },
    });
    expect(saida.json().motivo).toBeNull();

    const movs = await getPrisma().movimentacaoEstoque.findMany({ where: { itemId: item.id } });
    expect(movs).toHaveLength(2);
    expect(movs.every((m) => m.motivo === null)).toBe(true);
  });

  it('ajuste manual PRESERVA o motivo informado (não vira null)', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    const res = await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${adminTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'quebra', quantidade: 3, justificativa: 'caiu da bancada' },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().motivo).toBe('quebra');
    expect(res.json().referenceType).toBe('ajuste');
  });

  it('extrato distingue ajuste (com motivo) de movimentação simples (motivo null)', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    await app.inject({
      method: 'POST', url: '/estoque/movimentacoes',
      headers: { authorization: `Bearer ${adminTk}` },
      payload: { itemId: item.id, tipo: 'entrada', quantidade: 10, data: new Date().toISOString(), responsavel: 'Compra' },
    });
    await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${adminTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'perda', quantidade: 2, justificativa: 'vencido' },
    });

    const extrato = await app.inject({
      method: 'GET', url: `/estoque/itens/${item.id}/extrato`,
      headers: { authorization: `Bearer ${adminTk}` },
    });
    const data = extrato.json().data as { motivo: string | null; referenceType: string | null; tipo: string }[];
    const ajuste = data.find((m) => m.referenceType === 'ajuste');
    const simples = data.find((m) => m.referenceType === null);
    expect(ajuste?.motivo).toBe('perda');
    expect(simples?.motivo).toBeNull();
  });

  it('GET /estoque/ajustes?status=pendente lista a fila de aprovação', async () => {
    const seed = await seedSimples();
    const item = await criarItem(seed.empresa.id, 50);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    await app.inject({
      method: 'POST', url: '/estoque/ajustes',
      headers: { authorization: `Bearer ${staffTk}` },
      payload: { itemId: item.id, tipo: 'saida', motivo: 'quebra', quantidade: 3, justificativa: 'caiu da prateleira' },
    });

    const fila = await app.inject({
      method: 'GET', url: `/estoque/ajustes?empresaId=${seed.empresa.id}&status=pendente`,
      headers: { authorization: `Bearer ${adminTk}` },
    });
    expect(fila.statusCode).toBe(200);
    expect(fila.json().length).toBe(1);
    expect(fila.json()[0].createdBy.email).toBe(seed.staff.email);
  });

  it('ITENS MAIS MOVIMENTADOS: cobre todos os tipos, não só o da churrascaria', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const p = getPrisma();

    // Tenant que NÃO é churrascaria: tipos próprios, nenhum 'camara-fria'.
    const item = await p.itemEstoque.create({
      data: {
        empresaId: seed.empresa.id, tipoEstoque: 'smartphones', nome: 'iPhone 15',
        categoria: 'Apple', quantidadeAtual: 10, quantidadeMinima: 2, custoUnitario: 4200,
      },
    });
    await p.movimentacaoEstoque.create({
      data: { itemId: item.id, tipo: 'saida', quantidade: 3, motivo: 'venda', responsavel: 'Seed' },
    });

    const r = await app.inject({
      method: 'GET', url: `/estoque/itens-mais-movimentados?empresaId=${seed.empresa.id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(r.statusCode).toBe(200);
    const fatias = r.json() as { nome: string; percentual: number }[];
    // Antes o filtro 'camara-fria' estava cravado e isto vinha vazio.
    expect(fatias.map((f) => f.nome)).toContain('iPhone 15');

    // O recorte por tipo continua possível — como filtro de quem consulta.
    const outro = await app.inject({
      method: 'GET', url: `/estoque/itens-mais-movimentados?empresaId=${seed.empresa.id}&tipoEstoque=camara-fria`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(outro.json()).toEqual([]);

    // O caminho antigo continua respondendo (app instalado ainda o chama).
    const legado = await app.inject({
      method: 'GET', url: `/estoque/carnes-mais-usadas?empresaId=${seed.empresa.id}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(legado.statusCode).toBe(200);
    expect((legado.json() as { nome: string }[]).map((f) => f.nome)).toContain('iPhone 15');
  });
});
