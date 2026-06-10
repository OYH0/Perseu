import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, login, closeAll, EMP } from './helpers.js';

let token = '';
let caixaId = '';
const OP2_CODIGO = 'OP2';
const OP2_PIN = '5678';

async function criarOperador2(empresaId = EMP) {
  const pinHash = await bcrypt.hash(OP2_PIN, 4);
  await getPrisma().operadorPdv.create({
    data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Maria', codigo: OP2_CODIGO, pinHash, ativo: true, empresas: [{ id: empresaId, nome: 'Loja Teste' }] },
  });
}

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });

const auth = (t = token) => ({ authorization: `Bearer ${t}` });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin); // Lucas (T001)
  const app = await getApp();
  const ab = await app.inject({ method: 'POST', url: '/caixa/abrir', headers: auth(), payload: { empresaId: EMP, valorAbertura: 0 } });
  caixaId = ab.json().id;
});

describe('bloqueio / troca de operador', () => {
  it('bloquear registra saída na trilha', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/bloquear`, headers: auth() });
    expect(res.statusCode).toBe(200);
    const log = await app.inject({ method: 'GET', url: `/caixa/${caixaId}/log`, headers: auth() });
    const data = log.json().data;
    expect(data.some((l: { tipo: string }) => l.tipo === 'bloqueio')).toBe(true);
  });

  it('mesmo operador assume → retomada (sem troca)', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/assumir`, headers: auth() });
    expect(res.statusCode).toBe(200);
    expect(res.json().troca).toBe(false);
  });

  it('outro operador assume → troca de operador (caixa segue aberto)', async () => {
    await criarOperador2();
    const tokenMaria = await login(OP2_CODIGO, OP2_PIN);
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/assumir`, headers: auth(tokenMaria) });
    expect(res.statusCode).toBe(200);
    expect(res.json().troca).toBe(true);
    // caixa permanece aberto e operador corrente vira Maria
    const caixa = await getPrisma().caixa.findUnique({ where: { id: caixaId } });
    expect(caixa?.status).toBe('aberto');
    expect(caixa?.operador).toBe('Maria');
    // trilha contém a troca
    const log = await app.inject({ method: 'GET', url: `/caixa/${caixaId}/log`, headers: auth(tokenMaria) });
    expect(log.json().data.some((l: { detalhe: string }) => l.detalhe === 'troca de operador')).toBe(true);
  });

  it('operador de outra loja não assume (403)', async () => {
    await criarOperador2('44444444-4444-4444-4444-444444444444'); // Maria autorizada em outra loja
    const tokenMaria = await login(OP2_CODIGO, OP2_PIN);
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/assumir`, headers: auth(tokenMaria) });
    expect(res.statusCode).toBe(403);
  });

  it('bloquear/assumir sem login → 401', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: `/caixa/${caixaId}/bloquear` });
    expect(res.statusCode).toBe(401);
  });
});
