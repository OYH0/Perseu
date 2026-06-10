import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';

let token = '';
let produtoId = '';
let caixaId = '';
const SUP_CODIGO = 'SUPCX';
const SUP_PIN = '4321';

async function criarSupervisor() {
  const pinHash = await bcrypt.hash(SUP_PIN, 4);
  await getPrisma().operadorPdv.create({
    data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Sup Caixa', codigo: SUP_CODIGO, pinHash, ativo: true, papel: 'supervisor', supervisor: true, empresas: [{ id: EMP, nome: 'Loja Teste' }] },
  });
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
  // abre caixa com fundo 100
  const ab = await app.inject({ method: 'POST', url: '/caixa/abrir', headers: auth(), payload: { empresaId: EMP, valorAbertura: 100 } });
  caixaId = ab.json().id;
  // vende 1 em dinheiro (50) → esperado na gaveta = 100 + 50 = 150
  await app.inject({ method: 'POST', url: '/vendas', headers: auth(), payload: { empresaId: EMP, caixaId, itens: [{ produtoId, quantidade: 1, precoUnitario: 50 }], formaPagamento: 'dinheiro', valorPago: 50 } });
});

async function fechar(valorContado: number, justificativa?: string, aprovacaoSupervisor?: string) {
  const app = await getApp();
  return app.inject({ method: 'POST', url: `/caixa/${caixaId}/fechar`, headers: auth(), payload: { valorContado, ...(justificativa && { justificativa }), ...(aprovacaoSupervisor && { aprovacaoSupervisor }) } });
}

async function tokenSupervisor() {
  const app = await getApp();
  const r = await app.inject({ method: 'POST', url: '/auth/supervisor', headers: auth(), payload: { codigo: SUP_CODIGO, pin: SUP_PIN, empresaId: EMP, acao: 'fechar_caixa' } });
  return r.json().token as string;
}

describe('fechamento de caixa', () => {
  it('sem diferença → fecha e devolve comprovante', async () => {
    const res = await fechar(150);
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.comprovante.diferenca).toBe(0);
    expect(b.comprovante.esperado).toBe(150);
    expect(b.comprovante.vendas.dinheiro).toBe(50);
  });

  it('diferença pequena SEM justificativa → 400 justificativa_requerida', async () => {
    const res = await fechar(140); // -10
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('justificativa_requerida');
  });

  it('diferença pequena COM justificativa → fecha (dentro do limite R$20)', async () => {
    const res = await fechar(140, 'Erro de troco');
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.comprovante.diferenca).toBe(-10);
    expect(b.comprovante.justificativa).toBe('Erro de troco');
    expect(b.comprovante.supervisor).toBeNull();
  });

  it('diferença grande sem supervisor → 403 supervisor_requerido', async () => {
    const res = await fechar(100, 'Falta de numerário'); // -50 (> R$20)
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('supervisor_requerido');
  });

  it('diferença grande COM supervisor → fecha e carimba supervisor', async () => {
    await criarSupervisor();
    const tk = await tokenSupervisor();
    const res = await fechar(100, 'Falta de numerário', tk);
    expect(res.statusCode).toBe(200);
    const b = res.json();
    expect(b.comprovante.diferenca).toBe(-50);
    expect(b.comprovante.supervisor).toBe('Sup Caixa');
    // persistiu o comprovante e o carimbo
    const caixa = await getPrisma().caixa.findUnique({ where: { id: caixaId } });
    expect(caixa?.status).toBe('fechado');
    expect(caixa?.supervisorNome).toBe('Sup Caixa');
  });

  it('sobra de caixa (contado > esperado) → diferença positiva', async () => {
    const res = await fechar(160, 'Sobra de caixa'); // +10
    expect(res.statusCode).toBe(200);
    expect(res.json().comprovante.diferenca).toBe(10);
  });
});
