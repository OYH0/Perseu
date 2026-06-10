import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Fase 8 — CRM comercial: Leads, Pipeline (Oportunidades), conversão e KPIs.
 */
describe('CRM — Leads & Pipeline', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function criarLead(token: string, empresaId: string, nome = 'Maria') {
    const app = await getApp();
    const res = await app.inject({
      method: 'POST', url: '/leads',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId, nome, origem: 'site', telefone: '(85) 99999-0000' },
    });
    return res;
  }

  it('cria lead com histórico "criado" e status novo', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const res = await criarLead(token, seed.empresa.id);
    expect(res.statusCode).toBe(201);
    expect(res.json().status).toBe('novo');

    const hist = await getPrisma().leadHistorico.findMany({ where: { leadId: res.json().id } });
    expect(hist.some((h) => h.evento === 'criado')).toBe(true);
  });

  it('muda status do lead e registra no histórico', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const lead = (await criarLead(token, seed.empresa.id)).json();

    const res = await app.inject({
      method: 'PATCH', url: `/leads/${lead.id}/status`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: 'qualificado', nota: 'Cliente quente' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().status).toBe('qualificado');
    const hist = await getPrisma().leadHistorico.findMany({ where: { leadId: lead.id, evento: 'status' } });
    expect(hist.length).toBe(1);
  });

  it('converte lead em cliente: cria Cliente e marca lead convertido', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const lead = (await criarLead(token, seed.empresa.id, 'João Convertido')).json();

    const res = await app.inject({
      method: 'POST', url: `/leads/${lead.id}/converter`,
      headers: { authorization: `Bearer ${token}` },
      payload: { segmento: 'PF' },
    });
    expect(res.statusCode).toBe(201);
    const cliente = res.json().cliente;
    expect(cliente.nome).toBe('João Convertido');
    expect(cliente.empresaId).toBe(seed.empresa.id);

    const leadAtualizado = await getPrisma().lead.findUnique({ where: { id: lead.id } });
    expect(leadAtualizado!.status).toBe('convertido');
    expect(leadAtualizado!.clienteId).toBe(cliente.id);
  });

  it('não converte o mesmo lead duas vezes (409)', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const lead = (await criarLead(token, seed.empresa.id)).json();
    await app.inject({ method: 'POST', url: `/leads/${lead.id}/converter`, headers: { authorization: `Bearer ${token}` }, payload: {} });
    const segunda = await app.inject({ method: 'POST', url: `/leads/${lead.id}/converter`, headers: { authorization: `Bearer ${token}` }, payload: {} });
    expect(segunda.statusCode).toBe(409);
  });

  it('move oportunidade de etapa no pipeline', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const op = (await app.inject({
      method: 'POST', url: '/oportunidades',
      headers: { authorization: `Bearer ${token}` },
      payload: { empresaId: seed.empresa.id, titulo: 'Evento corporativo', valorEstimado: 5000, probabilidade: 60 },
    })).json();

    const res = await app.inject({
      method: 'PATCH', url: `/oportunidades/${op.id}/etapa`,
      headers: { authorization: `Bearer ${token}` },
      payload: { etapa: 'proposta' },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json().etapa).toBe('proposta');
  });

  it('KPIs comerciais: taxa de conversão e receita ganha', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const p = getPrisma();
    // 2 leads, 1 convertido
    const l1 = (await criarLead(token, seed.empresa.id, 'L1')).json();
    await criarLead(token, seed.empresa.id, 'L2');
    await app.inject({ method: 'POST', url: `/leads/${l1.id}/converter`, headers: { authorization: `Bearer ${token}` }, payload: {} });
    // 1 oportunidade ganha de 3000
    await p.oportunidade.create({ data: { empresaId: seed.empresa.id, titulo: 'Ganha', etapa: 'fechado_ganho', valorEstimado: 3000, probabilidade: 100 } });

    const res = await app.inject({ method: 'GET', url: `/leads/kpis?empresaId=${seed.empresa.id}`, headers: { authorization: `Bearer ${token}` } });
    const k = res.json();
    expect(k.totalLeads).toBe(2);
    expect(k.convertidos).toBe(1);
    expect(k.taxaConversao).toBe(50);
    expect(k.receitaGanha).toBe(3000);
  });

  it('isolamento: admin de 1 empresa não vê leads de outra', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const masterTk = await login(seed.master.email, seed.master.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);
    // lead na empresa B (master tem acesso)
    await criarLead(masterTk, seed.empresaB.id, 'Lead da B');
    await criarLead(masterTk, seed.empresa.id, 'Lead da A');

    const res = await app.inject({ method: 'GET', url: '/leads?pageSize=100', headers: { authorization: `Bearer ${adminTk}` } });
    const empresas = new Set(res.json().data.map((l: { empresaId: string }) => l.empresaId));
    expect(empresas.size).toBe(1);
    expect([...empresas][0]).toBe(seed.empresa.id);
  });
});
