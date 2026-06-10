import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, criarProduto, login, closeAll, EMP } from './helpers.js';

let token = '';
let produtoId = '';
const SUP_CODIGO = 'SUP1';
const SUP_PIN = '9999';

async function criarSupervisor(empresaId = EMP) {
  const pinHash = await bcrypt.hash(SUP_PIN, 4);
  return getPrisma().operadorPdv.create({
    data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Sup Teste', codigo: SUP_CODIGO, pinHash, ativo: true, papel: 'supervisor', supervisor: true, empresas: [{ id: empresaId, nome: 'Loja Teste' }] },
  });
}

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin);
  const prod = await criarProduto(EMP, 'Picanha', 10, 50); // subtotal de 1un = 50
  produtoId = prod.id;
});

const auth = (t = token) => ({ authorization: `Bearer ${t}` });

async function vender(desconto: number, aprovacaoSupervisor?: string) {
  const app = await getApp();
  return app.inject({
    method: 'POST', url: '/vendas', headers: auth(),
    payload: { empresaId: EMP, itens: [{ produtoId, quantidade: 1, precoUnitario: 50 }], formaPagamento: 'dinheiro', desconto, ...(aprovacaoSupervisor && { aprovacaoSupervisor }) },
  });
}

async function autorizarSupervisor(codigo = SUP_CODIGO, pin = SUP_PIN) {
  const app = await getApp();
  return app.inject({ method: 'POST', url: '/auth/supervisor', headers: auth(), payload: { codigo, pin, empresaId: EMP, acao: 'desconto' } });
}

describe('limite de desconto', () => {
  it('desconto dentro do limite (10%) → 201 sem supervisor', async () => {
    const res = await vender(5); // 10% de 50
    expect(res.statusCode).toBe(201);
  });

  it('desconto acima do limite sem supervisor → 403 supervisor_requerido', async () => {
    const res = await vender(15); // 30% de 50
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('supervisor_requerido');
  });
});

describe('autorização de supervisor', () => {
  it('supervisor válido devolve token; venda com token → 201 e carimba supervisor', async () => {
    await criarSupervisor();
    const aut = await autorizarSupervisor();
    expect(aut.statusCode).toBe(200);
    const tk = aut.json().token as string;
    expect(tk).toBeTruthy();

    const res = await vender(15, tk);
    expect(res.statusCode).toBe(201);
    const venda = await getPrisma().venda.findUnique({ where: { id: res.json().vendaId } });
    expect(venda?.supervisorNome).toBe('Sup Teste');
  });

  it('operador COM pdv.aplicar_desconto (supervisor) desconta acima do limite sem token (RBAC)', async () => {
    await criarSupervisor();
    const tkSup = await login(SUP_CODIGO, SUP_PIN);
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/vendas', headers: { authorization: `Bearer ${tkSup}` }, payload: { empresaId: EMP, itens: [{ produtoId, quantidade: 1, precoUnitario: 50 }], formaPagamento: 'dinheiro', desconto: 15 } });
    expect(res.statusCode).toBe(201);
  });

  it('operador comum (não supervisor) → 401', async () => {
    // T001 do seed não é supervisor
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/auth/supervisor', headers: auth(), payload: { codigo: 'T001', pin: '1234', empresaId: EMP, acao: 'desconto' } });
    expect(res.statusCode).toBe(401);
  });

  it('PIN de supervisor errado → 401', async () => {
    await criarSupervisor();
    const res = await autorizarSupervisor(SUP_CODIGO, '0000');
    expect(res.statusCode).toBe(401);
  });

  it('supervisor não autorizado na loja → 403', async () => {
    await criarSupervisor('33333333-3333-3333-3333-333333333333'); // outra loja
    const res = await autorizarSupervisor();
    expect(res.statusCode).toBe(403);
  });

  it('token de supervisor inválido na venda → 403 supervisor_invalido', async () => {
    const res = await vender(15, 'token.lixo.invalido');
    expect(res.statusCode).toBe(403);
    expect(res.json().code).toBe('supervisor_invalido');
  });

  it('/auth/supervisor sem login → 401', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/auth/supervisor', payload: { codigo: SUP_CODIGO, pin: SUP_PIN, empresaId: EMP, acao: 'desconto' } });
    expect(res.statusCode).toBe(401);
  });
});
