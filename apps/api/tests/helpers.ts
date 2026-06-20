import bcrypt from 'bcryptjs';
import type { FastifyInstance } from 'fastify';
import { PrismaClient } from '@prisma/client';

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
  if (_app) {
    await _app.close();
    _app = null;
  }
  if (_prisma) {
    await _prisma.$disconnect();
    _prisma = null;
  }
}

/**
 * Limpa todas as tabelas operacionais — ordem reversa de FK.
 * Defesa em profundidade: recusa rodar se o banco não for de teste.
 */
export async function resetDb() {
  const nomeBanco = (process.env['DATABASE_URL'] ?? '').split('/').pop()?.split('?')[0] ?? '';
  if (!/test/i.test(nomeBanco)) {
    throw new Error(`[SEGURANÇA] resetDb() recusado: banco "${nomeBanco}" não é de teste.`);
  }
  const p = getPrisma();
  await p.leadPlataforma.deleteMany();
  await p.auditLog.deleteMany();
  await p.backup.deleteMany();
  // #68 Compras-motor (antes de pedido/estoque/empresa por causa das FKs):
  await p.vinculoProdutoFornecedor.deleteMany();
  await p.itemDocumentoCompra.deleteMany();
  await p.documentoCompra.deleteMany();
  // Conciliação bancária (transação → extrato/conta/empresa):
  await p.transacaoBancaria.deleteMany();
  await p.extratoBancario.deleteMany();
  await p.contaBancaria.deleteMany();
  await p.recorrenciaFinanceira.deleteMany();
  await p.leadHistorico.deleteMany();
  await p.oportunidade.deleteMany();
  await p.lead.deleteMany();
  await p.movimentacaoEstoque.deleteMany();
  await p.descongelamento.deleteMany();
  await p.transferencia.deleteMany();
  await p.pedidoHistorico.deleteMany();
  await p.itemPedido.deleteMany();
  await p.pedido.deleteMany();
  await p.alerta.deleteMany();
  await p.itemEstoque.deleteMany();
  await p.despesa.deleteMany();
  await p.receita.deleteMany();
  await p.centroCusto.deleteMany(); // após despesa/receita; antes de empresa (FK)
  await p.cliente.deleteMany();
  await p.fornecedor.deleteMany();
  await p.funcionario.deleteMany();
  await p.userPreference.deleteMany();
  await p.sessao.deleteMany();
  await p.conviteUsuario.deleteMany();
  await p.usuarioEmpresa.deleteMany();
  await p.usuario.deleteMany();
  await p.unidade.deleteMany();
  await p.empresa.deleteMany();
  // Grupo por último: cascateia TipoEstoque + Categoria (provisionamento de tenants).
  await p.grupo.deleteMany();
}

export interface SeedSimples {
  empresa: { id: string; nome: string };
  empresaB: { id: string; nome: string };
  unidade: { id: string };
  master: { id: string; email: string; senha: string };
  admin: { id: string; email: string; senha: string };
  staff: { id: string; email: string; senha: string };
}

const SENHA_TESTE = 'Teste@1234';

const PERMISSOES_ALL = [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }];
const PERMISSOES_STAFF = [{ modulo: 'estoque', acoes: ['visualizar', 'criar'] }];

/**
 * Cria estrutura mínima para testes: 2 empresas, 1 unidade, 3 usuários (master/admin/staff).
 */
export async function seedSimples(): Promise<SeedSimples> {
  const p = getPrisma();
  const senhaHash = await bcrypt.hash(SENHA_TESTE, 4);

  const empresa = await p.empresa.create({ data: { nome: 'Empresa A' } });
  const empresaB = await p.empresa.create({ data: { nome: 'Empresa B' } });
  const unidade = await p.unidade.create({
    data: { empresaId: empresa.id, nome: 'Matriz', codigo: 'MAT', cidade: 'Fortaleza' },
  });

  const master = await p.usuario.create({
    data: {
      nome: 'Master Test',
      email: `master-${Date.now()}@test.com`,
      senhaHash,
      empresas: {
        create: [
          { empresaId: empresa.id, papel: 'master', permissoes: PERMISSOES_ALL },
          { empresaId: empresaB.id, papel: 'master', permissoes: PERMISSOES_ALL },
        ],
      },
    },
  });

  const admin = await p.usuario.create({
    data: {
      nome: 'Admin Test',
      email: `admin-${Date.now()}@test.com`,
      senhaHash,
      empresas: { create: [{ empresaId: empresa.id, papel: 'admin', permissoes: PERMISSOES_ALL }] },
    },
  });

  const staff = await p.usuario.create({
    data: {
      nome: 'Staff Test',
      email: `staff-${Date.now()}@test.com`,
      senhaHash,
      empresas: { create: [{ empresaId: empresa.id, papel: 'staff', permissoes: PERMISSOES_STAFF }] },
    },
  });

  return {
    empresa,
    empresaB,
    unidade,
    master: { id: master.id, email: master.email, senha: SENHA_TESTE },
    admin: { id: admin.id, email: admin.email, senha: SENHA_TESTE },
    staff: { id: staff.id, email: staff.email, senha: SENHA_TESTE },
  };
}

/** Cria o usuário DEV (dono da plataforma) — ADR-013. Único que gerencia grupos. */
export async function seedDev(): Promise<{ email: string; senha: string }> {
  const p = getPrisma();
  const email = `dev-${Date.now()}@plataforma.test`;
  await p.usuario.create({
    data: { nome: 'DEV Plataforma', email, senhaHash: await bcrypt.hash(SENHA_TESTE, 4), papelSistema: 'dev' },
  });
  return { email, senha: SENHA_TESTE };
}

export async function login(email: string, senha: string): Promise<string> {
  const app = await getApp();
  const res = await app.inject({
    method: 'POST',
    url: '/auth/login',
    payload: { email, senha },
  });
  if (res.statusCode !== 200) {
    throw new Error(`Login falhou: ${res.statusCode} ${res.body}`);
  }
  return res.json().accessToken as string;
}
