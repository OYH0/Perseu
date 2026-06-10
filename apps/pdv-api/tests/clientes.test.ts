import { randomUUID } from 'node:crypto';
import { beforeAll, afterAll, beforeEach, describe, expect, it } from 'vitest';
import { getApp, getPrisma, resetDb, seedPdv, login, closeAll, EMP } from './helpers.js';

let token = '';

beforeAll(async () => { await getApp(); });
afterAll(async () => { await closeAll(); });

const auth = () => ({ authorization: `Bearer ${token}` });

beforeEach(async () => {
  await resetDb();
  const seed = await seedPdv();
  token = await login(seed.codigo, seed.pin);
});

async function criar(body: Record<string, unknown>) {
  const app = await getApp();
  return app.inject({ method: 'POST', url: '/clientes', headers: auth(), payload: { empresaId: EMP, ...body } });
}

describe('cadastro de cliente no PDV', () => {
  it('cria cliente novo (criado=true) com campos extras', async () => {
    const res = await criar({ nome: 'João Silva', documento: '12345678900', telefone: '11999990000', email: 'joao@x.com', nascimento: '1990-05-10', observacoes: 'VIP' });
    expect(res.statusCode).toBe(201);
    const b = res.json();
    expect(b.criado).toBe(true);
    expect(b.cliente.nome).toBe('João Silva');
    expect(b.cliente.nivel).toBe('bronze');
    expect(b.cliente.pontos).toBe(0);
    // persistiu na réplica
    const rep = await getPrisma().clientePdv.findUnique({ where: { id: b.cliente.id } });
    expect(rep?.documento).toBe('12345678900');
    expect(rep?.email).toBe('joao@x.com');
  });

  it('CPF duplicado na réplica → associa ao existente (criado=false), não duplica', async () => {
    await getPrisma().clientePdv.create({ data: { id: randomUUID(), empresaId: EMP, nome: 'Maria Existente', documento: '99988877766' } });
    const res = await criar({ nome: 'Maria Nova', documento: '99988877766' });
    expect(res.statusCode).toBe(201);
    const b = res.json();
    expect(b.criado).toBe(false);
    expect(b.cliente.nome).toBe('Maria Existente'); // associou ao existente
    const total = await getPrisma().clientePdv.count({ where: { empresaId: EMP, documento: '99988877766' } });
    expect(total).toBe(1);
  });

  it('normaliza CPF (formatado) p/ dígitos e deduplica contra dígitos', async () => {
    const a = await criar({ nome: 'Ana', documento: '111.222.333-44', telefone: '(11) 9 8888-7777' });
    expect(a.statusCode).toBe(201);
    expect(a.json().cliente.documento).toBe('11122233344'); // só dígitos
    expect(a.json().cliente.telefone).toBe('11988887777');
    // mesmo CPF com outra formatação → associa (não duplica)
    const b = await criar({ nome: 'Ana 2', documento: '11122233344' });
    expect(b.json().criado).toBe(false);
  });

  it('cliente sem documento sempre cria', async () => {
    const a = await criar({ nome: 'Sem Doc 1' });
    const b = await criar({ nome: 'Sem Doc 2' });
    expect(a.json().criado).toBe(true);
    expect(b.json().criado).toBe(true);
  });

  it('loja não autorizada → 403', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/clientes', headers: auth(), payload: { empresaId: '55555555-5555-5555-5555-555555555555', nome: 'Cliente Teste' } });
    expect(res.statusCode).toBe(403);
  });

  it('sem login → 401', async () => {
    const app = await getApp();
    const res = await app.inject({ method: 'POST', url: '/clientes', payload: { empresaId: EMP, nome: 'Cliente Teste' } });
    expect(res.statusCode).toBe(401);
  });
});
