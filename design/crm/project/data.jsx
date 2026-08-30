/* Mock data for the CRM */

const DATA = {
  brand: {
    name: 'CRM Companhia',
    subtitle: 'Grupo Aurora',
  },
  user: {
    name: 'Marina Alves',
    email: 'master@grupoaurora.test',
    role: 'master',
  },
  empresas: ['Aurora Norte', 'Johnny Rockets', 'Companhia do Churrasco', 'Implementação'],
  unidades: ['Juazeiro do Norte', 'Fortaleza'],
  modulos: ['Financeiro', 'Estoque', 'Clientes', 'Fornecedores', 'RH'],

  users: [
    { name: 'Silvanira de Sousa Jovita', email: 'silvia.dptopessoal@gmail.com', empresas: 'Todos', unidades: 'Todos', modulos: 'Todos', role: 'admin', active: true },
    { name: 'Felipe Alves', email: 'ciadochurrasco.contato@gmail.com', empresas: 'Todos', unidades: 'Todos', modulos: 'Todos', role: 'manager', active: true },
    { name: 'Raphael Sarmento', email: 'raphaelasarmento@gmail.com', empresas: 'Cia. Churrasco', unidades: 'Fortaleza', modulos: '4 mods', role: 'manager', active: true },
    { name: 'Yarla Souza', email: 'yarla98@icloud.com', empresas: 'Aurora Norte', unidades: 'Juazeiro', modulos: '3 mods', role: 'staff', active: true },
    { name: 'Thainá Correia Prado', email: 'thainacorreiaa@gmail.com', empresas: 'Johnny Rockets', unidades: 'Juazeiro', modulos: '2 mods', role: 'staff', active: true },
    { name: 'Marina Alves', email: 'oyh013@gmail.com', empresas: 'Todos', unidades: 'Todos', modulos: 'Todos', role: 'master', active: true },
    { name: 'Ana Ribeiro', email: 'anaaurora-norte@hotmail.com', empresas: 'Todos', unidades: 'Todos', modulos: 'Todos', role: 'admin', active: true },
    { name: 'Ribamar Pinheiro', email: 'ribapis830@endelite.com', empresas: 'Implementação', unidades: 'Todos', modulos: '5 mods', role: 'staff', active: false },
  ],

  camaraFria: [
    { name: 'BACALHAU', cat: 'Embutidos', loc: 'FOR', qty: 0, min: 2, status: 'baixo', actions: ['edit', 'del'] },
    { name: 'CAMARÃO GG', cat: 'Embutidos', loc: 'FOR', qty: 2, min: 5, status: 'baixo', actions: ['edit', 'descongelar', 'del'] },
    { name: 'CAMARÃO MÉDIO', cat: 'Embutidos', loc: 'FOR', qty: 2, min: 5, status: 'baixo', actions: ['edit', 'descongelar', 'del'] },
    { name: 'Capa de filé', cat: 'Bovina', loc: 'JN', qty: 0, min: 5, status: 'baixo', actions: ['edit', 'del'] },
    { name: 'CAPA DE FILÉ', cat: 'Bovina', loc: 'FOR', qty: 2, min: 10, status: 'baixo', actions: ['edit', 'descongelar', 'del'] },
    { name: 'CAPA DO CHEFE', cat: 'Bovina', loc: 'FOR', qty: 0, min: 5, status: 'baixo', actions: ['edit', 'del'] },
    { name: 'CONTRA FILÉ', cat: 'Bovina', loc: 'FOR', qty: 14, min: 1, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'CORAÇÃO', cat: 'Aves', loc: 'FOR', qty: 11, min: 5, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'Coração de Frango', cat: 'Aves', loc: 'JN', qty: 10, min: 5, status: 'baixo', actions: ['edit', 'del'] },
    { name: 'COSTELA BOVINA', cat: 'Bovina', loc: 'FOR', qty: 28, min: 10, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'COXA E SOBRECOXA', cat: 'Aves', loc: 'FOR', qty: 42, min: 15, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'FILÉ MIGNON', cat: 'Bovina', loc: 'FOR', qty: 6, min: 8, status: 'baixo', actions: ['edit', 'descongelar', 'del'] },
    { name: 'FRALDINHA', cat: 'Bovina', loc: 'FOR', qty: 18, min: 10, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'LINGUIÇA TOSCANA', cat: 'Embutidos', loc: 'FOR', qty: 24, min: 12, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
    { name: 'PICANHA', cat: 'Bovina', loc: 'FOR', qty: 12, min: 8, status: 'ok', actions: ['edit', 'descongelar', 'del'] },
  ],

  refrigerada: [
    { name: 'BACALHAU', loc: 'FOR', qty: 2, status: 'descongelando', startedAt: '14/05 08:32' },
    { name: 'BACALHAU', loc: 'FOR', qty: 1, status: 'descongelando', startedAt: '14/05 07:10' },
    { name: 'CAPA DE FILÉ', loc: 'FOR', qty: 5, status: 'descongelando', startedAt: '13/05 22:14' },
    { name: 'CAMARÃO GG', loc: 'FOR', qty: 8, status: 'descongelando', startedAt: '14/05 06:40' },
    { name: 'CONTRA FILÉ', loc: 'FOR', qty: 12, status: 'descongelando', startedAt: '14/05 05:20' },
    { name: 'FILÉ MIGNON', loc: 'FOR', qty: 4, status: 'pronto', startedAt: '13/05 18:00' },
  ],

  carnesUsadas: [
    { name: 'Capa de Filé', pct: 29, color: 'var(--accent)' },
    { name: 'Picanha', pct: 18, color: 'var(--violet)' },
    { name: 'Costela', pct: 15, color: 'var(--info)' },
    { name: 'Coxa e Sobrecoxa', pct: 14, color: 'var(--success)' },
    { name: 'Contra Filé', pct: 13, color: 'var(--warning)' },
    { name: 'Outros', pct: 11, color: 'var(--fg-3)' },
  ],

  movimentacoes: [32, 14, 0, 16, 8, 22, 6],
  movimentacoesDias: ['qui', 'sex', 'sáb', 'dom', 'seg', 'ter', 'qua'],

  itensMov: [
    { rank: 1, name: 'CAPA DE FILÉ', in: 373, out: 395, total: 768 },
    { rank: 2, name: 'Coxa e Sobrecoxa', in: 248, out: 242, total: 490 },
    { rank: 3, name: 'Capa de filé (JN)', in: 200, out: 198, total: 398 },
    { rank: 4, name: 'COSTELA BOVINA', in: 165, out: 158, total: 323 },
    { rank: 5, name: 'PICANHA', in: 120, out: 142, total: 262 },
  ],

  pedidos: [
    { num: 'ORD-202510-00001', tipo: 'Compra', parte: 'DSA - Distribuidora', data: '05/10/2025', status: 'cancelado', pag: 'naopago', total: 1499.7 },
    { num: 'ORD-202510-00002', tipo: 'Compra', parte: 'Frigorífico Bom Boi', data: '06/10/2025', status: 'aprovado', pag: 'pago', total: 8240.0 },
    { num: 'ORD-202510-00003', tipo: 'Venda', parte: 'Aurora Norte - Juazeiro', data: '07/10/2025', status: 'entregue', pag: 'pago', total: 3120.5 },
    { num: 'ORD-202510-00004', tipo: 'Compra', parte: 'Eco Bebidas Ltda', data: '08/10/2025', status: 'processando', pag: 'pago', total: 2150.0 },
    { num: 'ORD-202510-00005', tipo: 'Transferência', parte: 'Cia. Churrasco - Fortaleza', data: '09/10/2025', status: 'enviado', pag: 'naoaplica', total: 0 },
    { num: 'ORD-202510-00006', tipo: 'Compra', parte: 'Le Creuset', data: '02/02/2026', status: 'pendente', pag: 'naopago', total: 4951.17 },
  ],

  receitas: [
    { date: '11/05/2026', empresa: 'Cia. Churrasco Cariri', cat: 'Vendas Diárias', valor: 6002.19 },
    { date: '10/05/2026', empresa: 'Cia. Churrasco Fortaleza', cat: 'Vendas Diárias', valor: 16624.69 },
    { date: '10/05/2026', empresa: 'Cia. Churrasco Cariri', cat: 'Vendas Diárias', valor: 17053.45 },
    { date: '09/05/2026', empresa: 'Johnny Rockets', cat: 'Vendas Diárias', valor: 9182.10 },
    { date: '09/05/2026', empresa: 'Cia. Churrasco Fortaleza', cat: 'Vendas Diárias', valor: 14821.55 },
    { date: '08/05/2026', empresa: 'Aurora Norte', cat: 'Vendas Diárias', valor: 5402.00 },
    { date: '08/05/2026', empresa: 'Cia. Churrasco Cariri', cat: 'Vendas Diárias', valor: 8932.45 },
    { date: '07/05/2026', empresa: 'Cia. Churrasco Fortaleza', cat: 'Vendas Diárias', valor: 12108.20 },
  ],

  despesas: [
    { date: '01/02/2026', desc: 'LE CREUSET', empresa: 'Cia. Churrasco Fortaleza', cat: 'Variáveis', valor: 4951.17, status: 'atrasado', nf: '61976928' },
    { date: '20/02/2026', desc: 'BRISA', empresa: 'Aurora Norte', cat: 'Fixas', valor: 102.03, status: 'atrasado' },
    { date: '25/02/2026', desc: 'UNIMED', empresa: 'Aurora Norte', cat: 'Fixas', valor: 2314.51, status: 'atrasado' },
    { date: '13/04/2026', desc: 'IMPOSTO FISCAL COMFRIO', empresa: 'Johnny', cat: 'Variáveis', valor: 2926.44, status: 'atrasado', nf: '61976928' },
    { date: '01/05/2026', desc: 'ENERGIA ENEL', empresa: 'Cia. Churrasco Fortaleza', cat: 'Fixas', valor: 18420.30, status: 'pago' },
    { date: '03/05/2026', desc: 'ÁGUA CAGECE', empresa: 'Cia. Churrasco Cariri', cat: 'Fixas', valor: 2104.55, status: 'pago' },
    { date: '05/05/2026', desc: 'FOLHA DE PAGAMENTO', empresa: 'Aurora Norte', cat: 'Fixas', valor: 84210.00, status: 'pago' },
    { date: '07/05/2026', desc: 'INSUMOS - CARNES', empresa: 'Cia. Churrasco Fortaleza', cat: 'Insumos', valor: 42105.80, status: 'pago' },
    { date: '10/05/2026', desc: 'TELEFONIA VIVO', empresa: 'Aurora Norte', cat: 'Fixas', valor: 845.20, status: 'pendente' },
    { date: '12/05/2026', desc: 'COMBUSTÍVEL', empresa: 'Johnny', cat: 'Variáveis', valor: 1240.00, status: 'pendente' },
  ],

  abcRecs: [
    { tier: 'A', tone: 'danger', title: 'Alto Valor', desc: 'Controle rigoroso e monitoramento constante',
      freq: 'Semanal', safety: '25% do consumo', priority: 'Alta',
      actions: ['Revisar estoque semanalmente', 'Negociar melhores preços com fornecedores principais', 'Implementar controle rigoroso de inventário', 'Monitorar ruptura de estoque com alertas críticos']},
    { tier: 'B', tone: 'warning', title: 'Valor Médio', desc: 'Controle moderado com revisões regulares',
      freq: 'Mensal', safety: '15% do consumo', priority: 'Média',
      actions: ['Revisar estoque mensalmente', 'Considerar consolidação de fornecedores', 'Implementar controle moderado de inventário', 'Usar sistema de reordenamento automático']},
    { tier: 'C', tone: 'success', title: 'Baixo Valor', desc: 'Controle simples e eficiente',
      freq: 'Trimestral', safety: '5% do consumo', priority: 'Baixa',
      actions: ['Revisar estoque trimestralmente', 'Minimizar estoque de segurança (5-10%)', 'Agrupar pedidos para reduzir custos de transação', 'Considerar dropshipping para itens de baixíssimo giro']},
  ],

  abcProducts: [
    { name: 'PICANHA', tier: 'A', cost: 89.90, demand: 4800, value: 431520 },
    { name: 'CAPA DE FILÉ', tier: 'A', cost: 54.20, demand: 6200, value: 336040 },
    { name: 'FRALDINHA', tier: 'A', cost: 62.50, demand: 3400, value: 212500 },
    { name: 'COSTELA BOVINA', tier: 'B', cost: 38.00, demand: 2800, value: 106400 },
    { name: 'CONTRA FILÉ', tier: 'B', cost: 48.00, demand: 1900, value: 91200 },
    { name: 'COXA E SOBRECOXA', tier: 'B', cost: 18.50, demand: 4200, value: 77700 },
    { name: 'LINGUIÇA TOSCANA', tier: 'C', cost: 24.00, demand: 1100, value: 26400 },
    { name: 'CORAÇÃO DE FRANGO', tier: 'C', cost: 16.00, demand: 800, value: 12800 },
    { name: 'CAMARÃO GG', tier: 'C', cost: 95.00, demand: 120, value: 11400 },
  ],

  empresasFin: {
    'Aurora Norte': { receita: 542890, despesa: 412300, lucro: 130590, margem: 24.1, cor: 'var(--info)' },
    'Johnny': { receita: 0, despesa: 16894.32, lucro: -16894.32, margem: 0, cor: 'var(--violet)' },
    'CiaChurrasco': { receita: 240777.72, despesa: 115248.99, lucro: 125528.73, margem: 52.1, cor: 'var(--accent)' },
  },

  evolucaoMensal: [
    { m: 'Jan', rec: 612000, desp: 580000 }, { m: 'Fev', rec: 595000, desp: 540000 },
    { m: 'Mar', rec: 730000, desp: 510000 }, { m: 'Abr', rec: 540000, desp: 480000 },
    { m: 'Mai', rec: 240000, desp: 220000 }, { m: 'Jun', rec: 0, desp: 12000 },
    { m: 'Jul', rec: 0, desp: 8000 }, { m: 'Ago', rec: 0, desp: 6000 },
    { m: 'Set', rec: 0, desp: 5000 }, { m: 'Out', rec: 0, desp: 4000 },
    { m: 'Nov', rec: 0, desp: 3000 }, { m: 'Dez', rec: 0, desp: 2000 },
  ],

  alertas: [
    { tipo: 'estoque', sev: 'danger', title: 'BACALHAU em ruptura', desc: 'Câmara Fria — Fortaleza', when: 'agora' },
    { tipo: 'vencimento', sev: 'warning', title: 'BRISA — fatura vencida', desc: 'R$ 102,03 — venceu há 24 dias', when: '2h' },
    { tipo: 'estoque', sev: 'warning', title: 'CAPA DO CHEFE em baixo estoque', desc: 'Câmara Fria — Fortaleza', when: '4h' },
    { tipo: 'pedido', sev: 'info', title: 'Pedido ORD-00001 cancelado', desc: 'DSA - Distribuidora', when: '1d' },
    { tipo: 'vencimento', sev: 'warning', title: 'UNIMED — fatura vencida', desc: 'R$ 2.314,51 — venceu há 78 dias', when: '1d' },
  ],

  bebidas: [
    { name: 'Coca-Cola 600ml', cat: 'Refrigerante', loc: 'FOR', qty: 240, min: 100, status: 'ok' },
    { name: 'Coca-Cola Zero 600ml', cat: 'Refrigerante', loc: 'FOR', qty: 180, min: 80, status: 'ok' },
    { name: 'Guaraná Antarctica 600ml', cat: 'Refrigerante', loc: 'FOR', qty: 145, min: 80, status: 'ok' },
    { name: 'Suco Maguary Uva', cat: 'Suco', loc: 'JN', qty: 38, min: 40, status: 'baixo' },
    { name: 'Heineken Long Neck', cat: 'Cerveja', loc: 'FOR', qty: 280, min: 120, status: 'ok' },
    { name: 'Brahma Pilsen', cat: 'Cerveja', loc: 'FOR', qty: 0, min: 100, status: 'baixo' },
    { name: 'Água Mineral 500ml', cat: 'Água', loc: 'FOR', qty: 420, min: 200, status: 'ok' },
    { name: 'Vinho Tinto Reserva', cat: 'Vinho', loc: 'FOR', qty: 18, min: 24, status: 'baixo' },
  ],

  estoqueSeco: [
    { name: 'Sal Grosso 1kg', cat: 'Tempero', qty: 84, min: 30, status: 'ok' },
    { name: 'Carvão Vegetal 5kg', cat: 'Combustível', qty: 142, min: 80, status: 'ok' },
    { name: 'Pão de Alho', cat: 'Padaria', qty: 220, min: 150, status: 'ok' },
    { name: 'Farofa Pronta 500g', cat: 'Acompanhamento', qty: 28, min: 40, status: 'baixo' },
    { name: 'Arroz 5kg', cat: 'Grão', qty: 68, min: 30, status: 'ok' },
    { name: 'Feijão Carioca 1kg', cat: 'Grão', qty: 92, min: 40, status: 'ok' },
    { name: 'Azeite Extra Virgem 500ml', cat: 'Óleo', qty: 14, min: 20, status: 'baixo' },
    { name: 'Papel Toalha Industrial', cat: 'Limpeza', qty: 56, min: 30, status: 'ok' },
  ],

  fornecedores: [
    { name: 'Frigorífico Bom Boi', cat: 'Carnes', cidade: 'Fortaleza', credit: 'A', last: '05/05/2026', volume: 142800 },
    { name: 'DSA Distribuidora', cat: 'Embutidos', cidade: 'Juazeiro', credit: 'B', last: '12/04/2026', volume: 38420 },
    { name: 'Eco Bebidas Ltda', cat: 'Bebidas', cidade: 'Fortaleza', credit: 'A', last: '08/05/2026', volume: 64210 },
    { name: 'Padaria Real', cat: 'Padaria', cidade: 'Fortaleza', credit: 'B', last: '11/05/2026', volume: 12840 },
    { name: 'Le Creuset', cat: 'Utensílios', cidade: 'SP', credit: 'A', last: '01/02/2026', volume: 24500 },
  ],

  clientes: [
    { name: 'João da Silva', email: 'joao@email.com', tel: '(85) 99887-4520', segmento: 'PF', ticket: 248, ultima: '13/05/2026' },
    { name: 'Restaurante Sabor & Cia', email: 'compras@sabor.com', tel: '(85) 3214-8866', segmento: 'PJ', ticket: 4280, ultima: '12/05/2026' },
    { name: 'Hotel Costa Atlântica', email: 'cozinha@costa.com', tel: '(85) 3232-1100', segmento: 'PJ', ticket: 8420, ultima: '10/05/2026' },
    { name: 'Maria Andrade', email: 'maria@email.com', tel: '(88) 99454-1209', segmento: 'PF', ticket: 142, ultima: '14/05/2026' },
    { name: 'Eventos Premium', email: 'pedido@premium.com', tel: '(85) 99700-1212', segmento: 'PJ', ticket: 12400, ultima: '08/05/2026' },
  ],
};

window.DATA = DATA;
