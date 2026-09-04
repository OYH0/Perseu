import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * E2E da cascata Compras → Estoque → Financeiro (ADR-016). Os outros testes provam
 * cada elo isolado; ESTE percorre a cadeia inteira numa única sequência, que é onde
 * refactors costumam quebrar a integração sem nenhum teste unitário acusar:
 *
 *   XML → Preview → Confirmar → (conferência, SEM cascata) → Aprovar →
 *   Pedido → Estoque → Custo Médio → Contas a Pagar → Rastreabilidade
 *
 * Cobre: happy path (12 passos), idempotência (reaprovar falha sem duplicar) e
 * rastreabilidade (DocumentoCompra → PedidoCompra → MovimentacaoEstoque → ContaPagar).
 */
describe('Compras — E2E da cascata (ponta a ponta)', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const H = (tk: string) => ({ authorization: `Bearer ${tk}` });

  // NF parcelada 2x: 2 itens (Picanha 25kg@48,90=1222,50 + Fraldinha 20kg@31,50=630,00);
  // vNF 1852,50 = 2 duplicatas de 926,25 (Σdup == vNF → conferirParcelas ok).
  const XML = `<?xml version="1.0"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
 <NFe><infNFe Id="NFe${'5'.repeat(44)}">
  <ide><nNF>90001</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
  <emit><CNPJ>12345678000190</CNPJ><xNome>Frigorifico Boi Bravo Ltda</xNome></emit>
  <det nItem="1"><prod><cProd>PIC</cProd><xProd>PICANHA BOV RESF</xProd><uCom>KG</uCom><qCom>25.0000</qCom><vUnCom>48.9000</vUnCom><vProd>1222.50</vProd></prod></det>
  <det nItem="2"><prod><cProd>FRA</cProd><xProd>FRALDINHA BOV RESF</xProd><uCom>KG</uCom><qCom>20.0000</qCom><vUnCom>31.5000</vUnCom><vProd>630.00</vProd></prod></det>
  <total><ICMSTot><vNF>1852.50</vNF></ICMSTot></total>
  <cobr>
   <dup><nDup>001</nDup><dVenc>2026-07-13</dVenc><vDup>926.25</vDup></dup>
   <dup><nDup>002</nDup><dVenc>2026-08-12</dVenc><vDup>926.25</vDup></dup>
  </cobr>
 </infNFe></NFe></nfeProc>`;

  /** Empresa ativa resolvida pelo backend para o token (probe via doc manual). */
  async function empresaAtiva(token: string): Promise<string> {
    const app = await getApp();
    const r = await app.inject({ method: 'POST', url: '/compras/documentos/manual', headers: H(token),
      payload: { fornecedorNome: 'Probe', itens: [{ descricaoNota: 'x', quantidade: 1, valorUnitario: 1 }] } });
    const empresaId = r.json().empresaId as string;
    await getPrisma().documentoCompra.delete({ where: { id: r.json().id } });
    return empresaId;
  }

  async function seedProdutos(empresaId: string) {
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'carnes', nome: 'Picanha', categoria: 'Bovinos', unidadeMedida: 'KG', quantidadeAtual: 120, quantidadeMinima: 20, custoUnitario: 45.0 } });
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'carnes', nome: 'Fraldinha', categoria: 'Bovinos', unidadeMedida: 'KG', quantidadeAtual: 50, quantidadeMinima: 10, custoUnitario: 30.0 } });
  }

  async function setup() {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    return { token, empresaId, app: await getApp() };
  }

  it('HAPPY PATH: XML → preview → confirmar (sem cascata) → aprovar (cascata completa)', async () => {
    const { token, empresaId, app } = await setup();
    const p = getPrisma();

    // 1+2) PREVIEW retorna dados corretos e NÃO grava nada
    const prev = (await app.inject({ method: 'POST', url: '/compras/documentos/xml-preview', headers: H(token), payload: { empresaId, xml: XML } })).json();
    expect(prev.financeiro.valorLiquido).toBe(1852.5);
    expect(prev.itens).toHaveLength(2);
    expect(prev.itens.every((i: { statusVinculo: string }) => i.statusVinculo === 'vinculado')).toBe(true); // casam sozinhos
    expect(prev.pagamento.parcelas).toHaveLength(2);
    expect(prev.pagamento.conferem).toBe(true); // Σ 1852,50 == vNF
    expect(await p.documentoCompra.count({ where: { empresaId } })).toBe(0); // preview não grava

    // 3+4) CONFIRMAR grava o documento em 'conferencia'
    const criado = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H(token), payload: { xml: XML } });
    expect(criado.statusCode).toBe(201);
    const docId = criado.json().id as string;
    expect(criado.json().status).toBe('conferencia');

    // 5+6) NENHUMA cascata ainda: estoque/custo/movimentação/despesa/pedido intactos
    expect(await p.movimentacaoEstoque.count()).toBe(0);
    expect(await p.despesa.count({ where: { empresaId } })).toBe(0);
    expect(await p.pedido.count({ where: { empresaId, tipo: 'Compra' } })).toBe(0);
    const picanhaAntes = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Picanha' } });
    expect(Number(picanhaAntes!.quantidadeAtual)).toBe(120);
    expect(Number(picanhaAntes!.custoUnitario)).toBe(45);

    // 7) APROVAR dispara a cascata
    const aprov = await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) });
    expect(aprov.statusCode).toBe(200);
    const doc = aprov.json();

    // 8) Pedido criado (Entregue) · 12) documento 'lancado'
    expect(doc.status).toBe('lancado');
    expect(doc.pedido.status).toBe('Entregue');

    // 9+10) Estoque aumenta e custo médio recalcula (ponderado pela quantidade)
    const picanha = doc.itens.find((i: { descricaoNota: string }) => i.descricaoNota === 'PICANHA BOV RESF');
    expect(Number(picanha.produto.quantidadeAtual)).toBe(145);   // 120 + 25
    expect(Number(picanha.produto.custoUnitario)).toBe(45.67);   // (120*45 + 25*48,9)/145
    const fraldinha = doc.itens.find((i: { descricaoNota: string }) => i.descricaoNota === 'FRALDINHA BOV RESF');
    expect(Number(fraldinha.produto.quantidadeAtual)).toBe(70);  // 50 + 20
    expect(Number(fraldinha.produto.custoUnitario)).toBe(30.43); // (50*30 + 20*31,5)/70

    // 11) Conta(s) a pagar criada(s) — uma por duplicata
    expect(doc.despesas).toHaveLength(2);
    expect(doc.despesas.every((d: { status: string }) => d.status === 'Pendente')).toBe(true);
    expect(Number(doc.despesas[0].valor) + Number(doc.despesas[1].valor)).toBe(1852.5);

    // movimentações de estoque com motivo entrada_nf
    expect(await p.movimentacaoEstoque.count({ where: { motivo: 'entrada_nf' } })).toBe(2);
  });

  it('IDEMPOTÊNCIA: reaprovar falha (ja_lancado) e não duplica estoque/contas/pedido', async () => {
    const { token, empresaId, app } = await setup();
    const p = getPrisma();
    const docId = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H(token), payload: { xml: XML } })).json().id;

    const primeira = await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) });
    expect(primeira.statusCode).toBe(200);

    // segunda aprovação → erro, sem efeito colateral
    const segunda = await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) });
    expect(segunda.statusCode).toBe(400);
    expect(segunda.json().code).toBe('ja_lancado');

    // estoque, contas e pedido permanecem ÚNICOS
    const picanha = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Picanha' } });
    expect(Number(picanha!.quantidadeAtual)).toBe(145); // não virou 170
    expect(await p.despesa.count({ where: { empresaId } })).toBe(2); // continua 2, não 4
    expect(await p.pedido.count({ where: { empresaId, tipo: 'Compra' } })).toBe(1); // continua 1
    expect(await p.movimentacaoEstoque.count({ where: { motivo: 'entrada_nf' } })).toBe(2); // continua 2
  });

  it('RASTREABILIDADE: DocumentoCompra → PedidoCompra → MovimentacaoEstoque → ContaPagar', async () => {
    const { token, app } = await setup();
    const docId = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H(token), payload: { xml: XML } })).json().id;
    await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) });

    const r = await app.inject({ method: 'GET', url: `/compras/documentos/${docId}/rastreabilidade`, headers: H(token) });
    expect(r.statusCode).toBe(200);
    const t = r.json();

    // origem é o documento, já lançado
    expect(t.origem.tipo).toBe('DocumentoCompra');
    expect(t.origem.id).toBe(docId);
    expect(t.origem.lancado).toBe(true);

    // cada elo da cadeia está ligado ao documento de origem
    const etapa = (nome: string) => t.etapas.find((e: { etapa: string }) => e.etapa === nome);
    expect(etapa('Documento').ok).toBe(true);
    expect(etapa('Compra').ok).toBe(true);    // → PedidoCompra
    expect(etapa('Estoque').ok).toBe(true);   // → MovimentacaoEstoque
    expect(etapa('Financeiro').ok).toBe(true); // → ContaPagar

    expect(t.pedido?.id).toBeTruthy();
    expect(t.pedido.status).toBe('Entregue');
    expect(t.movimentacoes).toHaveLength(2);
    expect(t.despesas).toHaveLength(2);
    expect(t.totais).toMatchObject({ movimentacoes: 2 });
    expect(t.totais.contasAPagar).toBe(1852.5);
  });

  /**
   * Achado da auditoria de 2026-09-03. O teste de IDEMPOTÊNCIA acima é SEQUENCIAL e
   * passava mesmo com o defeito: o guard de `ja_lancado` rodava fora da transação e o
   * status só virava `lancado` no fim dela, então duas aprovações simultâneas passavam
   * as duas pelo guard. Verificado explorando: a corrida morria lá na frente, no unique
   * de `Pedido.numero`, devolvendo **500 com stack do Prisma** no corpo da resposta.
   */
  it('CONCORRÊNCIA: duas aprovações simultâneas → um 200 e um 400, nunca 500', async () => {
    const { token, empresaId, app } = await setup();
    const p = getPrisma();
    const docId = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H(token), payload: { xml: XML } })).json().id;

    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) }),
      app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: H(token) }),
    ]);

    const codigos = [a.statusCode, b.statusCode].sort();
    expect(codigos).toEqual([200, 400]);
    const recusada = a.statusCode === 400 ? a : b;
    expect(recusada.json().code).toBe('ja_lancado');

    // e a cascata rodou UMA vez só
    const picanha = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Picanha' } });
    expect(Number(picanha!.quantidadeAtual)).toBe(145);
    expect(await p.pedido.count({ where: { empresaId, tipo: 'Compra' } })).toBe(1);
    const despesas = await p.despesa.aggregate({ where: { empresaId }, _sum: { valor: true }, _count: true });
    expect(despesas._count).toBe(2);
    expect(Number(despesas._sum.valor ?? 0)).toBe(1852.5);
  });
});
