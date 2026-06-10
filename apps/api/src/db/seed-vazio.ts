/**
 * Seed mínimo — Grupo + N empresas/unidades + 1 usuário master.
 * Use quando quiser começar limpo com a estrutura real do grupo.
 *
 * Diferente de seed.ts (dados realistas/demo).
 *
 * Modo não-interativo: defina as env vars abaixo.
 *   SEED_GRUPO_NOME           — nome do grupo
 *   SEED_EMPRESAS_JSON        — JSON: [{nome, unidadeNome, unidadeCidade}, ...]
 *   SEED_ADMIN_NOME           — nome completo do usuário master
 *   SEED_ADMIN_EMAIL          — e-mail (login)
 *   SEED_ADMIN_SENHA          — senha forte (validada por validarSenhaForte)
 */
import bcrypt from 'bcryptjs';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { PrismaClient } from '@prisma/client';
import { validarSenhaForte } from '@churrascaria/shared';

const prisma = new PrismaClient();

interface EmpresaInput {
  nome: string;
  unidadeNome: string;
  unidadeCidade: string;
}

async function ask(rl: readline.Interface, q: string, def?: string): Promise<string> {
  const ans = await rl.question(def ? `${q} [${def}] ` : `${q} `);
  return ans.trim() || def || '';
}

function codigoUnidade(nome: string): string {
  return nome
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'MAT';
}

async function main() {
  console.log('\n=== Seed mínimo (banco limpo) ===\n');

  const envGrupo = process.env['SEED_GRUPO_NOME'];
  const envEmpresasJson = process.env['SEED_EMPRESAS_JSON'];
  const envAdminNome = process.env['SEED_ADMIN_NOME'];
  const envAdminEmail = process.env['SEED_ADMIN_EMAIL'];
  const envAdminSenha = process.env['SEED_ADMIN_SENHA'];
  const naoInterativo = !!(envGrupo && envEmpresasJson && envAdminEmail && envAdminSenha);

  let grupoNome: string;
  let empresasInput: EmpresaInput[];
  let adminNome: string;
  let adminEmail: string;
  let adminSenha: string;

  if (naoInterativo) {
    grupoNome = envGrupo!;
    try {
      empresasInput = JSON.parse(envEmpresasJson!) as EmpresaInput[];
    } catch {
      console.error('SEED_EMPRESAS_JSON inválido.');
      process.exit(1);
    }
    adminNome = envAdminNome ?? 'Administrador';
    adminEmail = envAdminEmail!;
    const check = validarSenhaForte(envAdminSenha!);
    if (!check.valida) {
      console.error('Senha inválida:', check.erros.join(', '));
      process.exit(1);
    }
    adminSenha = envAdminSenha!;
    console.log('Modo não-interativo.');
  } else {
    const rl = readline.createInterface({ input, output });
    grupoNome = await ask(rl, 'Nome do grupo:', 'Meu Grupo');
    const qtd = parseInt(await ask(rl, 'Quantas empresas?', '1')) || 1;
    empresasInput = [];
    for (let i = 0; i < qtd; i++) {
      console.log(`\n— Empresa ${i + 1} —`);
      empresasInput.push({
        nome: await ask(rl, '  Nome da empresa:', `Empresa ${i + 1}`),
        unidadeNome: await ask(rl, '  Nome da unidade principal:', 'Matriz'),
        unidadeCidade: await ask(rl, '  Cidade da unidade:', 'Fortaleza'),
      });
    }
    adminNome = await ask(rl, '\nSeu nome completo:', 'Administrador');
    adminEmail = await ask(rl, 'Seu e-mail:');
    adminSenha = '';
    while (!adminSenha) {
      const t = await ask(rl, 'Senha (min 8, 1 maiúscula, 1 número, 1 especial):');
      const check = validarSenhaForte(t);
      if (!check.valida) {
        console.error('Senha inválida:', check.erros.join(', '));
        continue;
      }
      adminSenha = t;
    }
    rl.close();
  }

  console.log('\n🧹 Limpando todas as tabelas…');
  await prisma.movimentacaoEstoque.deleteMany();
  await prisma.descongelamento.deleteMany();
  await prisma.transferencia.deleteMany();
  await prisma.itemPedido.deleteMany();
  await prisma.pedido.deleteMany();
  await prisma.alerta.deleteMany();
  await prisma.itemEstoque.deleteMany();
  await prisma.despesa.deleteMany();
  await prisma.receita.deleteMany();
  await prisma.cliente.deleteMany();
  await prisma.fornecedor.deleteMany();
  await prisma.funcionario.deleteMany();
  await prisma.userPreference.deleteMany();
  await prisma.sessao.deleteMany();
  await prisma.conviteUsuario.deleteMany();
  await prisma.usuarioEmpresa.deleteMany();
  await prisma.usuario.deleteMany();
  await prisma.unidade.deleteMany();
  await prisma.empresa.deleteMany();
  await prisma.grupo.deleteMany();

  console.log(`📁 Grupo: ${grupoNome}`);
  const grupo = await prisma.grupo.create({ data: { nome: grupoNome } });

  const empresasCriadas: { id: string; nome: string; unidadeId: string }[] = [];
  for (const e of empresasInput) {
    const emp = await prisma.empresa.create({ data: { nome: e.nome, grupoId: grupo.id } });
    const un = await prisma.unidade.create({
      data: {
        empresaId: emp.id,
        nome: e.unidadeNome,
        codigo: codigoUnidade(e.unidadeNome),
        cidade: e.unidadeCidade,
      },
    });
    empresasCriadas.push({ id: emp.id, nome: emp.nome, unidadeId: un.id });
    console.log(`🏢 Empresa: ${emp.nome} (unidade ${un.nome})`);
  }

  const senhaHash = await bcrypt.hash(adminSenha, 12);
  const usuario = await prisma.usuario.create({
    data: {
      nome: adminNome,
      email: adminEmail.toLowerCase(),
      senhaHash,
      empresas: {
        create: empresasCriadas.map((e) => ({
          empresaId: e.id,
          papel: 'master',
          permissoes: [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }],
        })),
      },
    },
  });

  await prisma.userPreference.create({
    data: {
      usuarioId: usuario.id,
      empresaPadraoId: empresasCriadas[0]!.id,
      unidadePadraoId: empresasCriadas[0]!.unidadeId,
    },
  });

  console.log(`\n👤 Usuário master: ${usuario.nome} <${usuario.email}>`);
  console.log('\n✅ Pronto! Login em http://localhost:5173');
  console.log(`   email: ${adminEmail}`);
  console.log('   senha: <a que você definiu>');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
