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
