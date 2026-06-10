/**
 * Seed relacional consistente para ambiente de desenvolvimento.
 * NÃO é mock visual — respeita schema, relacionamentos e regras de domínio.
 *
 * Constrói:
 *   3 empresas × até 2 unidades × ~8 usuários (master/admin/staff)
 *   Fornecedores → Pedidos de Compra → MovimentaçãoEstoque (entrada) → ItemEstoque
 *   Clientes    → Pedidos de Venda  → MovimentaçãoEstoque (saída)  → Receitas
 *   Despesas (algumas atrasadas) → consumidas pelos KPIs e jobs de alerta
 *   Funcionarios para folha/turnover
 */
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { gerarNumeroPedido } from '@churrascaria/shared';

const prisma = new PrismaClient();

const BCRYPT_ROUNDS = 12;
const SENHA_PADRAO = 'Churrasco@2026';

// Fix a "hoje" determinístico para o seed coerente com a spec (14/05 → 25/05/2026)
const HOJE = new Date('2026-05-25T12:00:00Z');

function diasAtras(dias: number): Date {
  const d = new Date(HOJE);
  d.setDate(d.getDate() - dias);
  return d;
}

function daysFromNow(dias: number): Date {
  const d = new Date(HOJE);
  d.setDate(d.getDate() + dias);
  return d;
}

async function clear() {
  // Ordem reversa de dependências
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
}

async function main() {
  console.log('🧹 Limpando banco...');
  await clear();

  console.log('🏢 Grupo, empresas e unidades...');
  // Grupo Camerino — vincula todas as empresas (necessário p/ painel master,
  // auditoria, branding e qualquer feature com escopo de grupo).
  const grupo = await prisma.grupo.create({
    data: { nome: 'Grupo Camerino' },
  });
  const cia = await prisma.empresa.create({
    data: { nome: 'Cia. do Churrasco', cnpj: '12.345.678/0001-90', grupoId: grupo.id },
  });
  const camerino = await prisma.empresa.create({
    data: { nome: 'Camerino', cnpj: '23.456.789/0001-01', grupoId: grupo.id },
  });
  const johnny = await prisma.empresa.create({
    data: { nome: 'Johnny Rockets', cnpj: '34.567.890/0001-12', grupoId: grupo.id },
  });

  const ciaFor = await prisma.unidade.create({
    data: { empresaId: cia.id, nome: 'Fortaleza', codigo: 'FOR', cidade: 'Fortaleza' },
  });
  const ciaJn = await prisma.unidade.create({
    data: { empresaId: cia.id, nome: 'Juazeiro do Norte', codigo: 'JN', cidade: 'Juazeiro do Norte' },
  });
  const camerinoJn = await prisma.unidade.create({
    data: { empresaId: camerino.id, nome: 'Juazeiro do Norte', codigo: 'JN', cidade: 'Juazeiro do Norte' },
  });
  const johnnyJn = await prisma.unidade.create({
    data: { empresaId: johnny.id, nome: 'Juazeiro do Norte', codigo: 'JN', cidade: 'Juazeiro do Norte' },
  });

  console.log('👤 Usuários e permissões...');
  const senhaHash = await bcrypt.hash(SENHA_PADRAO, BCRYPT_ROUNDS);

  const permissoesMaster = [
    { modulo: '*', acoes: ['visualizar', 'criar', 'editar', 'excluir', 'exportar'] },
  ];
  const permissoesAdmin = permissoesMaster;
  const permissoesStaff = [
    { modulo: 'estoque', acoes: ['visualizar', 'criar', 'editar'] },
    { modulo: 'pedidos', acoes: ['visualizar', 'criar'] },
  ];

  const lucas = await prisma.usuario.create({
    data: {
      nome: 'Lucas Camerino',
      email: 'lucas@grupocamerino.com.br',
      senhaHash,
      empresas: {
        create: [
          { empresaId: cia.id, papel: 'master', permissoes: permissoesMaster },
          { empresaId: camerino.id, papel: 'master', permissoes: permissoesMaster },
          { empresaId: johnny.id, papel: 'master', permissoes: permissoesMaster },
        ],
      },
    },
  });

  const ana = await prisma.usuario.create({
    data: {
      nome: 'Ana Camerino',
      email: 'ana@grupocamerino.com.br',
      senhaHash,
      empresas: {
        create: [
          { empresaId: cia.id, papel: 'admin', permissoes: permissoesAdmin },
          { empresaId: camerino.id, papel: 'admin', permissoes: permissoesAdmin },
          { empresaId: johnny.id, papel: 'admin', permissoes: permissoesAdmin },
        ],
      },
    },
  });

  const raphael = await prisma.usuario.create({
    data: {
      nome: 'Raphael Sarmento',
      email: 'raphael@ciadochurrasco.com.br',
      senhaHash,
      empresas: {
        create: [{ empresaId: cia.id, papel: 'admin', permissoes: permissoesAdmin }],
      },
    },
  });

  const yarla = await prisma.usuario.create({
    data: {
      nome: 'Yarla Souza',
      email: 'yarla@camerino.com.br',
      senhaHash,
      empresas: {
        create: [{ empresaId: camerino.id, papel: 'staff', permissoes: permissoesStaff }],
      },
    },
  });

  await prisma.userPreference.createMany({
    data: [
      { usuarioId: lucas.id, empresaPadraoId: cia.id, unidadePadraoId: ciaFor.id },
      { usuarioId: ana.id, empresaPadraoId: cia.id, unidadePadraoId: ciaFor.id },
      { usuarioId: raphael.id, empresaPadraoId: cia.id, unidadePadraoId: ciaFor.id },
      { usuarioId: yarla.id, empresaPadraoId: camerino.id, unidadePadraoId: camerinoJn.id },
    ],
  });

  console.log('🏭 Fornecedores...');
  const fornecedoresData = [
    { empresaId: cia.id, nome: 'Frigorífico Bom Boi', categoria: 'Carnes', cidade: 'Fortaleza', cnpj: '45.678.901/0001-23' },
    { empresaId: cia.id, nome: 'DSA Distribuidora', categoria: 'Insumos', cidade: 'Fortaleza', cnpj: '56.789.012/0001-34' },
    { empresaId: cia.id, nome: 'Eco Bebidas Ltda', categoria: 'Bebidas', cidade: 'Fortaleza', cnpj: '67.890.123/0001-45' },
    { empresaId: cia.id, nome: 'Le Creuset', categoria: 'Insumos', cidade: 'São Paulo', cnpj: '78.901.234/0001-56' },
    { empresaId: cia.id, nome: 'Padaria Norte', categoria: 'Padaria', cidade: 'Fortaleza', cnpj: '89.012.345/0001-67' },
    { empresaId: camerino.id, nome: 'Brisa Telecom', categoria: 'Serviços', cidade: 'Fortaleza', cnpj: '90.123.456/0001-78' },
    { empresaId: camerino.id, nome: 'Unimed Cariri', categoria: 'Serviços', cidade: 'Juazeiro do Norte', cnpj: '01.234.567/0001-89' },
    { empresaId: johnny.id, nome: 'Embalagens Norte', categoria: 'Embalagens', cidade: 'Fortaleza', cnpj: '12.345.678/0001-91' },
  ];
  const fornecedores = await Promise.all(
    fornecedoresData.map((d) => prisma.fornecedor.create({ data: { ...d, createdById: lucas.id } })),
  );
  const [bomBoi, dsa, ecoBebidas, leCreuset, padariaNorte, brisa, unimed, embalagensNorte] = fornecedores;

  console.log('🛒 Clientes...');
  const clientesData = [
    { empresaId: cia.id, nome: 'Eventos Premium SP', email: 'contato@eventospremium.com.br', telefone: '(11) 99999-1234', segmento: 'PJ', cpfCnpj: '11.111.111/0001-11' },
    { empresaId: cia.id, nome: 'Hotel Costa Atlântica', email: 'eventos@costaatlantica.com', telefone: '(85) 3231-2222', segmento: 'PJ', cpfCnpj: '22.222.222/0001-22' },
    { empresaId: cia.id, nome: 'Maria Oliveira', email: 'maria.oliveira@gmail.com', telefone: '(85) 98888-1111', segmento: 'PF', cpfCnpj: '111.222.333-44' },
    { empresaId: cia.id, nome: 'João Silva', email: 'joao.silva@hotmail.com', telefone: '(85) 98888-2222', segmento: 'PF', cpfCnpj: '222.333.444-55' },
    { empresaId: camerino.id, nome: 'Buffet Sabor & Arte', email: 'reservas@saborarte.com.br', telefone: '(88) 3511-3333', segmento: 'PJ', cpfCnpj: '33.333.333/0001-33' },
    { empresaId: camerino.id, nome: 'Carlos Mendes', email: 'carlos.m@yahoo.com', telefone: '(88) 99999-3333', segmento: 'PF', cpfCnpj: '333.444.555-66' },
    { empresaId: johnny.id, nome: 'Shopping Cariri', email: 'eventos@shoppingcariri.com.br', telefone: '(88) 3535-4444', segmento: 'PJ', cpfCnpj: '44.444.444/0001-44' },
  ];
  const clientes = await Promise.all(
    clientesData.map((d) => prisma.cliente.create({ data: { ...d, createdById: lucas.id } })),
  );

  console.log('📦 Itens de estoque (4 estoques × ~30 itens)...');
  const camaraFriaData = [
    { nome: 'BACALHAU', categoria: 'Pescados', qty: 0, min: 2, custo: 89.9, unidadeId: ciaFor.id },
    { nome: 'CAMARÃO GG', categoria: 'Pescados', qty: 2, min: 5, custo: 78.5, unidadeId: ciaFor.id, validade: daysFromNow(2) },
    { nome: 'CAMARÃO MÉDIO', categoria: 'Pescados', qty: 8, min: 5, custo: 52.0, unidadeId: ciaFor.id, validade: daysFromNow(5) },
    { nome: 'CAPA DE FILÉ', categoria: 'Bovina', qty: 2, min: 10, custo: 42.0, unidadeId: ciaFor.id, validade: daysFromNow(7) },
    { nome: 'Capa de filé', categoria: 'Bovina', qty: 0, min: 5, custo: 42.0, unidadeId: ciaJn.id },
    { nome: 'CAPA DO CHEFE', categoria: 'Bovina', qty: 0, min: 5, custo: 56.0, unidadeId: ciaFor.id },
    { nome: 'CONTRA FILÉ', categoria: 'Bovina', qty: 14, min: 1, custo: 48.0, unidadeId: ciaFor.id },
    { nome: 'CORAÇÃO DE FRANGO', categoria: 'Aves', qty: 10, min: 5, custo: 18.5, unidadeId: ciaJn.id, validade: daysFromNow(5) },
    { nome: 'COSTELA BOVINA', categoria: 'Bovina', qty: 28, min: 10, custo: 38.0, unidadeId: ciaFor.id },
    { nome: 'COXA E SOBRECOXA', categoria: 'Aves', qty: 42, min: 15, custo: 14.0, unidadeId: ciaFor.id },
    { nome: 'FILÉ MIGNON', categoria: 'Bovina', qty: 6, min: 8, custo: 84.0, unidadeId: ciaFor.id, validade: daysFromNow(10) },
    { nome: 'FRALDINHA', categoria: 'Bovina', qty: 18, min: 10, custo: 44.0, unidadeId: ciaFor.id },
    { nome: 'LINGUIÇA TOSCANA', categoria: 'Embutidos', qty: 24, min: 12, custo: 22.0, unidadeId: ciaFor.id },
    { nome: 'PICANHA', categoria: 'Bovina', qty: 12, min: 8, custo: 78.0, unidadeId: ciaFor.id, codigoQr: 'CAM-FRIA-PICANHA-001' },
  ];

  const estoqueSecoData = [
    { nome: 'Farofa Pronta 500g', categoria: 'Acompanhamento', qty: 28, min: 40, custo: 8.5 },
    { nome: 'Azeite Extra Virgem 500ml', categoria: 'Óleo', qty: 14, min: 20, custo: 32.0 },
    { nome: 'Sal Grosso 1kg', categoria: 'Tempero', qty: 80, min: 30, custo: 3.5 },
    { nome: 'Carvão 5kg', categoria: 'Combustível', qty: 45, min: 20, custo: 22.0 },
    { nome: 'Pão de Alho 500g', categoria: 'Padaria', qty: 32, min: 25, custo: 12.0 },
    { nome: 'Arroz 5kg', categoria: 'Grão', qty: 18, min: 25, custo: 28.0 },
  ];

  const bebidasData = [
    { nome: 'Brahma Pilsen 600ml', categoria: 'Cerveja', qty: 0, min: 100, custo: 5.5, unidadeId: ciaFor.id },
    { nome: 'Coca-Cola 2L', categoria: 'Refrigerante', qty: 120, min: 50, custo: 9.0, unidadeId: ciaFor.id },
    { nome: 'Suco Del Valle Laranja 1L', categoria: 'Suco', qty: 45, min: 30, custo: 7.5, unidadeId: ciaFor.id },
    { nome: 'Água Mineral 500ml', categoria: 'Água', qty: 220, min: 100, custo: 1.8, unidadeId: ciaFor.id },
    { nome: 'Vinho Tinto Reserva', categoria: 'Vinho', qty: 18, min: 24, custo: 65.0, unidadeId: ciaFor.id },
  ];

  const descartaveisData = [
    { nome: 'Talher Plástico Faca', categoria: 'Talher', qty: 0, min: 500, custo: 0.15 },
    { nome: 'Copo Plástico 200ml', categoria: 'Embalagem', qty: 1200, min: 1500, custo: 0.08 },
    { nome: 'Guardanapo Branco', categoria: 'Higiene', qty: 8400, min: 2000, custo: 0.03 },
    { nome: 'Sacola Plástica 60L', categoria: 'Limpeza', qty: 320, min: 200, custo: 0.45 },
    { nome: 'Embalagem Marmita G', categoria: 'Embalagem', qty: 480, min: 300, custo: 0.85 },
  ];

  const itensCriados: { id: string; nome: string; tipo: string; custo: number }[] = [];

  for (const it of camaraFriaData) {
    const item = await prisma.itemEstoque.create({
      data: {
        empresaId: cia.id,
        unidadeId: it.unidadeId,
        tipoEstoque: 'camara-fria',
        nome: it.nome,
        categoria: it.categoria,
        quantidadeAtual: it.qty,
        quantidadeMinima: it.min,
        custoUnitario: it.custo,
        ...(it.codigoQr ? { codigoQr: it.codigoQr } : {}),
        ...(it.validade ? { dataValidade: it.validade } : {}),
        createdById: lucas.id,
      },
    });
    itensCriados.push({ id: item.id, nome: it.nome, tipo: 'camara-fria', custo: it.custo });
  }
  for (const it of estoqueSecoData) {
    const item = await prisma.itemEstoque.create({
      data: {
        empresaId: cia.id,
        tipoEstoque: 'estoque-seco',
        nome: it.nome,
        categoria: it.categoria,
        quantidadeAtual: it.qty,
        quantidadeMinima: it.min,
        custoUnitario: it.custo,
        createdById: lucas.id,
      },
    });
    itensCriados.push({ id: item.id, nome: it.nome, tipo: 'estoque-seco', custo: it.custo });
  }
  for (const it of bebidasData) {
    const item = await prisma.itemEstoque.create({
      data: {
        empresaId: cia.id,
        unidadeId: it.unidadeId,
        tipoEstoque: 'bebidas',
        nome: it.nome,
        categoria: it.categoria,
        quantidadeAtual: it.qty,
        quantidadeMinima: it.min,
        custoUnitario: it.custo,
        createdById: lucas.id,
      },
    });
    itensCriados.push({ id: item.id, nome: it.nome, tipo: 'bebidas', custo: it.custo });
  }
  for (const it of descartaveisData) {
    const item = await prisma.itemEstoque.create({
      data: {
        empresaId: cia.id,
        tipoEstoque: 'descartaveis',
        nome: it.nome,
        categoria: it.categoria,
        quantidadeAtual: it.qty,
        quantidadeMinima: it.min,
        custoUnitario: it.custo,
        createdById: lucas.id,
      },
    });
    itensCriados.push({ id: item.id, nome: it.nome, tipo: 'descartaveis', custo: it.custo });
  }

  console.log('📋 Pedidos de compra entregues (geram entradas de estoque)...');
  // Compra do Frigorífico Bom Boi → 30 dias atrás → entregue → movimentações de entrada
  const compraData = diasAtras(30);
  const itemPicanha = itensCriados.find((i) => i.nome === 'PICANHA')!;
  const itemCostela = itensCriados.find((i) => i.nome === 'COSTELA BOVINA')!;
  const numero1 = gerarNumeroPedido(compraData, 1);

  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: numero1,
      tipo: 'Compra',
      fornecedorId: bomBoi!.id,
      data: compraData,
      status: 'Entregue',
      pagamento: 'Pago',
      valorTotal: 8240,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itemPicanha.id, produtoNome: itemPicanha.nome, quantidade: 60, precoUnitario: 78, subtotal: 4680 },
          { produtoId: itemCostela.id, produtoNome: itemCostela.nome, quantidade: 90, precoUnitario: 38, subtotal: 3420 },
        ],
      },
      movimentacoes: {
        create: [
          { itemId: itemPicanha.id, tipo: 'entrada', quantidade: 60, responsavel: 'Pedido', data: compraData, createdById: lucas.id },
          { itemId: itemCostela.id, tipo: 'entrada', quantidade: 90, responsavel: 'Pedido', data: compraData, createdById: lucas.id },
        ],
      },
    },
  });

  // Pedidos abertos para alimentar KPIs de "Pendentes/Processando/Enviados"
  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: gerarNumeroPedido(diasAtras(2), 2),
      tipo: 'Compra',
      fornecedorId: ecoBebidas!.id,
      data: diasAtras(2),
      status: 'Processando',
      pagamento: 'Pago',
      valorTotal: 2150,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itensCriados.find((i) => i.nome === 'Coca-Cola 2L')!.id, produtoNome: 'Coca-Cola 2L', quantidade: 60, precoUnitario: 9, subtotal: 540 },
          { produtoId: itensCriados.find((i) => i.nome === 'Água Mineral 500ml')!.id, produtoNome: 'Água Mineral 500ml', quantidade: 800, precoUnitario: 1.8, subtotal: 1440 },
        ],
      },
    },
  });

  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: gerarNumeroPedido(diasAtras(1), 3),
      tipo: 'Compra',
      fornecedorId: leCreuset!.id,
      data: diasAtras(1),
      status: 'Pendente',
      pagamento: 'Não pago',
      valorTotal: 4951.17,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itensCriados[0]!.id, produtoNome: 'Insumos diversos', quantidade: 1, precoUnitario: 4951.17, subtotal: 4951.17 },
        ],
      },
    },
  });

  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: gerarNumeroPedido(diasAtras(5), 4),
      tipo: 'Venda',
      clienteId: clientes[0]!.id,
      data: diasAtras(5),
      status: 'Entregue',
      pagamento: 'Pago',
      valorTotal: 12400,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itemPicanha.id, produtoNome: itemPicanha.nome, quantidade: 80, precoUnitario: 155, subtotal: 12400 },
        ],
      },
    },
  });

  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: gerarNumeroPedido(diasAtras(10), 5),
      tipo: 'Venda',
      clienteId: clientes[1]!.id,
      data: diasAtras(10),
      status: 'Entregue',
      pagamento: 'Pago',
      valorTotal: 8200,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itemPicanha.id, produtoNome: itemPicanha.nome, quantidade: 52, precoUnitario: 158, subtotal: 8200 },
        ],
      },
    },
  });

  await prisma.pedido.create({
    data: {
      empresaId: cia.id,
      numero: gerarNumeroPedido(diasAtras(3), 6),
      tipo: 'Transferência',
      data: diasAtras(3),
      status: 'Enviado',
      pagamento: 'N/A',
      valorTotal: 0,
      createdById: lucas.id,
      itens: {
        create: [
          { produtoId: itemPicanha.id, produtoNome: itemPicanha.nome, quantidade: 5, precoUnitario: 0, subtotal: 0 },
        ],
      },
    },
  });

  console.log('💰 Receitas (algumas pendentes/inadimplentes para KPIs)...');
  const receitasData = [
    { empresaId: cia.id, data: diasAtras(0), descricao: 'Vendas Diárias FOR', categoria: 'Vendas', valor: 39_680, status: 'Recebida', clienteId: undefined },
    { empresaId: cia.id, data: diasAtras(1), descricao: 'Vendas Diárias FOR', categoria: 'Vendas', valor: 35_400, status: 'Recebida' },
    { empresaId: cia.id, data: diasAtras(2), descricao: 'Vendas Diárias FOR', categoria: 'Vendas', valor: 33_120, status: 'Recebida' },
    { empresaId: cia.id, data: diasAtras(5), descricao: 'Evento Eventos Premium SP', categoria: 'Serviços', valor: 12_400, status: 'Recebida', clienteId: clientes[0]!.id },
    { empresaId: cia.id, data: diasAtras(10), descricao: 'Evento Hotel Costa Atlântica', categoria: 'Serviços', valor: 8_200, status: 'Recebida', clienteId: clientes[1]!.id },
    { empresaId: cia.id, data: diasAtras(15), descricao: 'Buffet corporativo', categoria: 'Serviços', valor: 6_500, status: 'Pendente', clienteId: clientes[2]!.id },
    { empresaId: cia.id, data: diasAtras(45), descricao: 'Evento atrasado pagamento', categoria: 'Serviços', valor: 4_200, status: 'Inadimplente', clienteId: clientes[3]!.id },
    { empresaId: camerino.id, data: diasAtras(0), descricao: 'Vendas Diárias Camerino', categoria: 'Vendas', valor: 18_540, status: 'Recebida' },
    { empresaId: johnny.id, data: diasAtras(0), descricao: 'Vendas Diárias Johnny', categoria: 'Vendas', valor: 9_182, status: 'Recebida' },
  ];
  for (const r of receitasData) {
    await prisma.receita.create({ data: { ...r, createdById: lucas.id } });
  }

  console.log('💸 Despesas (algumas atrasadas geram banner + alertas)...');
  const despesasData = [
    // Atrasadas — gerarão banner §4.2 e alertas críticos §14
    { empresaId: cia.id, dataVencimento: new Date('2026-02-01'), descricao: 'LE CREUSET', categoria: 'Variáveis', valor: 4_951.17, status: 'Atrasado', numeronf: '61976928', fornecedorId: leCreuset!.id },
    { empresaId: camerino.id, dataVencimento: new Date('2026-02-20'), descricao: 'BRISA', categoria: 'Fixas', valor: 102.03, status: 'Atrasado', fornecedorId: brisa!.id },
    { empresaId: camerino.id, dataVencimento: new Date('2026-02-25'), descricao: 'UNIMED', categoria: 'Fixas', valor: 2_314.51, status: 'Atrasado', fornecedorId: unimed!.id },
    { empresaId: johnny.id, dataVencimento: new Date('2026-04-13'), descricao: 'IMPOSTO FISCAL COMFRIO', categoria: 'Variáveis', valor: 2_926.44, status: 'Atrasado', numeronf: '88241' },
    // Pagas
    { empresaId: cia.id, dataVencimento: new Date('2026-05-01'), descricao: 'ENERGIA ENEL', categoria: 'Fixas', valor: 18_420.30, status: 'Pago' },
    { empresaId: cia.id, dataVencimento: new Date('2026-05-10'), descricao: 'AÇOUGUE FRIGORÍFICO', categoria: 'Insumos', valor: 12_480, status: 'Pago', numeronf: '88241', fornecedorId: bomBoi!.id },
    { empresaId: cia.id, dataVencimento: new Date('2026-05-15'), descricao: 'GÁS LIQUIGÁS', categoria: 'Variáveis', valor: 2_150, status: 'Pago' },
    { empresaId: camerino.id, dataVencimento: new Date('2026-05-08'), descricao: 'EMBALAGENS NORTE', categoria: 'Insumos', valor: 1_830.20, status: 'Pago', numeronf: '7720', fornecedorId: embalagensNorte!.id },
    // Pendentes
    { empresaId: camerino.id, dataVencimento: daysFromNow(3), descricao: 'INTERNET VIVO', categoria: 'Fixas', valor: 489.90, status: 'Pendente' },
    { empresaId: johnny.id, dataVencimento: daysFromNow(7), descricao: 'RETIRADA SÓCIOS', categoria: 'Retiradas', valor: 8_000, status: 'Pendente' },
  ];
  for (const d of despesasData) {
    await prisma.despesa.create({ data: { ...d, createdById: lucas.id } });
  }

  console.log('🧊 Movimentações de saída (alimentam "itens mais movimentados" §3.3)...');
  // Saídas dos últimos 7 dias para gerar o ranking — usadas pelo Dashboard
  const setemDiasAtras = diasAtras(7);
  for (let d = 0; d < 7; d++) {
    const data = diasAtras(7 - d);
    await prisma.movimentacaoEstoque.create({
      data: {
        itemId: itemPicanha.id,
        tipo: 'saida',
        quantidade: 17 + d * 2,
        data,
        responsavel: 'Caixa',
        createdById: lucas.id,
      },
    });
    await prisma.movimentacaoEstoque.create({
      data: {
        itemId: itensCriados.find((i) => i.nome === 'CAPA DE FILÉ')!.id,
        tipo: 'saida',
        quantidade: 55 + d * 4,
        data,
        responsavel: 'Caixa',
        createdById: lucas.id,
      },
    });
  }
  void setemDiasAtras;

  console.log('👷 Funcionários...');
  const equipe = [
    { nome: 'Felipe Alves', cargo: 'Gerente Geral', unidadeId: ciaFor.id, empresaId: cia.id, salario: 8_500, status: 'Ativo', dataAdmissao: new Date('2022-03-15') },
    { nome: 'Raphael Sarmento', cargo: 'Chef de Cozinha', unidadeId: ciaFor.id, empresaId: cia.id, salario: 6_200, status: 'Ativo', dataAdmissao: new Date('2023-07-10') },
    { nome: 'Yarla Souza', cargo: 'Atendente', unidadeId: camerinoJn.id, empresaId: camerino.id, salario: 2_400, status: 'Ativo', dataAdmissao: new Date('2024-01-05') },
    { nome: 'Thainá Correia', cargo: 'Caixa', unidadeId: johnnyJn.id, empresaId: johnny.id, salario: 2_200, status: 'Ativo', dataAdmissao: new Date('2024-09-02') },
    { nome: 'Silvanira Jovita', cargo: 'Auxiliar de RH', unidadeId: ciaFor.id, empresaId: cia.id, salario: 3_100, status: 'Ativo', dataAdmissao: new Date('2021-11-22') },
    { nome: 'Ribamar Pinheiro', cargo: 'Auxiliar de Cozinha', unidadeId: ciaFor.id, empresaId: cia.id, salario: 2_000, status: 'Em férias', dataAdmissao: new Date('2025-02-18') },
  ];
  for (const f of equipe) {
    await prisma.funcionario.create({ data: { ...f, createdById: lucas.id } });
  }

  console.log('✅ Seed concluído. Login dev: lucas@grupocamerino.com.br / Churrasco@2026');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
