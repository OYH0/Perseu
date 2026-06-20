import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * Backup/Restore: export (JSON/ZIP) + histórico + import com remapeamento de IDs
 * (relacionamentos preservados na nova empresa), validação de integridade, RBAC
 * (master/admin; import master-only) e isolamento multiempresa.
 */
describe('Backup / Restore', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });

  // Semeia dados com relacionamentos para exercitar o remapeamento.
  async function semear(empresaId: string) {
    const p = getPrisma();
    const centro = await p.centroCusto.create({ data: { empresaId, nome: 'Operações' } });
    await p.despesa.create({ data: { empresaId, descricao: 'Aluguel', categoria: 'Fixas', dataVencimento: new Date('2026-06-01'), valor: 500, status: 'Pendente', centroCustoId: centro.id } });
    await p.receita.create({ data: { empresaId, descricao: 'Venda', categoria: 'Vendas', data: new Date('2026-06-02'), valor: 900, status: 'Recebida' } });
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 't', nome: 'Picanha', categoria: 'Carnes', quantidadeAtual: 10, quantidadeMinima: 1, custoUnitario: 50 } });
    await p.cliente.create({ data: { empresaId, nome: 'João', segmento: 'PF' } });
    await p.pedido.create({ data: { empresaId, numero: `PED-${empresaId.slice(0, 6)}`, tipo: 'Venda', data: new Date('2026-06-02'), valorTotal: 900, status: 'Entregue' } });
    return { centroId: centro.id };
  }

  it('gera backup, lista no histórico e baixa em JSON e ZIP', async () => {
    const seed = await seedSimples();
    await semear(seed.empresa.id);
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha);

    const criar = await app.inject({ method: 'POST', url: '/backups', headers: H(tk), payload: { empresaId: seed.empresa.id } });
    expect(criar.statusCode).toBe(201);
    expect(criar.json().totalRegistros).toBeGreaterThanOrEqual(5); // centro+despesa+receita+item+cliente+pedido

    const hist = await app.inject({ method: 'GET', url: `/backups?empresaId=${seed.empresa.id}`, headers: H(tk) });
    expect(hist.json()).toHaveLength(1);
    const id = hist.json()[0].id;

    const json = await app.inject({ method: 'GET', url: `/backups/${id}/download?formato=json`, headers: H(tk) });
    expect(json.statusCode).toBe(200);
    const env = JSON.parse(json.body);
    expect(env.empresa.nome).toBe('Empresa A');
    expect(env.entidades.despesas).toHaveLength(1);

    const zip = await app.inject({ method: 'GET', url: `/backups/${id}/download?formato=zip`, headers: H(tk) });
    expect(zip.statusCode).toBe(200);
    expect(zip.headers['content-type']).toContain('application/zip');
    expect(zip.rawPayload.slice(0, 2).toString('ascii')).toBe('PK'); // assinatura ZIP
  });

  it('restaura em NOVA empresa preservando relacionamentos (centro remapeado)', async () => {
    const seed = await seedSimples();
    const { centroId } = await semear(seed.empresa.id);
    const app = await getApp();
    const masterTk = await login(seed.master.email, seed.master.senha);

    const criar = await app.inject({ method: 'POST', url: '/backups', headers: H(masterTk), payload: { empresaId: seed.empresa.id } });
    const backupId = criar.json().id;

    const imp = await app.inject({ method: 'POST', url: '/backups/importar', headers: H(masterTk), payload: { backupId } });
    expect(imp.statusCode).toBe(201);
    const novaEmpresaId = imp.json().empresaId;
    expect(novaEmpresaId).not.toBe(seed.empresa.id);

    const p = getPrisma();
    // contagens batem na nova empresa
    expect(await p.despesa.count({ where: { empresaId: novaEmpresaId } })).toBe(1);
    expect(await p.receita.count({ where: { empresaId: novaEmpresaId } })).toBe(1);
    expect(await p.itemEstoque.count({ where: { empresaId: novaEmpresaId } })).toBe(1);
    expect(await p.centroCusto.count({ where: { empresaId: novaEmpresaId } })).toBe(1);

    // relacionamento preservado: a despesa restaurada aponta para o centro RESTAURADO (id novo)
    const despNova = await p.despesa.findFirst({ where: { empresaId: novaEmpresaId } });
    const centroNovo = await p.centroCusto.findFirst({ where: { empresaId: novaEmpresaId } });
    expect(despNova!.centroCustoId).toBe(centroNovo!.id);
    expect(despNova!.centroCustoId).not.toBe(centroId); // não aponta para o original

    // pedido.numero foi sufixado p/ não colidir no @unique
    const pedNovo = await p.pedido.findFirst({ where: { empresaId: novaEmpresaId } });
    expect(pedNovo!.numero).toMatch(/-R/);

    // dados originais intactos (restore é não-destrutivo)
    expect(await p.despesa.count({ where: { empresaId: seed.empresa.id } })).toBe(1);
  });

  it('valida integridade: JSON inválido e versão futura → 422', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.master.email, seed.master.senha);
    expect((await app.inject({ method: 'POST', url: '/backups/importar', headers: H(tk), payload: { conteudo: 'isso não é json' } })).statusCode).toBe(422);
    const futuro = JSON.stringify({ versao: 999, empresa: { nome: 'X' }, entidades: {} });
    expect((await app.inject({ method: 'POST', url: '/backups/importar', headers: H(tk), payload: { conteudo: futuro } })).statusCode).toBe(422);
  });

  it('RBAC: staff não gera backup; admin não importa (só master)', async () => {
    const seed = await seedSimples();
    await semear(seed.empresa.id);
    const app = await getApp();
    const staffTk = await login(seed.staff.email, seed.staff.senha);
    const adminTk = await login(seed.admin.email, seed.admin.senha);

    expect((await app.inject({ method: 'POST', url: '/backups', headers: H(staffTk), payload: { empresaId: seed.empresa.id } })).statusCode).toBe(403);

    const criar = await app.inject({ method: 'POST', url: '/backups', headers: H(adminTk), payload: { empresaId: seed.empresa.id } });
    expect(criar.statusCode).toBe(201);
    const importAdmin = await app.inject({ method: 'POST', url: '/backups/importar', headers: H(adminTk), payload: { backupId: criar.json().id } });
    expect(importAdmin.statusCode).toBe(403); // import é master-only
  });

  it('isola por empresa: admin de A não faz backup de B', async () => {
    const seed = await seedSimples();
    const app = await getApp();
    const tk = await login(seed.admin.email, seed.admin.senha); // admin só de A
    expect((await app.inject({ method: 'POST', url: '/backups', headers: H(tk), payload: { empresaId: seed.empresaB.id } })).statusCode).toBe(403);
  });
});
