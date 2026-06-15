import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '../generated/prisma/index.js';

let _app: FastifyInstance | null = null;
let _prisma: PrismaClient | null = null;

export async function getApp(): Promise<FastifyInstance> {
  if (_app) return _app;
  const { buildServer } = await import('../src/server.js');
  _app = await buildServer();
  await _app.ready();
  return _app;
}
export function getPrisma(): PrismaClient {
  if (!_prisma) _prisma = new PrismaClient();
  return _prisma;
}
export async function closeAll() {
  if (_app) { await _app.close(); _app = null; }
  if (_prisma) { await _prisma.$disconnect(); _prisma = null; }
}

export async function resetDb() {
  const nome = (process.env['DATABASE_URL'] ?? '').split('/').pop()?.split('?')[0] ?? '';
  if (!/test/i.test(nome)) throw new Error(`[SEGURANÇA] resetDb pdv recusado: banco "${nome}" não é de teste.`);
  const p = getPrisma();
  await p.eventoOutbox.deleteMany();
  await p.cupom.deleteMany();
  await p.impressora.deleteMany();
  await p.itemDevolucao.deleteMany();
  await p.devolucaoVenda.deleteMany();
  await p.itemVenda.deleteMany();
  await p.venda.deleteMany();
  await p.logCaixa.deleteMany();
  await p.movimentoCaixa.deleteMany();
  await p.caixa.deleteMany();
  await p.eventoProcessado.deleteMany();
  await p.produtoPdv.deleteMany();
  await p.clientePdv.deleteMany();
  await p.operadorPdv.deleteMany();
  await p.empresaPdv.deleteMany();
}

export const EMP = '11111111-1111-1111-1111-111111111111';
export const EMP_OUTRA = '22222222-2222-2222-2222-222222222222';
export const PIN = '1234';
export const CODIGO = 'T001';

export interface SeedPdv { empresaId: string; empresaOutra: string; codigo: string; pin: string; operadorId: string }

export async function seedPdv(): Promise<SeedPdv> {
  const p = getPrisma();
  await p.empresaPdv.create({ data: { id: EMP, nome: 'Loja Teste' } });
  await p.empresaPdv.create({ data: { id: EMP_OUTRA, nome: 'Outra Loja' } });
  const pinHash = await bcrypt.hash(PIN, 4);
  const op = await p.operadorPdv.create({
    data: { id: randomUUID(), grupoId: 'grupo-teste', nome: 'Caixa Teste', codigo: CODIGO, pinHash, ativo: true, empresas: [{ id: EMP, nome: 'Loja Teste' }] },
  });
  return { empresaId: EMP, empresaOutra: EMP_OUTRA, codigo: CODIGO, pin: PIN, operadorId: op.id };
}

export async function criarProduto(empresaId: string, nome: string, estoque = 10, preco = 20) {
  return getPrisma().produtoPdv.create({
    data: { id: randomUUID(), empresaId, nome, categoria: 'Geral', precoVenda: preco, estoqueDisponivel: estoque, ativo: true },
  });
}

export async function login(codigo: string, pin: string): Promise<string> {
  const app = await getApp();
  const res = await app.inject({ method: 'POST', url: '/auth/login', payload: { codigo, pin } });
  if (res.statusCode !== 200) throw new Error(`login falhou: ${res.statusCode} ${res.body}`);
  return res.json().token as string;
}
