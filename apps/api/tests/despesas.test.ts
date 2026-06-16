import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

describe('Despesas — KPIs + juros (§4.1)', () => {
  beforeAll(async () => {
    await getApp();
  });
  afterAll(async () => {
    await closeAll();
  });
  beforeEach(async () => {
    await resetDb();
  });

  it('agrega total/pagas/atrasadas e calcula juros sobre Pendentes-vencidas + Atrasadas', async () => {
    // Spec §4.1: "atrasadas" = dataVencimento < hoje E status ≠ Pago.
    // Status 'Pendente' com data passada também é considerada atrasada (estaAtrasado=true).
    const seed = await seedSimples();
    const p = getPrisma();
    const dataPassada = new Date(2026, 0, 15);
    const dataAntiga = new Date(2026, 1, 1);

    await p.despesa.createMany({
      data: [
        { empresaId: seed.empresa.id, descricao: 'Paga', categoria: 'Fixas', dataVencimento: dataPassada, valor: 1000, status: 'Pago' },
        { empresaId: seed.empresa.id, descricao: 'Pendente-vencida', categoria: 'Fixas', dataVencimento: dataAntiga, valor: 200, status: 'Pendente' },
        { empresaId: seed.empresa.id, descricao: 'Atrasada1', categoria: 'Insumos', dataVencimento: dataPassada, valor: 500, status: 'Atrasado' },
        { empresaId: seed.empresa.id, descricao: 'Atrasada2', categoria: 'Insumos', dataVencimento: dataPassada, valor: 300, status: 'Atrasado' },
      ],
    });

    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'GET',
      url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    const k = res.json();
    expect(k.total).toBe(2000);
    expect(k.pagas).toBe(1000);
    // 3 itens atrasados (2 Atrasado + 1 Pendente-vencida)
    expect(k.atrasadas).toBe(1000);
    expect(k.quantidadeAtrasadas).toBe(3);
    expect(k.jurosAplicados).toBeGreaterThan(0);
  });

  it('despesas pagas não geram juros mesmo com data vencida', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    // Despesa antiga PAGA — não deve gerar juros (erro #21.1)
    await p.despesa.create({
      data: {
        empresaId: seed.empresa.id,
        descricao: 'Paga antiga',
        categoria: 'Fixas',
        dataVencimento: new Date(2026, 0, 15),
        valor: 1000,
        status: 'Pago',
      },
    });

    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'GET',
      url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.json().jurosAplicados).toBe(0);
  });

  it('filtro na tabela não afeta os KPIs (§21.2)', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.despesa.createMany({
      data: [
        { empresaId: seed.empresa.id, descricao: 'A', categoria: 'Fixas', dataVencimento: new Date('2026-03-01'), valor: 100, status: 'Pago' },
        { empresaId: seed.empresa.id, descricao: 'B', categoria: 'Variáveis', dataVencimento: new Date('2026-03-01'), valor: 200, status: 'Pago' },
        { empresaId: seed.empresa.id, descricao: 'C', categoria: 'Insumos', dataVencimento: new Date('2026-03-01'), valor: 300, status: 'Pago' },
      ],
    });

    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    // KPI sem filtro
    const kpi = await app.inject({
      method: 'GET',
      url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(kpi.json().total).toBe(600);

    // Lista com filtro categoria=Fixas — tabela deve trazer 1 item, mas KPI continua somando todas
    const lista = await app.inject({
      method: 'GET',
      url: `/despesas?empresaId=${seed.empresa.id}&categoria=Fixas`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(lista.json().total).toBe(1);

    // chama KPI de novo — deve continuar 600
    const kpi2 = await app.inject({
      method: 'GET',
      url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(kpi2.json().total).toBe(600);
  });

  it('despesa cancelada não entra no cálculo de juros nem no total', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.despesa.create({
      data: {
        empresaId: seed.empresa.id,
        descricao: 'Cancelada',
        categoria: 'Fixas',
        dataVencimento: new Date(2026, 0, 15),
        valor: 1000,
        status: 'Cancelado',
      },
    });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'GET',
      url: `/despesas/kpis?empresaId=${seed.empresa.id}&periodo=ano`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.json().total).toBe(0);
    expect(res.json().jurosAplicados).toBe(0);
  });

  it('valor 0 é rejeitado pela validação ao criar despesa', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);

    const res = await app.inject({
      method: 'POST',
      url: '/despesas',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        empresaId: seed.empresa.id,
        descricao: 'Teste',
        categoria: 'Fixas',
        dataVencimento: '2026-06-01',
        valor: 0,
      },
    });
    expect(res.statusCode).toBe(400);
  });
});

describe('Despesas — financeiro avançado (P0+P1)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('status Parcelado gera N despesas Pendentes numeradas, mesmo grupo e soma exata', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'POST', url: '/despesas', headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, descricao: 'Equipamento', categoria: 'Variáveis', dataVencimento: '2026-06-10', valor: 12000, status: 'Parcelado', parcelas: 6 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().parcelado).toBe(true);
    expect(res.json().parcelas).toBe(6);

    const todas = await getPrisma().despesa.findMany({ where: { empresaId: seed.empresa.id }, orderBy: { parcelaNumero: 'asc' } });
    expect(todas).toHaveLength(6);
    expect(todas.every((d) => d.status === 'Pendente')).toBe(true);
    expect(todas[0]!.descricao).toContain('(1/6)');
    expect(todas[0]!.parcelaTotal).toBe(6);
    expect(todas.every((d) => d.grupoParcelamento && d.grupoParcelamento === todas[0]!.grupoParcelamento)).toBe(true);
    const soma = todas.reduce((s, d) => s + Number(d.valor), 0);
    expect(Math.round(soma * 100) / 100).toBe(12000);
  });

  it('status Pago calcula valorPago = valor + juros + multa − desconto e carimba pagamento', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'POST', url: '/despesas', headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, descricao: 'Conta de energia', categoria: 'Fixas', subcategoria: 'Energia', dataVencimento: '2026-06-01', valor: 5000, status: 'Pago', juros: 150, multa: 50, desconto: 0, formaPagamento: 'PIX', contaBanco: 'Banco X', dataPagamento: '2026-06-05' },
    });
    expect(res.statusCode).toBe(201);
    const d = res.json();
    expect(Number(d.valorPago)).toBe(5200);
    expect(d.formaPagamento).toBe('PIX');
    expect(d.dataPagamento).toBeTruthy();
  });

  it('vincula fornecedor, centro de custo e subcategoria', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const forn = await p.fornecedor.create({ data: { empresaId: seed.empresa.id, nome: 'Açougue X', categoria: 'Carnes' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({
      method: 'POST', url: '/despesas', headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, descricao: 'Compra de carne', categoria: 'Insumos', subcategoria: 'Carnes', centroCusto: 'Câmara Fria', fornecedorId: forn.id, dataVencimento: '2026-06-01', valor: 8000 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().fornecedorId).toBe(forn.id);
    expect(res.json().centroCusto).toBe('Câmara Fria');
    expect(res.json().subcategoria).toBe('Carnes');
  });

  it('editar uma despesa Pendente para Pago recalcula o valorPago', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    const d = await p.despesa.create({ data: { empresaId: seed.empresa.id, descricao: 'X', categoria: 'Fixas', dataVencimento: new Date('2026-06-01'), valor: 1000, status: 'Pendente' } });
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await app.inject({ method: 'PUT', url: `/despesas/${d.id}`, headers: { authorization: `Bearer ${token}` }, payload: { status: 'Pago', multa: 100 } });
    expect(res.statusCode).toBe(200);
    expect(Number(res.json().valorPago)).toBe(1100);
    expect(res.json().dataPagamento).toBeTruthy();
  });
});
