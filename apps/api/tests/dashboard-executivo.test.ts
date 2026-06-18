import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Sprint 4 — Dashboard Executivo: agregações (risco, top clientes/fornecedores/
 * categorias/centros, agenda financeira) sobre os dados já existentes.
 */
describe('Dashboard Executivo — agregações', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const dias = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d; };

  it('risco, tops e agenda refletem os dados', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const headers = { authorization: `Bearer ${token}` };
    const emp = seed.empresa.id;
    const p = getPrisma();

    const forn = await p.fornecedor.create({ data: { empresaId: emp, nome: 'Fornecedor F', categoria: 'X' } });
    const cli = await p.cliente.create({ data: { empresaId: emp, nome: 'Cliente C', segmento: 'PF' } });

    await p.despesa.createMany({ data: [
      // vencida (a pagar em atraso)
      { empresaId: emp, descricao: 'Vencida', categoria: 'Insumos', centroCusto: 'CD', fornecedorId: forn.id, dataVencimento: dias(-10), valor: 500, status: 'Pendente' },
      // futura com previsão (agenda + saída prevista)
      { empresaId: emp, descricao: 'Futura', categoria: 'Insumos', centroCusto: 'CD', fornecedorId: forn.id, dataVencimento: dias(3), dataPrevistaPagamento: dias(3), valor: 1000, status: 'Pendente' },
    ] });
    await p.receita.createMany({ data: [
      // vencida (inadimplência)
      { empresaId: emp, descricao: 'Receber atraso', categoria: 'Vendas', clienteId: cli.id, data: dias(-5), valor: 800, status: 'Pendente' },
      // futura com previsão (agenda)
      { empresaId: emp, descricao: 'Receber futuro', categoria: 'Vendas', clienteId: cli.id, data: dias(5), dataPrevistaRecebimento: dias(5), valor: 1200, status: 'Pendente' },
    ] });

    const r = (await app.inject({ method: 'GET', url: `/financeiro/dashboard-executivo?empresaId=${emp}`, headers })).json();

    // Risco
    expect(r.risco.contasVencidas).toBe(1);
    expect(r.risco.valorVencido).toBe(500);
    expect(r.risco.recebimentosVencidos).toBe(1);
    expect(r.risco.valorAReceberVencido).toBe(800);

    // Tops
    expect(r.topFornecedores[0]).toEqual({ label: 'Fornecedor F', total: 1500 });
    expect(r.topClientes[0]).toEqual({ label: 'Cliente C', total: 2000 });
    expect(r.topCategorias.find((c: { label: string }) => c.label === 'Insumos').total).toBe(1500);
    expect(r.topCentrosCusto[0]).toEqual({ label: 'CD', total: 1500 });

    // Agenda (eventos futuros): a pagar daqui 3, a receber daqui 5 (ordenado por data)
    expect(r.agenda).toHaveLength(2);
    expect(r.agenda[0].tipo).toBe('pagar');
    expect(r.agenda[0].dias).toBe(3);
    expect(r.agenda[1].tipo).toBe('receber');
    expect(r.agenda[1].dias).toBe(5);
  });

  it('exige empresaId e valida escopo', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.admin.email, seed.admin.senha);
    const headers = { authorization: `Bearer ${token}` };
    expect((await app.inject({ method: 'GET', url: '/financeiro/dashboard-executivo', headers })).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: `/financeiro/dashboard-executivo?empresaId=${seed.empresaB.id}`, headers })).statusCode).toBe(403);
  });
});
