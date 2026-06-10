import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';

let token = '';
let produtoId = '';
let caixaId = '';
const SUP = 'SUPX';
const SUPPIN = '4321';

async function criarSupervisor() {
  const pinHash = await bcrypt.hash(SUPPIN, 4);
  await getPrisma().operadorPdv.create({ data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Sup', codigo: SUP, pinHash, ativo: true, papel: 'supervisor', supervisor: true, empresas: [{ id: EMP, nome: 'Loja Teste' }] } });
}
async function tokenSup(acao: string) {
  const app = await getApp();
  const r = await app.inject({ method: 'POST', url: '/auth/supervisor', headers: { authorization: `Bearer ${token}` }, payload: { codigo: SUP, pin: SUPPIN, empresaId: EMP, acao } });
  return r.json().token as string;
}

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });
const auth = () => ({ authorization: `Bearer ${token}` });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin);
  produtoId = (await criarProduto(EMP, 'Picanha', 10, 50)).id;
  const app = await getApp();
  caixaId = (await app.inject({ method: 'POST', url: '/caixa/abrir', headers: auth(), payload: { empresaId: EMP, valorAbertura: 0 } })).json().id;
});

async function vender() {
  const app = await getApp();
  const r = await app.inject({ method: 'POST', url: '/vendas', headers: auth(), payload: { empresaId: EMP, caixaId, itens: [{ produtoId, quantidade: 2, precoUnitario: 50 }], formaPagamento: 'dinheiro', valorPago: 100 } });
  return r.json().vendaId as string;
}

describe('cancelamento de venda', () => {
  it('cancela com supervisor + motivo: status cancelada, estoque restaurado, carimbos', async () => {
    await criarSupervisor();
    const vendaId = await vender();
    expect(Number((await getPrisma().produtoPdv.findUnique({ where: { id: produtoId } }))!.estoqueDisponivel)).toBe(8); // 10 - 2
    const app = await getApp();
    const tk = await tokenSup('cancelar_venda');
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'Erro de lançamento', aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(200);
    const venda = await getPrisma().venda.findUnique({ where: { id: vendaId } });
    expect(venda?.status).toBe('cancelada');
    expect(venda?.motivoCancelamento).toBe('Erro de lançamento');
    expect(venda?.cancelSupervisor).toBe('Sup');
    // estoque restaurado na réplica
    expect(Number((await getPrisma().produtoPdv.findUnique({ where: { id: produtoId } }))!.estoqueDisponivel)).toBe(10);
    // evento venda.cancelada enfileirado
    expect(await getPrisma().eventoOutbox.count({ where: { tipo: 'venda.cancelada' } })).toBe(1);
  });

  it('sem supervisor → 403', async () => {
    const vendaId = await vender();
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'qualquer', aprovacaoSupervisor: 'lixo' } });
    expect(res.statusCode).toBe(403);
  });

  it('sem motivo → 400', async () => {
    const vendaId = await vender();
    await criarSupervisor();
    const tk = await tokenSup('cancelar_venda');
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'ab', aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(400);
  });

  it('cancelar duas vezes → 409', async () => {
    const vendaId = await vender();
    await criarSupervisor();
    const app = await getApp();
    const t1 = await tokenSup('cancelar_venda');
    await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'Erro', aprovacaoSupervisor: t1 } });
    const t2 = await tokenSup('cancelar_venda');
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'Erro', aprovacaoSupervisor: t2 } });
    expect(res.statusCode).toBe(409);
  });

  it('operador COM permissão (supervisor) cancela sem token (RBAC self-auth)', async () => {
    await criarSupervisor();
    const vendaId = await vender(); // criada pelo caixa do operador comum
    const tkSup = await login(SUP, SUPPIN); // supervisor logado tem pdv.cancelar_venda
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: { authorization: `Bearer ${tkSup}` }, payload: { motivo: 'Cancelado pelo supervisor' } });
    expect(res.statusCode).toBe(200);
    const venda = await getPrisma().venda.findUnique({ where: { id: vendaId } });
    expect(venda?.status).toBe('cancelada');
    expect(venda?.cancelSupervisor).toBeNull(); // autoautorizado: sem carimbo de aprovador externo
  });

  it('token de outra ação não cancela (403)', async () => {
    const vendaId = await vender();
    await criarSupervisor();
    const tk = await tokenSup('fechar_caixa'); // ação errada
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'Erro de lançamento', aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(403);
  });
});

describe('reabertura de caixa', () => {
  async function fechar() {
    const app = await getApp();
    await app.inject({ method: 'POST', url: `/caixa/${caixaId}/fechar`, headers: auth(), payload: { valorContado: 0 } });
  }
  it('reabre caixa fechado com supervisor', async () => {
    await criarSupervisor();
    await fechar();
    const app = await getApp();
    const tk = await tokenSup('reabrir_caixa');
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/reabrir`, headers: auth(), payload: { aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(200);
    expect((await getPrisma().caixa.findUnique({ where: { id: caixaId } }))!.status).toBe('aberto');
  });

  it('reabrir sem supervisor → 403', async () => {
    await fechar();
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/reabrir`, headers: auth(), payload: { aprovacaoSupervisor: 'lixo' } });
    expect(res.statusCode).toBe(403);
  });

  it('reabrir caixa que já está aberto → 409', async () => {
    await criarSupervisor();
    const app = await getApp();
    const tk = await tokenSup('reabrir_caixa');
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/reabrir`, headers: auth(), payload: { aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(409);
  });
});
