import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';

/**
 * Fase 6 (#auditoria) — Devolução de venda no PDV (parcial/total).
 * Restaura estoque na réplica, acumula quantidadeDevolvida (não devolve mais que
 * o vendido), baixa o caixa quando o reembolso é em dinheiro e enfileira
 * venda.devolvida para o CRM. A venda nunca é apagada.
 */
let token = '';
let produtoId = '';
let caixaId = '';
const SUP = 'SUPD';
const SUPPIN = '4321';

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

async function criarSupervisor() {
  const pinHash = await bcrypt.hash(SUPPIN, 4);
  await getPrisma().operadorPdv.create({ data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Sup', codigo: SUP, pinHash, ativo: true, papel: 'supervisor', supervisor: true, empresas: [{ id: EMP, nome: 'Loja Teste' }] } });
}
async function tokenSup(acao: string) {
  const app = await getApp();
  const r = await app.inject({ method: 'POST', url: '/auth/supervisor', headers: auth(), payload: { codigo: SUP, pin: SUPPIN, empresaId: EMP, acao } });
  return r.json().token as string;
}
async function vender(qtd = 2) {
  const app = await getApp();
  const r = await app.inject({ method: 'POST', url: '/vendas', headers: auth(), payload: { empresaId: EMP, caixaId, itens: [{ produtoId, quantidade: qtd, precoUnitario: 50 }], formaPagamento: 'dinheiro', valorPago: qtd * 50 } });
  return r.json().vendaId as string;
}
const estoque = async () => Number((await getPrisma().produtoPdv.findUnique({ where: { id: produtoId } }))!.estoqueDisponivel);

describe('devolução de venda', () => {
  it('devolução TOTAL com supervisor: status devolvida, estoque restaurado, sangria, evento', async () => {
    await criarSupervisor();
    const vendaId = await vender(2);
    expect(await estoque()).toBe(8); // 10 - 2
    const app = await getApp();
    const tk = await tokenSup('devolver_venda');
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'Cliente desistiu', formaReembolso: 'dinheiro', aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(200);
    expect(res.json().tipo).toBe('total');
    expect(res.json().total).toBe(100);

    expect((await getPrisma().venda.findUnique({ where: { id: vendaId } }))!.status).toBe('devolvida');
    expect(await estoque()).toBe(10); // restaurado
    // sangria no caixa pelo valor devolvido
    const sangrias = await getPrisma().movimentoCaixa.findMany({ where: { caixaId, tipo: 'sangria' } });
    expect(sangrias.some((m) => Number(m.valor) === 100)).toBe(true);
    // evento enfileirado
    expect(await getPrisma().eventoOutbox.count({ where: { tipo: 'venda.devolvida' } })).toBe(1);
  });

  it('devolução PARCIAL: status parcialmente_devolvida, estoque +1, quantidadeDevolvida acumula', async () => {
    await criarSupervisor();
    const vendaId = await vender(2);
    const item = (await getPrisma().itemVenda.findFirst({ where: { vendaId } }))!;
    const app = await getApp();
    const tk = await tokenSup('devolver_venda');
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'Uma unidade com defeito', formaReembolso: 'vale_credito', itens: [{ itemVendaId: item.id, quantidade: 1 }], aprovacaoSupervisor: tk } });
    expect(res.statusCode).toBe(200);
    expect(res.json().tipo).toBe('parcial');
    expect(res.json().total).toBe(50);

    expect((await getPrisma().venda.findUnique({ where: { id: vendaId } }))!.status).toBe('parcialmente_devolvida');
    expect(await estoque()).toBe(9); // 8 + 1
    expect(Number((await getPrisma().itemVenda.findUnique({ where: { id: item.id } }))!.quantidadeDevolvida)).toBe(1);
    // vale_credito NÃO gera sangria
    expect(await getPrisma().movimentoCaixa.count({ where: { caixaId, tipo: 'sangria' } })).toBe(0);
  });

  it('parcial e depois o restante → vira devolvida (total)', async () => {
    await criarSupervisor();
    const vendaId = await vender(2);
    const item = (await getPrisma().itemVenda.findFirst({ where: { vendaId } }))!;
    const app = await getApp();
    await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'primeira unidade', formaReembolso: 'estorno', itens: [{ itemVendaId: item.id, quantidade: 1 }], aprovacaoSupervisor: await tokenSup('devolver_venda') } });
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'segunda unidade', formaReembolso: 'estorno', aprovacaoSupervisor: await tokenSup('devolver_venda') } });
    expect(res.statusCode).toBe(200);
    expect(res.json().tipo).toBe('total');
    expect((await getPrisma().venda.findUnique({ where: { id: vendaId } }))!.status).toBe('devolvida');
    expect(await estoque()).toBe(10);
  });

  it('devolver mais que o disponível → 400', async () => {
    await criarSupervisor();
    const vendaId = await vender(2);
    const item = (await getPrisma().itemVenda.findFirst({ where: { vendaId } }))!;
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'excede', formaReembolso: 'dinheiro', itens: [{ itemVendaId: item.id, quantidade: 5 }], aprovacaoSupervisor: await tokenSup('devolver_venda') } });
    expect(res.statusCode).toBe(400);
  });

  it('sem supervisor (operador comum) → 403', async () => {
    const vendaId = await vender(2);
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'tentativa', formaReembolso: 'dinheiro', aprovacaoSupervisor: 'lixo' } });
    expect(res.statusCode).toBe(403);
  });

  it('venda CANCELADA não pode ser devolvida → 409', async () => {
    await criarSupervisor();
    const vendaId = await vender(2);
    const app = await getApp();
    await app.inject({ method: 'POST', url: `/vendas/${vendaId}/cancelar`, headers: auth(), payload: { motivo: 'erro', aprovacaoSupervisor: await tokenSup('cancelar_venda') } });
    const res = await app.inject({ method: 'POST', url: `/vendas/${vendaId}/devolver`, headers: auth(), payload: { motivo: 'depois do cancel', formaReembolso: 'dinheiro', aprovacaoSupervisor: await tokenSup('devolver_venda') } });
    expect(res.statusCode).toBe(409);
  });
});
