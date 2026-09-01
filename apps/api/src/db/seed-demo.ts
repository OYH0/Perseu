/**
 * Seed de DEMONSTRAÇÃO multi-nicho (`npm run db:seed:demo`).
 *
 * Cria 3 grupos independentes (tenants) de nichos diferentes, cada um com
 * 1 empresa, 2 lojas (unidades) e usuários em todos os papéis — mais o usuário
 * DEV da plataforma. Popula dados suficientes para exercitar TODAS as telas:
 * estoque, pedidos, financeiro, compras/NF-e, conciliação bancária, centros de
 * custo, CRM comercial e RH.
 *
 * ADITIVO por padrão: não apaga nada. Se um grupo demo já existir (detectado pelo
 * e-mail do master), ele é PULADO — rode `npm run db:seed:demo -- --reset` para
 * apagar e recriar apenas os grupos de demonstração (ver `limparDemo`). O --reset
 * NÃO limpa a réplica do PDV (ADR-001) — o comando para isso é impresso na saída.
 *
 * Senha de todos os usuários: Perseu@2026
 */
import { PrismaClient, Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { provisionarGrupo } from '../modules/admin/provisioning.service.js';
import {
  publicarEmpresaUpsert, publicarProdutoUpsert, publicarClienteUpsert, publicarOperadorUpsert,
  produtoDeItem, clienteUpsertDe, empresaUpsertDe,
} from '../eventos/publisher.js';

const prisma = new PrismaClient();

const SENHA = 'Perseu@2026';
const PIN_PDV = '1234';
/** `npm run db:seed:demo -- --reset`: apaga os grupos de demonstração antes de recriá-los. */
const RESET = process.argv.includes('--reset');
const PERM_TOTAL = [{ modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] }];
/** Staff propositalmente limitado — serve para testar o RBAC de verdade. */
const PERM_STAFF = [
  { modulo: 'estoque', acoes: ['visualizar', 'criar', 'editar'] },
  { modulo: 'pedidos', acoes: ['visualizar', 'criar'] },
  { modulo: 'alertas', acoes: ['visualizar'] },
];

const hoje = new Date();
const dia = (offset: number) => {
  const d = new Date(hoje);
  d.setDate(d.getDate() + offset);
  d.setHours(12, 0, 0, 0);
  return d;
};
const dec = (n: number) => new Prisma.Decimal(n.toFixed(2));
const escolha = <T,>(arr: T[], i: number): T => arr[i % arr.length]!;

interface Nicho {
  setor: string;
  grupo: string;
  empresa: string;
  slug: string;
  accent: string;
  /** base do código de login no PDV (o operador recebe base+0 e base+1) */
  codigoOperador: number;
  lojas: { nome: string; codigo: string; cidade: string }[];
  produtos: { nome: string; tipo: string; categoria: string; custo: number; venda: number; qtd: number; min: number; unidade: string; /** GTIN REAL, conferido no catálogo aberto — sem isso a busca automática de foto não acha nada na demonstração. */ gtin?: string }[];
  fornecedores: { nome: string; categoria: string; cnpj: string }[];
  clientes: { nome: string; segmento: string }[];
  despesas: { descricao: string; categoria: string; valor: number }[];
  receitas: { descricao: string; categoria: string; valor: number }[];
  funcionarios: { nome: string; cargo: string; salario: number }[];
  centros: { nome: string; filhos: string[] };
}

const NICHOS: Nicho[] = [
  {
    setor: 'smartphones',
    grupo: 'Grupo TechCell',
    empresa: 'TechCell Eletrônicos',
    slug: 'techcell',
    accent: '#3B82F6',
    codigoOperador: 2001,
    lojas: [
      { nome: 'TechCell Shopping Centro', codigo: 'TC-CTR', cidade: 'Fortaleza' },
      { nome: 'TechCell Av. Norte', codigo: 'TC-NRT', cidade: 'Fortaleza' },
    ],
    produtos: [
      { nome: 'iPhone 15 128GB', tipo: 'smartphones', categoria: 'Apple', custo: 4200, venda: 5499, qtd: 12, min: 4, unidade: 'UN' },
      { nome: 'Galaxy S24 256GB', tipo: 'smartphones', categoria: 'Samsung', custo: 3100, venda: 4199, qtd: 8, min: 4, unidade: 'UN' },
      { nome: 'Redmi Note 13', tipo: 'smartphones', categoria: 'Xiaomi', custo: 980, venda: 1499, qtd: 3, min: 6, unidade: 'UN' },
      { nome: 'Capa Silicone iPhone 15', tipo: 'acessorios', categoria: 'Capas', custo: 12, venda: 49, qtd: 60, min: 20, unidade: 'UN' },
      { nome: 'Película Vidro 3D', tipo: 'acessorios', categoria: 'Películas', custo: 4, venda: 29, qtd: 120, min: 40, unidade: 'UN' },
      { nome: 'Fone Bluetooth TWS', tipo: 'audio', categoria: 'Fones', custo: 78, venda: 179, qtd: 25, min: 10, unidade: 'UN' },
      { nome: 'Carregador Turbo 33W', tipo: 'carregadores', categoria: 'Cabos', custo: 32, venda: 89, qtd: 40, min: 15, unidade: 'UN' },
      { nome: 'Cabo USB-C 2m', tipo: 'carregadores', categoria: 'Cabos', custo: 9, venda: 39, qtd: 5, min: 25, unidade: 'UN' },
      { nome: 'Power Bank 20000mAh', tipo: 'acessorios', categoria: 'Power bank', custo: 95, venda: 219, qtd: 18, min: 8, unidade: 'UN' },
      { nome: 'Tela iPhone 13 (peça)', tipo: 'pecas', categoria: 'Apple', custo: 320, venda: 690, qtd: 6, min: 3, unidade: 'UN' },
    ],
    fornecedores: [
      { nome: 'Distribuidora MobileTech', categoria: 'Fornecedores', cnpj: '11222333000181' },
      { nome: 'Import Acessórios SP', categoria: 'Fornecedores', cnpj: '44555666000199' },
      { nome: 'Assistência Peças Brasil', categoria: 'Fornecedores', cnpj: '77888999000155' },
    ],
    clientes: [
      { nome: 'Rafael Menezes', segmento: 'PF' },
      { nome: 'Construtora Alvorada', segmento: 'PJ' },
      { nome: 'Juliana Prado', segmento: 'PF' },
      { nome: 'Escritório Lima & Cia', segmento: 'PJ' },
      { nome: 'Bruno Tavares', segmento: 'PF' },
    ],
    despesas: [
      { descricao: 'Aluguel loja Centro', categoria: 'Fixas', valor: 8500 },
      { descricao: 'Energia elétrica', categoria: 'Fixas', valor: 1420 },
      { descricao: 'Compra de estoque - MobileTech', categoria: 'Fornecedores', valor: 42000 },
      { descricao: 'Folha de pagamento', categoria: 'Folha', valor: 18600 },
      { descricao: 'Simples Nacional', categoria: 'Impostos', valor: 6300 },
      { descricao: 'Anúncios Instagram', categoria: 'Marketing', valor: 2200 },
    ],
    receitas: [
      { descricao: 'Vendas balcão - semana 1', categoria: 'Vendas', valor: 31500 },
      { descricao: 'Vendas balcão - semana 2', categoria: 'Vendas', valor: 28900 },
      { descricao: 'Assistência técnica', categoria: 'Assistência técnica', valor: 7400 },
      { descricao: 'Venda corporativa - Alvorada', categoria: 'Vendas', valor: 22000 },
      { descricao: 'Acessórios avulsos', categoria: 'Acessórios', valor: 5600 },
      { descricao: 'Vendas online', categoria: 'Vendas', valor: 12800 },
    ],
    funcionarios: [
      { nome: 'Carlos Andrade', cargo: 'Gerente de loja', salario: 4800 },
      { nome: 'Patrícia Souza', cargo: 'Vendedora', salario: 2400 },
      { nome: 'Diego Martins', cargo: 'Técnico de assistência', salario: 3200 },
    ],
    centros: { nome: 'Operação', filhos: ['Loja Centro', 'Loja Norte'] },
  },
  {
    setor: 'roupas',
    grupo: 'Grupo Moda Viva',
    empresa: 'Moda Viva Confecções',
    slug: 'modaviva',
    accent: '#EC4899',
    codigoOperador: 3001,
    lojas: [
      { nome: 'Moda Viva Iguatemi', codigo: 'MV-IGU', cidade: 'Fortaleza' },
      { nome: 'Moda Viva Centro', codigo: 'MV-CTR', cidade: 'Sobral' },
    ],
    produtos: [
      { nome: 'Camiseta Básica Preta M', tipo: 'masculino', categoria: 'Camisetas', custo: 18, venda: 59, qtd: 80, min: 20, unidade: 'UN' },
      { nome: 'Camisa Social Slim G', tipo: 'masculino', categoria: 'Camisetas', custo: 45, venda: 149, qtd: 30, min: 10, unidade: 'UN' },
      { nome: 'Calça Jeans Masculina 42', tipo: 'masculino', categoria: 'Calças', custo: 62, venda: 189, qtd: 22, min: 12, unidade: 'UN' },
      { nome: 'Vestido Midi Floral M', tipo: 'feminino', categoria: 'Vestidos', custo: 78, venda: 239, qtd: 15, min: 8, unidade: 'UN' },
      { nome: 'Blusa Cropped P', tipo: 'feminino', categoria: 'Camisetas', custo: 24, venda: 79, qtd: 4, min: 15, unidade: 'UN' },
      { nome: 'Legging Fitness M', tipo: 'feminino', categoria: 'Calças', custo: 32, venda: 99, qtd: 40, min: 15, unidade: 'UN' },
      { nome: 'Conjunto Infantil 4 anos', tipo: 'infantil', categoria: 'Camisetas', custo: 35, venda: 109, qtd: 25, min: 10, unidade: 'UN' },
      { nome: 'Tênis Casual Branco 40', tipo: 'calcados', categoria: 'Tênis', custo: 89, venda: 269, qtd: 18, min: 8, unidade: 'PAR' },
      { nome: 'Bolsa Transversal Couro', tipo: 'acessorios', categoria: 'Bolsas', custo: 55, venda: 179, qtd: 12, min: 6, unidade: 'UN' },
      { nome: 'Boné Aba Reta', tipo: 'acessorios', categoria: 'Bonés', custo: 19, venda: 69, qtd: 35, min: 12, unidade: 'UN' },
    ],
    fornecedores: [
      { nome: 'Malharia Nordeste', categoria: 'Fornecedores', cnpj: '22333444000177' },
      { nome: 'Jeans & Cia Atacado', categoria: 'Fornecedores', cnpj: '55666777000122' },
      { nome: 'Calçados do Vale', categoria: 'Fornecedores', cnpj: '88999000000133' },
    ],
    clientes: [
      { nome: 'Marina Costa', segmento: 'PF' },
      { nome: 'Boutique Revenda ME', segmento: 'PJ' },
      { nome: 'Camila Ferreira', segmento: 'PF' },
      { nome: 'Thiago Nogueira', segmento: 'PF' },
      { nome: 'Loja Parceira Centro', segmento: 'PJ' },
    ],
    despesas: [
      { descricao: 'Aluguel Iguatemi', categoria: 'Fixas', valor: 12000 },
      { descricao: 'Condomínio e taxas', categoria: 'Fixas', valor: 2800 },
      { descricao: 'Coleção Primavera - Malharia', categoria: 'Fornecedores', valor: 28500 },
      { descricao: 'Folha de pagamento', categoria: 'Folha', valor: 14200 },
      { descricao: 'Simples Nacional', categoria: 'Impostos', valor: 4100 },
      { descricao: 'Campanha de lançamento', categoria: 'Marketing', valor: 3500 },
    ],
    receitas: [
      { descricao: 'Vendas loja Iguatemi', categoria: 'Vendas', valor: 38900 },
      { descricao: 'Vendas loja Sobral', categoria: 'Vendas', valor: 21400 },
      { descricao: 'Atacado - Boutique Revenda', categoria: 'Vendas', valor: 16700 },
      { descricao: 'Vendas online', categoria: 'Vendas', valor: 9800 },
      { descricao: 'Liquidação de estoque', categoria: 'Vendas', valor: 6200 },
      { descricao: 'Consignado parceiros', categoria: 'Outros', valor: 4300 },
    ],
    funcionarios: [
      { nome: 'Fernanda Rocha', cargo: 'Gerente de loja', salario: 4500 },
      { nome: 'Lucas Pereira', cargo: 'Vendedor', salario: 2200 },
      { nome: 'Aline Barbosa', cargo: 'Estoquista', salario: 2000 },
    ],
    centros: { nome: 'Lojas', filhos: ['Iguatemi', 'Sobral'] },
  },
  {
    setor: 'mercado',
    grupo: 'Grupo Bom Preço',
    empresa: 'Mercado Bom Preço',
    slug: 'bompreco',
    accent: '#22C55E',
    codigoOperador: 4001,
    lojas: [
      { nome: 'Bom Preço Bairro Novo', codigo: 'BP-BNV', cidade: 'Caucaia' },
      { nome: 'Bom Preço Praia', codigo: 'BP-PRA', cidade: 'Fortaleza' },
    ],
    produtos: [
      { nome: 'Arroz Tipo 1 5kg', tipo: 'mercearia', categoria: 'Grãos', custo: 18.9, venda: 27.9, qtd: 120, min: 40, unidade: 'PCT' },
      { nome: 'Feijão Carioca 1kg', tipo: 'mercearia', categoria: 'Grãos', custo: 6.4, venda: 9.9, qtd: 90, min: 30, unidade: 'PCT' },
      { nome: 'Óleo de Soja 900ml', tipo: 'mercearia', categoria: 'Enlatados', custo: 5.2, venda: 8.49, qtd: 15, min: 48, unidade: 'UN', gtin: '7891107101621' },
      { nome: 'Refrigerante Cola 2L', tipo: 'bebidas', categoria: 'Refrigerantes', custo: 5.8, venda: 9.99, qtd: 200, min: 60, unidade: 'UN', gtin: '7894900011517' },
      { nome: 'Cerveja Lata 350ml', tipo: 'bebidas', categoria: 'Cervejas', custo: 2.9, venda: 4.99, qtd: 480, min: 120, unidade: 'UN' },
      { nome: 'Água Mineral 1,5L', tipo: 'bebidas', categoria: 'Refrigerantes', custo: 1.6, venda: 3.49, qtd: 300, min: 100, unidade: 'UN' },
      { nome: 'Queijo Mussarela kg', tipo: 'frios', categoria: 'Laticínios', custo: 32.9, venda: 49.9, qtd: 24, min: 10, unidade: 'KG' },
      { nome: 'Presunto Fatiado kg', tipo: 'frios', categoria: 'Laticínios', custo: 24.5, venda: 38.9, qtd: 8, min: 12, unidade: 'KG' },
      { nome: 'Detergente 500ml', tipo: 'limpeza', categoria: 'Limpeza', custo: 1.9, venda: 3.79, qtd: 150, min: 50, unidade: 'UN' },
      { nome: 'Sabonete 90g', tipo: 'higiene', categoria: 'Limpeza', custo: 1.4, venda: 2.99, qtd: 220, min: 80, unidade: 'UN' },
    ],
    fornecedores: [
      { nome: 'Atacadão Distribuidor', categoria: 'Fornecedores', cnpj: '33444555000166' },
      { nome: 'Laticínios Serra Fresca', categoria: 'Fornecedores', cnpj: '66777888000144' },
      { nome: 'Bebidas Litoral', categoria: 'Fornecedores', cnpj: '99000111000188' },
    ],
    clientes: [
      { nome: 'Ana Cristina Melo', segmento: 'PF' },
      { nome: 'Restaurante Sabor Caseiro', segmento: 'PJ' },
      { nome: 'José Bezerra', segmento: 'PF' },
      { nome: 'Padaria Trigo de Ouro', segmento: 'PJ' },
      { nome: 'Marcos Vinícius', segmento: 'PF' },
    ],
    despesas: [
      { descricao: 'Aluguel loja Bairro Novo', categoria: 'Fixas', valor: 9800 },
      { descricao: 'Energia (câmaras frias)', categoria: 'Fixas', valor: 5600 },
      { descricao: 'Reposição - Atacadão', categoria: 'Fornecedores', valor: 63000 },
      { descricao: 'Folha de pagamento', categoria: 'Folha', valor: 27400 },
      { descricao: 'Simples Nacional', categoria: 'Impostos', valor: 8900 },
      { descricao: 'Manutenção refrigeração', categoria: 'Fixas', valor: 3200 },
    ],
    receitas: [
      { descricao: 'Frente de caixa - semana 1', categoria: 'Vendas', valor: 84200 },
      { descricao: 'Frente de caixa - semana 2', categoria: 'Vendas', valor: 79600 },
      { descricao: 'Vendas atacado - Sabor Caseiro', categoria: 'Vendas', valor: 18300 },
      { descricao: 'Frente de caixa - semana 3', categoria: 'Vendas', valor: 81900 },
      { descricao: 'Convênio Padaria Trigo', categoria: 'Vendas', valor: 12400 },
      { descricao: 'Recicláveis', categoria: 'Outros', valor: 1800 },
    ],
    funcionarios: [
      { nome: 'Rosa Maria Alves', cargo: 'Gerente', salario: 5200 },
      { nome: 'Pedro Henrique', cargo: 'Operador de caixa', salario: 1900 },
      { nome: 'Sandra Lima', cargo: 'Repositora', salario: 1850 },
    ],
    centros: { nome: 'Unidades', filhos: ['Bairro Novo', 'Praia'] },
  },
];

/**
 * `--reset`: apaga SOMENTE os grupos de demonstração (os de NICHOS) e recria tudo.
 * Dados de qualquer outro tenant ficam intactos — por isso o escopo é sempre
 * `grupoId in (...)` / `empresaId in (...)`, nunca `deleteMany()` sem filtro.
 *
 * A ordem espelha `apps/api/tests/helpers.ts::resetDb` (reversa de FK). O que o
 * schema já derruba por cascata NÃO aparece aqui: PagamentoDespesa/RecebimentoReceita
 * (via Despesa/Receita), ItemDocumentoCompra (via DocumentoCompra), EmpresaConfig
 * (via Empresa) e TipoEstoque/Categoria (via Grupo).
 *
 * OperadorCaixa.grupoId é String solta (sem FK) — não cascateia, então é apagado
 * explicitamente; senão sobrariam operadores órfãos com o código já em uso.
 */
async function limparDemo() {
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('[SEGURANÇA] --reset não roda com NODE_ENV=production.');
  }

  const grupos = await prisma.grupo.findMany({
    where: { nome: { in: NICHOS.map((n) => n.grupo) } },
    select: { id: true, nome: true, empresas: { select: { id: true } } },
  });
  if (grupos.length === 0) {
    console.log('  RESET     nenhum grupo de demonstração encontrado — nada a apagar');
    return;
  }

  const grupoIds = grupos.map((g) => g.id);
  const empresaIds = grupos.flatMap((g) => g.empresas.map((e) => e.id));
  // Usuários da demo são exatamente estes e-mails; assim nunca apagamos um
  // usuário real que porventura tenha vínculo com uma empresa de demonstração.
  const emails = NICHOS.flatMap((n) => ['master', 'admin', 'staff'].map((p) => p + '@' + n.slug + '.test'));

  const emEmpresa = { empresaId: { in: empresaIds } };

  await prisma.auditLog.deleteMany({ where: emEmpresa });
  await prisma.backup.deleteMany({ where: emEmpresa });
  // Compras-motor (antes de pedido/estoque/empresa por causa das FKs):
  await prisma.vinculoProdutoFornecedor.deleteMany({ where: emEmpresa });
  await prisma.documentoCompra.deleteMany({ where: emEmpresa });
  // Conciliação bancária (transação → extrato → conta):
  await prisma.transacaoBancaria.deleteMany({ where: emEmpresa });
  await prisma.extratoBancario.deleteMany({ where: emEmpresa });
  await prisma.contaBancaria.deleteMany({ where: emEmpresa });
  await prisma.recorrenciaFinanceira.deleteMany({ where: emEmpresa });
  await prisma.leadHistorico.deleteMany({ where: { lead: emEmpresa } });
  await prisma.oportunidade.deleteMany({ where: emEmpresa });
  await prisma.lead.deleteMany({ where: emEmpresa });
  await prisma.movimentacaoEstoque.deleteMany({ where: { item: emEmpresa } });
  await prisma.descongelamento.deleteMany({ where: { item: emEmpresa } });
  // Transferencia.itemId é String solta (sem FK): o escopo vem pelas unidades.
  await prisma.transferencia.deleteMany({ where: { OR: [{ origem: emEmpresa }, { destino: emEmpresa }] } });
  await prisma.pedidoHistorico.deleteMany({ where: { pedido: emEmpresa } });
  await prisma.itemPedido.deleteMany({ where: { pedido: emEmpresa } });
  await prisma.pedido.deleteMany({ where: emEmpresa });
  await prisma.alerta.deleteMany({ where: emEmpresa });
  await prisma.itemEstoque.deleteMany({ where: emEmpresa });
  await prisma.despesa.deleteMany({ where: emEmpresa });
  await prisma.receita.deleteMany({ where: emEmpresa });
  await prisma.centroCusto.deleteMany({ where: emEmpresa }); // após despesa/receita
  await prisma.cliente.deleteMany({ where: emEmpresa });
  await prisma.fornecedor.deleteMany({ where: emEmpresa });
  await prisma.funcionario.deleteMany({ where: emEmpresa });
  await prisma.operadorCaixa.deleteMany({ where: { grupoId: { in: grupoIds } } });
  await prisma.userPreference.deleteMany({ where: { usuario: { email: { in: emails } } } });
  await prisma.sessao.deleteMany({ where: { usuario: { email: { in: emails } } } });
  await prisma.conviteUsuario.deleteMany({ where: emEmpresa });
  await prisma.usuarioEmpresa.deleteMany({ where: emEmpresa });
  await prisma.usuario.deleteMany({ where: { email: { in: emails } } });
  await prisma.unidade.deleteMany({ where: emEmpresa });
  await prisma.assinatura.deleteMany({ where: { grupoId: { in: grupoIds } } });
  await prisma.empresa.deleteMany({ where: { id: { in: empresaIds } } });
  // Grupo por último: cascateia TipoEstoque + Categoria.
  await prisma.grupo.deleteMany({ where: { id: { in: grupoIds } } });

  console.log('  RESET     ' + grupos.map((g) => g.nome).join(', ') + ' (apagados)');
  // ADR-001: o CRM não escreve no banco do PDV — nem para limpar. Como as empresas
  // recriadas ganham ids novos, a réplica antiga vira órfã (invisível no PDV, pois o
  // operador só enxerga as empresas autorizadas, mas acumula a cada --reset).
  console.log('  AVISO     a réplica do PDV NÃO é limpa aqui (ADR-001). Para zerá-la:');
  console.log('            docker exec perseu-postgres psql -U perseu -d pdv \\');
  console.log('              -c \'TRUNCATE "ProdutoPdv","ClientePdv","OperadorPdv","EmpresaPdv","EventoProcessado" CASCADE\'');
}

async function garantirDev() {
  const email = 'dev@perseu.test';
  const senhaHash = await bcrypt.hash(SENHA, 10);
  const existente = await prisma.usuario.findUnique({ where: { email } });
  if (existente) {
    await prisma.usuario.update({ where: { email }, data: { senhaHash, papelSistema: 'dev', forcarTrocaSenha: false } });
    console.log('  DEV       ' + email + ' (senha redefinida)');
    return;
  }
  await prisma.usuario.create({
    data: { nome: 'Dev Plataforma', email, senhaHash, papelSistema: 'dev', forcarTrocaSenha: false },
  });
  console.log('  DEV       ' + email);
}

/**
 * Operadores de caixa (login do PDV: código + PIN). Idempotente pelo código —
 * pode rodar em grupo novo ou já existente. Sem operador não há como entrar no
 * PDV, e sem entrar no PDV o catálogo nunca aparece.
 */
async function garantirOperadores(n: Nicho, empresaId: string, grupoId: string) {
  const pinHash = await bcrypt.hash(PIN_PDV, 10);
  for (let i = 0; i < 2; i++) {
    const codigo = String(n.codigoOperador + i);
    const papel = i === 0 ? 'gerente' : 'operador';
    const dados = {
      grupoId,
      nome: (i === 0 ? 'Gerente ' : 'Caixa ') + n.empresa.split(' ')[0],
      pinHash,
      papel,
      supervisor: papel !== 'operador',
      empresasAutorizadas: [empresaId],
      ativo: true,
    };
    await prisma.operadorCaixa.upsert({
      where: { codigo },
      update: dados,
      create: { codigo, ...dados },
    });
  }
}

async function popular(n: Nicho, empresaId: string, grupoId: string) {
  const senhaHash = await bcrypt.hash(SENHA, 10);

  // ── Lojas (unidades) ──
  const unidades = [];
  for (const l of n.lojas) {
    unidades.push(
      await prisma.unidade.create({ data: { empresaId, nome: l.nome, codigo: l.codigo, cidade: l.cidade } }),
    );
  }

  // ── Usuários: admin (empresa) e staff (permissões limitadas, testa RBAC) ──
  for (const [papel, permissoes, nome] of [
    ['admin', PERM_TOTAL, 'Admin ' + n.empresa],
    ['staff', PERM_STAFF, 'Operador ' + n.empresa],
  ] as const) {
    const email = papel + '@' + n.slug + '.test';
    await prisma.usuario.create({
      data: {
        nome,
        email,
        senhaHash,
        empresas: { create: [{ empresaId, papel, permissoes: permissoes as unknown as Prisma.InputJsonValue }] },
      },
    });
  }

  // ── Configuração da empresa ──
  await prisma.empresaConfig.create({
    data: { empresaId, corAccent: n.accent, automacoes: { emailAlertas: true, pushAlertas: true } },
  });

  // ── Centros de custo (pai + filhos, para exercitar o rollup) ──
  const centroPai = await prisma.centroCusto.create({
    data: { empresaId, nome: n.centros.nome, codigo: '1', ordem: 0 },
  });
  const centrosFilhos = [];
  for (let i = 0; i < n.centros.filhos.length; i++) {
    centrosFilhos.push(
      await prisma.centroCusto.create({
        data: { empresaId, paiId: centroPai.id, nome: n.centros.filhos[i]!, codigo: '1.' + (i + 1), ordem: i },
      }),
    );
  }

  // ── Fornecedores e clientes ──
  const fornecedores = [];
  for (const f of n.fornecedores) {
    fornecedores.push(
      await prisma.fornecedor.create({
        data: { empresaId, nome: f.nome, categoria: f.categoria, cnpj: f.cnpj, email: 'contato@' + f.cnpj + '.test', telefone: '8530000000', cidade: 'Fortaleza' },
      }),
    );
  }
  const clientes = [];
  for (let i = 0; i < n.clientes.length; i++) {
    const c = n.clientes[i]!;
    clientes.push(
      await prisma.cliente.create({
        data: {
          empresaId, nome: c.nome, segmento: c.segmento,
          email: 'cliente' + i + '@' + n.slug + '.test',
          telefone: '8599' + String(100000 + i),
          cpfCnpj: String(10000000000 + i * 7717),
          totalCompras: 2 + i, valorTotalComprado: dec(400 + i * 350), ticketMedio: dec(200 + i * 50),
          ultimaCompraEm: dia(-(i + 1) * 3),
        },
      }),
    );
  }

  // ── Produtos (alternando entre as duas lojas) ──
  const produtos = [];
  for (let i = 0; i < n.produtos.length; i++) {
    const p = n.produtos[i]!;
    produtos.push(
      await prisma.itemEstoque.create({
        data: {
          empresaId,
          unidadeId: escolha(unidades, i).id,
          tipoEstoque: p.tipo,
          nome: p.nome,
          categoria: p.categoria,
          unidadeMedida: p.unidade,
          sku: n.slug.toUpperCase().slice(0, 3) + '-' + String(1000 + i),
          // GTIN real quando o produto tem um (conferido contra o catálogo
          // aberto); fictício no resto. Sem pelo menos alguns reais, a busca
          // automática de foto NUNCA acha nada na demonstração e a
          // funcionalidade parece quebrada quando na verdade é o dado que é
          // inventado.
          gtin: p.gtin ?? String(7890000000000 + i * 137 + n.slug.length),
          quantidadeAtual: dec(p.qtd),
          quantidadeMinima: dec(p.min),
          custoUnitario: dec(p.custo),
          precoVenda: dec(p.venda),
        },
      }),
    );
  }

  // ── Movimentações de estoque (ledger) ──
  for (let i = 0; i < produtos.length; i++) {
    const p = produtos[i]!;
    await prisma.movimentacaoEstoque.create({
      data: {
        itemId: p.id, tipo: 'entrada', quantidade: dec(Number(p.quantidadeAtual)), custoUnitario: p.custoUnitario,
        data: dia(-20 + i), responsavel: 'Seed demo', motivo: 'entrada_nf', status: 'aprovada',
      },
    });
    if (i % 3 === 0) {
      await prisma.movimentacaoEstoque.create({
        data: {
          itemId: p.id, tipo: 'saida', quantidade: dec(Math.max(1, Math.round(Number(p.quantidadeAtual) * 0.1))),
          custoUnitario: p.custoUnitario, data: dia(-5 + i), responsavel: 'Seed demo', status: 'aprovada',
        },
      });
    }
  }
  // uma baixa PENDENTE por empresa — alimenta a tela de Aprovações
  await prisma.movimentacaoEstoque.create({
    data: {
      itemId: produtos[1]!.id, tipo: 'saida', quantidade: dec(2), custoUnitario: produtos[1]!.custoUnitario,
      data: dia(-1), responsavel: 'Operador ' + n.empresa, motivo: 'quebra', status: 'pendente',
      observacao: 'Produto avariado no transporte',
    },
  });

  // ── Despesas: mistura de paga, pendente e atrasada ──
  for (let i = 0; i < n.despesas.length; i++) {
    const d = n.despesas[i]!;
    const estado = i % 3; // 0 pago, 1 pendente, 2 atrasado
    const venc = estado === 2 ? dia(-8 - i) : estado === 0 ? dia(-4 - i) : dia(5 + i);
    await prisma.despesa.create({
      data: {
        empresaId,
        descricao: d.descricao,
        categoria: d.categoria,
        valor: dec(d.valor),
        dataVencimento: venc,
        status: estado === 0 ? 'Pago' : 'Pendente',
        centroCustoId: escolha(centrosFilhos, i).id,
        fornecedorId: d.categoria === 'Fornecedores' ? escolha(fornecedores, i).id : null,
        ...(estado === 0
          ? { dataPagamento: venc, valorPago: dec(d.valor), formaPagamento: 'PIX' }
          : { dataPrevistaPagamento: venc }),
      },
    });
  }

  // ── Receitas ──
  for (let i = 0; i < n.receitas.length; i++) {
    const r = n.receitas[i]!;
    const recebida = i % 3 !== 1;
    const data = dia(-2 - i * 2);
    await prisma.receita.create({
      data: {
        empresaId,
        descricao: r.descricao,
        categoria: r.categoria,
        valor: dec(r.valor),
        data,
        status: recebida ? 'Recebida' : 'Pendente',
        centroCustoId: escolha(centrosFilhos, i).id,
        clienteId: i < clientes.length ? clientes[i]!.id : null,
        ...(recebida ? { dataRecebimento: data } : { dataPrevistaRecebimento: dia(4 + i) }),
      },
    });
  }

  // ── Pedidos (venda) com itens e baixa de estoque ──
  for (let i = 0; i < 3; i++) {
    const p1 = escolha(produtos, i);
    const p2 = escolha(produtos, i + 4);
    const q1 = 2;
    const q2 = 1;
    const sub1 = Number(p1.precoVenda ?? p1.custoUnitario) * q1;
    const sub2 = Number(p2.precoVenda ?? p2.custoUnitario) * q2;
    await prisma.pedido.create({
      data: {
        empresaId,
        numero: 'DEMO-' + n.slug.toUpperCase().slice(0, 3) + '-' + String(1001 + i),
        tipo: 'Venda',
        data: dia(-3 - i),
        status: i === 0 ? 'Entregue' : i === 1 ? 'Confirmado' : 'Rascunho',
        valorTotal: dec(sub1 + sub2),
        pagamento: i === 0 ? 'Pago' : 'Não pago',
        clienteId: escolha(clientes, i).id,
        itens: {
          create: [
            { produtoId: p1.id, produtoNome: p1.nome, quantidade: dec(q1), precoUnitario: dec(Number(p1.precoVenda ?? 0)), subtotal: dec(sub1) },
            { produtoId: p2.id, produtoNome: p2.nome, quantidade: dec(q2), precoUnitario: dec(Number(p2.precoVenda ?? 0)), subtotal: dec(sub2) },
          ],
        },
      },
    });
  }

  // ── Funcionários (RH) ──
  for (let i = 0; i < n.funcionarios.length; i++) {
    const f = n.funcionarios[i]!;
    await prisma.funcionario.create({
      data: {
        empresaId, unidadeId: escolha(unidades, i).id, nome: f.nome, cargo: f.cargo,
        status: 'Ativo', salario: dec(f.salario), dataAdmissao: dia(-365 - i * 120),
      },
    });
  }

  await garantirOperadores(n, empresaId, grupoId);

  // ── Conciliação bancária: conta + extrato + transações ──
  const conta = await prisma.contaBancaria.create({
    data: { empresaId, nome: 'Conta PJ ' + n.empresa.split(' ')[0], banco: '341', agencia: '1234', numero: '56789-0', ativo: true },
  });
  const extrato = await prisma.extratoBancario.create({
    data: {
      empresaId, contaBancariaId: conta.id, origem: 'ofx', nomeArquivo: 'extrato-demo.ofx',
      hashArquivo: 'demo-' + n.slug + '-' + Date.now(),
      periodoInicio: dia(-30), periodoFim: dia(0), qtdTransacoes: 4,
      totalCreditos: dec(n.receitas[0]!.valor), totalDebitos: dec(n.despesas[0]!.valor),
    },
  });
  const transacoes = [
    { desc: n.receitas[0]!.descricao, valor: n.receitas[0]!.valor, tipo: 'credito', off: -2 },
    { desc: n.despesas[0]!.descricao, valor: -n.despesas[0]!.valor, tipo: 'debito', off: -4 },
    { desc: 'TARIFA PACOTE SERVICOS', valor: -89.9, tipo: 'debito', off: -6 },
    { desc: 'PIX RECEBIDO CLIENTE', valor: 1250, tipo: 'credito', off: -7 },
  ];
  for (let i = 0; i < transacoes.length; i++) {
    const t = transacoes[i]!;
    await prisma.transacaoBancaria.create({
      data: {
        empresaId, contaBancariaId: conta.id, extratoId: extrato.id,
        data: dia(t.off), valor: dec(t.valor), tipo: t.tipo, descricao: t.desc,
        dedupeKey: 'demo:' + n.slug + ':' + i, status: 'pendente',
      },
    });
  }

  // ── CRM comercial: leads e oportunidades ──
  const statusLead = ['novo', 'contato', 'qualificado', 'convertido'];
  const etapas = ['novo', 'contato', 'proposta', 'negociacao', 'fechado_ganho'];
  for (let i = 0; i < 5; i++) {
    const lead = await prisma.lead.create({
      data: {
        empresaId,
        nome: 'Lead ' + (i + 1) + ' - ' + n.empresa.split(' ')[0],
        email: 'lead' + i + '@' + n.slug + '.test',
        telefone: '8598' + String(700000 + i),
        origem: escolha(['site', 'indicacao', 'redes', 'evento'], i),
        status: escolha(statusLead, i),
      },
    });
    await prisma.oportunidade.create({
      data: {
        empresaId, leadId: lead.id,
        titulo: 'Proposta ' + (i + 1) + ' - ' + n.empresa.split(' ')[0],
        etapa: escolha(etapas, i),
        valorEstimado: dec(3000 + i * 2500),
        probabilidade: 20 + i * 15,
        dataFechamentoPrevista: dia(10 + i * 5),
      },
    });
  }

  // ── Recorrências financeiras ──
  await prisma.recorrenciaFinanceira.create({
    data: {
      empresaId, tipo: 'despesa', descricao: n.despesas[0]!.descricao + ' (mensal)',
      categoria: 'Fixas', valor: dec(n.despesas[0]!.valor), diaVencimento: 10,
      ativa: true, proximaGeracao: dia(10),
    },
  });

  // ── Documento de compra em CONFERÊNCIA (para testar aprovação no app) ──
  const doc = await prisma.documentoCompra.create({
    data: {
      empresaId,
      origem: 'xml',
      status: 'conferencia',
      fornecedorNome: n.fornecedores[0]!.nome,
      fornecedorCnpj: n.fornecedores[0]!.cnpj,
      fornecedorId: fornecedores[0]!.id,
      numeroNota: String(90000 + n.slug.length),
      chaveNfe: '35260' + String(Date.now()).slice(-9) + String(n.slug.length).padStart(2, '0') + '0'.repeat(28).slice(0, 28),
      dataEmissao: dia(-2),
      valorTotal: dec(Number(produtos[0]!.custoUnitario) * 10 + Number(produtos[3]!.custoUnitario) * 20),
      confiancaMedia: dec(97),
    },
  });
  await prisma.itemDocumentoCompra.createMany({
    data: [
      {
        documentoId: doc.id, descricaoNota: produtos[0]!.nome.toUpperCase(), produtoId: produtos[0]!.id,
        produtoNomeSnapshot: produtos[0]!.nome, quantidade: dec(10), unidade: produtos[0]!.unidadeMedida,
        valorUnitario: new Prisma.Decimal(Number(produtos[0]!.custoUnitario).toFixed(4)),
        valorTotal: dec(Number(produtos[0]!.custoUnitario) * 10),
        valorLiquido: dec(Number(produtos[0]!.custoUnitario) * 10),
        statusVinculo: 'vinculado', confianca: dec(99), ordem: 0,
      },
      {
        documentoId: doc.id, descricaoNota: produtos[3]!.nome.toUpperCase(), produtoId: produtos[3]!.id,
        produtoNomeSnapshot: produtos[3]!.nome, quantidade: dec(20), unidade: produtos[3]!.unidadeMedida,
        valorUnitario: new Prisma.Decimal(Number(produtos[3]!.custoUnitario).toFixed(4)),
        valorTotal: dec(Number(produtos[3]!.custoUnitario) * 20),
        valorLiquido: dec(Number(produtos[3]!.custoUnitario) * 20),
        statusVinculo: 'vinculado', confianca: dec(95), ordem: 1,
      },
    ],
  });

  return { unidades: unidades.length, produtos: produtos.length, clientes: clientes.length };
}

/**
 * Publica o catalogo dos grupos demo para o PDV (ADR-002/003: o PDV tem banco
 * proprio e so conhece o que chega por evento). Sem isto o caixa abre vazio.
 * Roda SEMPRE - inclusive quando os grupos ja existiam.
 */
async function sincronizarPdv() {
  const empresas = await prisma.empresa.findMany({
    where: { nome: { in: NICHOS.map((n) => n.empresa) } },
    include: { grupo: { select: { id: true, nome: true } }, config: { select: { automacoes: true } } },
  });
  if (empresas.length === 0) return;

  const ids = empresas.map((e) => e.id);
  const grupoIds = [...new Set(empresas.map((e) => e.grupoId).filter((g): g is string => !!g))];

  for (const e of empresas) {
    await publicarEmpresaUpsert(
      empresaUpsertDe({ id: e.id, nome: e.nome, grupoNome: e.grupo?.nome ?? null, automacoes: e.config?.automacoes }),
    );
  }
  const produtos = await prisma.itemEstoque.findMany({ where: { empresaId: { in: ids }, deletedAt: null } });
  for (const i of produtos) await publicarProdutoUpsert(produtoDeItem(i));

  const clientes = await prisma.cliente.findMany({ where: { empresaId: { in: ids }, deletedAt: null } });
  for (const c of clientes) await publicarClienteUpsert(clienteUpsertDe(c));

  const nomePorEmpresa = new Map(empresas.map((e) => [e.id, e.nome]));
  const operadores = await prisma.operadorCaixa.findMany({ where: { grupoId: { in: grupoIds } } });
  for (const o of operadores) {
    await publicarOperadorUpsert({
      id: o.id, grupoId: o.grupoId, nome: o.nome, codigo: o.codigo, pinHash: o.pinHash,
      ativo: o.ativo, papel: o.papel as 'operador', supervisor: o.supervisor,
      empresas: o.empresasAutorizadas.map((id) => ({ id, nome: nomePorEmpresa.get(id) ?? id })),
    });
  }

  console.log(
    '  SYNC PDV  ' + empresas.length + ' empresas - ' + produtos.length + ' produtos - ' +
      clientes.length + ' clientes - ' + operadores.length + ' operadores publicados',
  );
}


async function main() {
  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log('║   PERSEU — seed de demonstração (3 nichos)           ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  if (RESET) {
    await limparDemo();
    console.log('');
  }

  await garantirDev();
  console.log('');

  for (const n of NICHOS) {
    const masterEmail = 'master@' + n.slug + '.test';
    const jaExiste = await prisma.usuario.findUnique({ where: { email: masterEmail } });
    if (jaExiste) {
      // grupo já existe: não recria nada, mas garante o que pode faltar
      const emp = await prisma.empresa.findFirst({ where: { nome: n.empresa }, select: { id: true, grupoId: true } });
      if (emp?.grupoId) await garantirOperadores(n, emp.id, emp.grupoId);
      console.log('  EXISTE    ' + n.grupo + ' (operadores de PDV conferidos)');
      continue;
    }

    const r = await provisionarGrupo({
      nomeGrupo: n.grupo,
      setor: n.setor,
      corAccent: n.accent,
      empresaNome: n.empresa,
      masterNome: 'Master ' + n.empresa,
      masterEmail,
      masterSenha: SENHA,
    });

    const extra = await popular(n, r.empresaId, r.grupoId);
    console.log(
      '  CRIADO    ' + n.grupo.padEnd(22) + ' [' + n.setor + ']  ' +
        extra.unidades + ' lojas · ' + extra.produtos + ' produtos · ' + r.tiposCriados + ' tipos de estoque',
    );
  }

  console.log('');
  await sincronizarPdv();

  console.log('\n────────────────────────── ACESSOS ──────────────────────────');
  console.log('  Senha para TODOS os usuários:  ' + SENHA + '\n');
  console.log('  Plataforma (DEV):   dev@perseu.test');
  for (const n of NICHOS) {
    console.log('\n  ' + n.grupo + '  [' + n.setor + ']');
    console.log('    master@' + n.slug + '.test    acesso total ao grupo');
    console.log('    admin@' + n.slug + '.test     administra a empresa');
    console.log('    staff@' + n.slug + '.test     só estoque/pedidos (testa RBAC)');
    console.log('    PDV: codigo ' + n.codigoOperador + ' (gerente) / ' + (n.codigoOperador + 1) + ' (caixa) - PIN ' + PIN_PDV);
  }
  console.log('\n─────────────────────────────────────────────────────────────\n');
}

main()
  .catch((e) => {
    console.error('\nFALHOU:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
    // a fila do BullMQ mantem o event loop vivo - encerra explicitamente
    setTimeout(() => process.exit(0), 1500);
  });
