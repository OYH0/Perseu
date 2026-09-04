import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';
import { custoMedioPonderado } from '../src/modules/compras/custo.service.js';

const XML = (numero: string) => `<?xml version="1.0"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
 <NFe><infNFe Id="NFe3526061234567800019055001000${numero.padStart(9, '0')}1234567">
  <ide><nNF>${numero}</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
  <emit><CNPJ>12345678000190</CNPJ><xNome>Frigorifico XYZ Ltda</xNome></emit>
  <det nItem="1"><prod><cProd>PIC</cProd><xProd>PICANHA BOV RESF</xProd><uCom>KG</uCom><qCom>25.0000</qCom><vUnCom>48.9000</vUnCom><vProd>1222.50</vProd></prod></det>
  <det nItem="2"><prod><cProd>FRA</cProd><xProd>FRALDINHA BOV RESF</xProd><uCom>KG</uCom><qCom>20.0000</qCom><vUnCom>31.5000</vUnCom><vProd>630.00</vProd></prod></det>
  <total><ICMSTot><vNF>1852.50</vNF></ICMSTot></total>
  <cobr>
   <dup><nDup>001</nDup><dVenc>2026-07-13</dVenc><vDup>926.25</vDup></dup>
   <dup><nDup>002</nDup><dVenc>2026-08-12</dVenc><vDup>926.25</vDup></dup>
  </cobr>
 </infNFe></NFe></nfeProc>`;

/**
 * XML com chave de acesso de DV VÁLIDO — a do `XML()` acima foi escrita à mão e não
 * fecha o dígito verificador. O parser de XML não valida DV (extrai o que está lá),
 * mas a entrada por chave valida de propósito: é ela que pega digitação errada.
 */
const CHAVE_VALIDA = '35260612345678000190550010000000000011234560';
const XML_CHAVE_VALIDA = `<?xml version="1.0"?>
<nfeProc xmlns="http://www.portalfiscal.inf.br/nfe">
 <NFe><infNFe Id="NFe${CHAVE_VALIDA}">
  <ide><nNF>1</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
  <emit><CNPJ>12345678000190</CNPJ><xNome>Frigorifico XYZ Ltda</xNome></emit>
  <det nItem="1"><prod><cProd>PIC</cProd><xProd>PICANHA BOV RESF</xProd><uCom>KG</uCom><qCom>25.0000</qCom><vUnCom>48.9000</vUnCom><vProd>1222.50</vProd></prod></det>
  <total><ICMSTot><vNF>1222.50</vNF></ICMSTot></total>
 </infNFe></NFe></nfeProc>`;

/** DANFE de mentira para exercitar a leitura da camada de texto (pdfkit já é dep). */
async function gerarDanfePdf(chave: string | null): Promise<Buffer> {
  const { default: PDFDocument } = await import('pdfkit');
  const doc = new PDFDocument({ size: 'A4', margin: 40 });
  const pedacos: Buffer[] = [];
  doc.on('data', (c: Buffer) => pedacos.push(c));
  const pronto = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(pedacos))));

  doc.fontSize(16).text('DANFE - Documento Auxiliar da NF-e', { align: 'center' });
  doc.moveDown().fontSize(9).text('EMITENTE: Frigorifico XYZ Ltda   CNPJ: 12.345.678/0001-90');
  if (chave) {
    doc.moveDown().text('CHAVE DE ACESSO');
    doc.fontSize(11).text(chave.replace(/(\d{4})/g, '$1 ').trim());
  } else {
    doc.moveDown().text('Documento sem chave legivel');
  }
  doc.end();
  return pronto;
}

async function seedProdutos(empresaId: string) {
  const p = getPrisma();
  await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'carnes', nome: 'Picanha', categoria: 'Bovinos', quantidadeAtual: 120, quantidadeMinima: 20, custoUnitario: 45.0 } });
  await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'carnes', nome: 'Fraldinha', categoria: 'Bovinos', quantidadeAtual: 50, quantidadeMinima: 10, custoUnitario: 30.0 } });
}

/** Empresa ativa do master = empresaIds[0] do token. */
async function empresaAtiva(token: string): Promise<string> {
  const app = await getApp();
  // cria um doc e le o empresaId que o backend resolveu
  const r = await app.inject({ method: 'POST', url: '/compras/documentos/manual', headers: { authorization: `Bearer ${token}` },
    payload: { fornecedorNome: 'Probe', itens: [{ descricaoNota: 'x', quantidade: 1, valorUnitario: 1 }] } });
  const empresaId = r.json().empresaId as string;
  await getPrisma().documentoCompra.delete({ where: { id: r.json().id } });
  return empresaId;
}

describe('#68 Compras como motor', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  it('custoMedioPonderado: media ponderada pela quantidade', () => {
    expect(custoMedioPonderado(120, 45, 25, 48.9)).toBe(45.67);
    expect(custoMedioPonderado(0, 0, 10, 20)).toBe(20);   // sem saldo -> custo da entrada
    expect(custoMedioPonderado(100, 10, 0, 99)).toBe(10); // entrada nula -> nao muda
  });

  it('XML e extraido e os itens casam automaticamente com os produtos', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);

    const app = await getApp();
    const r = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('12345') } });
    expect(r.statusCode).toBe(201);
    const doc = r.json();
    expect(doc.fornecedorNome).toBe('Frigorifico XYZ Ltda');
    expect(doc.status).toBe('conferencia');
    expect(doc.itens).toHaveLength(2);
    // ambos reconhecidos sozinhos (similaridade alta)
    expect(doc.itens.every((i: { statusVinculo: string }) => i.statusVinculo === 'vinculado')).toBe(true);
  });

  it('9.3A: IMPORTAR (confirmar) NÃO movimenta estoque nem cria conta a pagar', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    const app = await getApp();

    const r = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('12345') } });
    expect(r.json().status).toBe('conferencia'); // pendente de conferência

    const p = getPrisma();
    // NADA de cascata até o "Aprovar": estoque, custo, movimentação, despesa e pedido intactos.
    expect(await p.movimentacaoEstoque.count()).toBe(0);
    expect(await p.despesa.count({ where: { empresaId } })).toBe(0);
    expect(await p.pedido.count({ where: { empresaId, tipo: 'Compra' } })).toBe(0);
    const picanha = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Picanha' } });
    expect(Number(picanha!.quantidadeAtual)).toBe(120); // inalterado
    expect(Number(picanha!.custoUnitario)).toBe(45);    // inalterado
  });

  it('P0: NF-e duplicada → confirm bloqueia (409 NFE_DUPLICADA) com o id do existente', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    const app = await getApp();

    const first = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('12345') } });
    expect(first.statusCode).toBe(201);
    const docId = first.json().id;

    // re-importar a MESMA NF-e (mesma chave) → bloqueia
    const dup = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('12345') } });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().code).toBe('NFE_DUPLICADA');
    expect(dup.json().documentoId).toBe(docId); // o front abre o existente
    expect(await getPrisma().documentoCompra.count({ where: { empresaId } })).toBe(1); // não duplicou

    // o preview da mesma NF avisa e devolve o id existente
    const prev = await app.inject({ method: 'POST', url: '/compras/documentos/xml-preview', headers: { authorization: `Bearer ${token}` }, payload: { empresaId, xml: XML('12345') } });
    expect(prev.json().jaImportado).toBe(true);
    expect(prev.json().documentoExistenteId).toBe(docId);
  });

  it('aprovar dispara a cascata: estoque + custo medio + despesas + pedido + fornecedor', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    const app = await getApp();

    const criado = await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('12345') } });
    const docId = criado.json().id;

    const r = await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(200);
    const doc = r.json();
    expect(doc.status).toBe('lancado');
    expect(doc.pedido.status).toBe('Entregue');

    // estoque + custo medio ponderado
    const picanha = doc.itens.find((i: { descricaoNota: string }) => i.descricaoNota === 'PICANHA BOV RESF');
    expect(Number(picanha.produto.quantidadeAtual)).toBe(145);     // 120 + 25
    expect(Number(picanha.produto.custoUnitario)).toBe(45.67);     // (120*45 + 25*48,9)/145
    const fraldinha = doc.itens.find((i: { descricaoNota: string }) => i.descricaoNota === 'FRALDINHA BOV RESF');
    expect(Number(fraldinha.produto.quantidadeAtual)).toBe(70);    // 50 + 20
    expect(Number(fraldinha.produto.custoUnitario)).toBe(30.43);   // (50*30 + 20*31,5)/70

    // contas a pagar: uma por duplicata
    expect(doc.despesas).toHaveLength(2);
    expect(doc.despesas.every((d: { status: string }) => d.status === 'Pendente')).toBe(true);
    expect(Number(doc.despesas[0].valor)).toBe(926.25);

    // fornecedor nasceu da compra
    const forn = await getPrisma().fornecedor.findFirst({ where: { empresaId, cnpj: '12345678000190' } });
    expect(forn).not.toBeNull();

    // movimentacao de estoque registrada com motivo entrada_nf
    const movs = await getPrisma().movimentacaoEstoque.findMany({ where: { motivo: 'entrada_nf' } });
    expect(movs.length).toBe(2);
  });

  it('P1: aprovar usa o custo LÍQUIDO (com desconto) no custo médio', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'geral', nome: 'Produto Alfa', categoria: 'X', quantidadeAtual: 0, quantidadeMinima: 1, custoUnitario: 0 } });
    const app = await getApp();
    // 10 un, bruto 100, desconto 20 → líquido 80 → custo unit. = 8 (NÃO 10)
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'7'.repeat(44)}">
      <ide><nNF>5050</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>11222333000181</CNPJ><xNome>Fornecedor Alfa</xNome></emit>
      <det><prod><cProd>A</cProd><xProd>PRODUTO ALFA</xProd><uCom>UN</uCom><qCom>10</qCom><vUnCom>10.00</vUnCom><vProd>100.00</vProd><vDesc>20.00</vDesc></prod><imposto><ICMS><ICMSSN500><CSOSN>500</CSOSN><orig>0</orig></ICMSSN500></ICMS></imposto></det>
      <total><ICMSTot><vDesc>20.00</vDesc><vNF>80.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    expect(doc.itens[0].statusVinculo).toBe('vinculado');     // casa por nome igual
    expect(Number(doc.itens[0].valorLiquido)).toBe(80);       // persistido
    expect(Number(doc.itens[0].desconto)).toBe(20);

    const r = await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(200);
    const prod = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Produto Alfa' } });
    expect(Number(prod!.custoUnitario)).toBe(8);              // 80/10 (líquido), NÃO 10 (bruto)
    expect(Number(prod!.quantidadeAtual)).toBe(10);
    const mov = await p.movimentacaoEstoque.findFirst({ where: { motivo: 'entrada_nf' } });
    expect(Number(mov!.custoUnitario)).toBe(8);               // movimentação com custo líquido
  });

  it('P2: unidade incompatível bloqueia a aprovação (422) e o preview avisa', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'geral', nome: 'Carvao Premium', categoria: 'X', unidadeMedida: 'KG', quantidadeAtual: 0, quantidadeMinima: 1, custoUnitario: 0 } });
    const app = await getApp();
    // produto é KG; a nota traz CX → incompatível
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'8'.repeat(44)}">
      <ide><nNF>8001</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>11222333000181</CNPJ><xNome>Forn</xNome></emit>
      <det><prod><cProd>C</cProd><xProd>CARVAO PREMIUM</xProd><uCom>CX</uCom><qCom>5</qCom><vUnCom>20.00</vUnCom><vProd>100.00</vProd></prod><imposto><ICMS><ICMSSN500><CSOSN>500</CSOSN><orig>0</orig></ICMSSN500></ICMS></imposto></det>
      <total><ICMSTot><vNF>100.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

    // preview marca o item e avisa
    const prev = (await app.inject({ method: 'POST', url: '/compras/documentos/xml-preview', headers: { authorization: `Bearer ${token}` }, payload: { empresaId, xml } })).json();
    expect(prev.itens[0].unidadeCompativel).toBe(false);
    expect(prev.itens[0].unidadeProduto).toBe('KG');
    expect(prev.avisos.some((a: string) => /UNIDADE INCOMPAT/i.test(a))).toBe(true);

    // confirma (vai p/ conferência) — permitido; aprovar é que bloqueia
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    expect(doc.itens[0].statusVinculo).toBe('vinculado');
    const r = await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('UNIDADE_INCOMPATIVEL');
    // nada movimentado (trava antes de qualquer escrita)
    const prod = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Carvao Premium' } });
    expect(Number(prod!.quantidadeAtual)).toBe(0);
    expect(await p.movimentacaoEstoque.count()).toBe(0);
  });

  it('P2: unidades sinônimas (UN ↔ UND) aprovam normalmente', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'geral', nome: 'Refrigerante', categoria: 'X', unidadeMedida: 'UN', quantidadeAtual: 0, quantidadeMinima: 1, custoUnitario: 0 } });
    const app = await getApp();
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'9'.repeat(44)}">
      <ide><nNF>9001</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>11222333000181</CNPJ><xNome>Forn</xNome></emit>
      <det><prod><cProd>R</cProd><xProd>REFRIGERANTE</xProd><uCom>UND</uCom><qCom>10</qCom><vUnCom>5.00</vUnCom><vProd>50.00</vProd></prod><imposto><ICMS><ICMSSN500><CSOSN>500</CSOSN><orig>0</orig></ICMSSN500></ICMS></imposto></det>
      <total><ICMSTot><vNF>50.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    const r = await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(200); // UND ≡ UN → compatível
    const prod = await p.itemEstoque.findFirst({ where: { empresaId, nome: 'Refrigerante' } });
    expect(Number(prod!.quantidadeAtual)).toBe(10);
  });

  it('aprovacao e idempotente - nao relanca', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    const app = await getApp();
    const docId = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('77777') } })).json().id;
    await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    const r2 = await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: { authorization: `Bearer ${token}` } });
    expect(r2.statusCode).toBe(400);
    expect(r2.json().code).toBe('ja_lancado');
    // nao duplicou estoque
    const picanha = await getPrisma().itemEstoque.findFirst({ where: { empresaId, nome: 'Picanha' } });
    expect(Number(picanha!.quantidadeAtual)).toBe(145);
  });

  it('aprende com o vinculo manual: a proxima nota reconhece sozinha', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    const refri = await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'bebidas', nome: 'Refrigerante Cola 2L', categoria: 'Bebidas', quantidadeAtual: 0, quantidadeMinima: 5, custoUnitario: 6 } });
    const app = await getApp();

    const xmlRefri = (n: string) => `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'1'.repeat(35) + n.padStart(9, '0')}">
      <ide><nNF>${n}</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>99999999000191</CNPJ><xNome>Distribuidora Bebidas</xNome></emit>
      <det><prod><cProd>R</cProd><xProd>REFRIG COLA PET 2000ML</xProd><uCom>UN</uCom><qCom>10</qCom><vUnCom>6.50</vUnCom><vProd>65.00</vProd></prod></det>
      <total><ICMSTot><vNF>65.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;

    // 1a nota: descricao nao bate com "Refrigerante Cola 2L" -> pendente
    const doc1 = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: xmlRefri('111') } })).json();
    expect(doc1.itens[0].statusVinculo).not.toBe('vinculado');

    // conferente vincula manualmente -> vira aprendizado
    const patch = await app.inject({ method: 'PATCH', url: `/compras/itens/${doc1.itens[0].id}`, headers: { authorization: `Bearer ${token}` }, payload: { produtoId: refri.id } });
    expect(patch.statusCode).toBe(200);
    expect(patch.json().statusVinculo).toBe('vinculado');

    // 2a nota com a MESMA descricao -> reconhece sozinha (confianca 100)
    const doc2 = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: xmlRefri('222') } })).json();
    expect(doc2.itens[0].statusVinculo).toBe('vinculado');
    expect(Number(doc2.itens[0].confianca)).toBe(100);
    expect(doc2.itens[0].produtoId).toBe(refri.id);
  });

  it('matching por GTIN: casa pelo codigo de barras mesmo com descricao diferente', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    // produto com GTIN cadastrado, nome NADA parecido com a descricao da nota
    const prod = await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'geral', nome: 'Refri Cola Lata', categoria: 'Bebidas', gtin: '7894900011517', quantidadeAtual: 0, quantidadeMinima: 1, custoUnitario: 3 } });
    const app = await getApp();
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'2'.repeat(44)}">
      <ide><nNF>4242</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>55555555000155</CNPJ><xNome>Atacadao Bebidas</xNome></emit>
      <det><prod><cProd>X</cProd><cEAN>7894900011517</cEAN><xProd>COCA COLA 350ML LATA C/12</xProd><uCom>CX</uCom><qCom>1</qCom><vUnCom>36.00</vUnCom><vProd>36.00</vProd></prod></det>
      <total><ICMSTot><vNF>36.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    expect(doc.itens[0].statusVinculo).toBe('vinculado');
    expect(doc.itens[0].produtoId).toBe(prod.id);
    expect(Number(doc.itens[0].confianca)).toBe(99); // casou por GTIN, nao por nome
  });

  it('e generico: funciona para qualquer segmento (ex.: roupas)', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const p = getPrisma();
    await p.itemEstoque.create({ data: { empresaId, tipoEstoque: 'vestuario', nome: 'Camiseta Básica Preta M', categoria: 'Masculino', unidadeMedida: 'un', quantidadeAtual: 10, quantidadeMinima: 2, custoUnitario: 18 } });
    const app = await getApp();
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'3'.repeat(44)}">
      <ide><nNF>7001</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>66666666000166</CNPJ><xNome>Confeccoes Brasil</xNome></emit>
      <det><prod><cProd>CAM-M</cProd><xProd>CAMISETA BASICA PRETA M</xProd><uCom>UN</uCom><qCom>30</qCom><vUnCom>19.90</vUnCom><vProd>597.00</vProd></prod></det>
      <total><ICMSTot><vNF>597.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    expect(doc.itens[0].statusVinculo).toBe('vinculado'); // casou por nome, sem nada de "carnes"
  });

  it('cria produto inline a partir do item da nota e vincula na hora', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    const app = await getApp();
    // nota com item que NAO existe no estoque
    const xml = `<?xml version="1.0"?><nfeProc xmlns="http://x"><NFe><infNFe Id="NFe${'9'.repeat(44)}">
      <ide><nNF>3030</nNF><serie>1</serie><dhEmi>2026-06-13T10:00:00-03:00</dhEmi></ide>
      <emit><CNPJ>33333333000133</CNPJ><xNome>Distribuidora Aguas</xNome></emit>
      <det><prod><cProd>AG1</cProd><cEAN>7891111000111</cEAN><xProd>AGUA MINERAL 500ML</xProd><uCom>UN</uCom><qCom>100</qCom><vUnCom>1.00</vUnCom><vProd>100.00</vProd></prod></det>
      <total><ICMSTot><vNF>100.00</vNF></ICMSTot></total></infNFe></NFe></nfeProc>`;
    const doc = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml } })).json();
    const item = doc.itens[0];
    expect(item.statusVinculo).not.toBe('vinculado'); // sem produto, fica pendente

    // cria o produto inline (pre-preenchido com a nota) e vincula
    const r = await app.inject({
      method: 'POST', url: `/compras/itens/${item.id}/criar-produto`,
      headers: { authorization: `Bearer ${token}` },
      payload: { nome: 'Água Mineral 500ml', tipoEstoque: 'bebidas', categoria: 'Bebidas', custoUnitario: 1.0, unidadeMedida: 'UN' },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().statusVinculo).toBe('vinculado');

    // o produto nasceu com saldo 0 (a entrada vem na aprovacao)
    const prod = await getPrisma().itemEstoque.findFirst({ where: { empresaId, nome: 'Água Mineral 500ml' } });
    expect(prod).not.toBeNull();
    expect(Number(prod!.quantidadeAtual)).toBe(0);
    expect(prod!.gtin).toBe('7891111000111'); // herdou o GTIN da nota

    // aprovar -> cascata entra 100 un no produto recem-criado
    const aprovado = (await app.inject({ method: 'POST', url: `/compras/documentos/${doc.id}/aprovar`, headers: { authorization: `Bearer ${token}` } })).json();
    expect(aprovado.status).toBe('lancado');
    const prodDepois = await getPrisma().itemEstoque.findFirst({ where: { id: prod!.id } });
    expect(Number(prodDepois!.quantidadeAtual)).toBe(100);

    // 2a nota com a MESMA descricao -> reconhece sozinha (aprendizado)
    const xml2 = xml.replace('3030', '3031').replace('9'.repeat(44), '8'.repeat(44));
    const doc2 = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: xml2 } })).json();
    expect(doc2.itens[0].statusVinculo).toBe('vinculado');
    expect(doc2.itens[0].produtoId).toBe(prod!.id);
  });

  it('historico do fornecedor agrega total, ultima compra e produtos', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);
    const app = await getApp();
    const docId = (await app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: { authorization: `Bearer ${token}` }, payload: { xml: XML('555') } })).json().id;
    await app.inject({ method: 'POST', url: `/compras/documentos/${docId}/aprovar`, headers: { authorization: `Bearer ${token}` } });

    const forn = await getPrisma().fornecedor.findFirst({ where: { empresaId, cnpj: '12345678000190' } });
    const h = await app.inject({ method: 'GET', url: `/compras/fornecedores/${forn!.id}/historico`, headers: { authorization: `Bearer ${token}` } });
    expect(h.statusCode).toBe(200);
    const body = h.json();
    expect(Number(body.totalComprado)).toBe(1852.5);
    expect(body.totalNotas).toBe(1);
    expect(body.produtosFornecidos).toEqual(expect.arrayContaining(['Picanha', 'Fraldinha']));
  });

  /* ── Entrada por CHAVE de acesso (ADR-016 fase 2) ────────────────────────── */

  it('CHAVE: identifica emitente/UF/número sem precisar do XML', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` },
      // com máscara/espaços, como quem digita olhando a DANFE
      payload: { chave: '3526 0612 3456 7800 0190 5500 1000 0000 0000 1123 4560' },
    });
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.identificacao.chave).toBe(CHAVE_VALIDA);
    expect(b.identificacao.emitenteCnpj).toBe('12345678000190');
    expect(b.identificacao.uf).toBe('SP'); // código 35
    expect(b.identificacao.modelo).toBe('NF-e');
    expect(b.jaImportado).toBe(false);
    // Sem certificado configurado, diz o porquê em vez de fingir que buscou.
    expect(b.preview).toBeNull();
    expect(b.buscaIndisponivel).toMatch(/certificado digital|não configurada/i);
  });

  it('CHAVE: rejeita chave com dígito verificador errado', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` },
      payload: { chave: '35260612345678000190550010000000000011234567' }, // DV trocado
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('chave_invalida');
  });

  it('CHAVE: avisa que a nota JÁ foi importada, antes de qualquer trabalho', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const empresaId = await empresaAtiva(token);
    await seedProdutos(empresaId);

    const criado = await app.inject({
      method: 'POST', url: '/compras/documentos/xml',
      headers: { authorization: `Bearer ${token}` }, payload: { xml: XML_CHAVE_VALIDA },
    });
    expect(criado.statusCode).toBe(201);

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` },
      payload: { chave: CHAVE_VALIDA },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().jaImportado).toBe(true);
    expect(r.json().documentoExistenteId).toBe(criado.json().id);
  });

  it('CAPACIDADES: a UI sabe que a busca na SEFAZ está desligada', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const r = await app.inject({ method: 'GET', url: '/compras/capacidades', headers: { authorization: `Bearer ${token}` } });
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ xml: true, chave: true, buscaSefaz: false, ocr: false });
  });

  it('MANUAL com chave: grava a chave e a duplicata passa a valer', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const criar = () => app.inject({
      method: 'POST', url: '/compras/documentos/manual',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fornecedorNome: 'Frigorifico XYZ Ltda', fornecedorCnpj: '12345678000190',
        numeroNota: '1', serie: '1', chaveNfe: CHAVE_VALIDA,
        itens: [{ descricaoNota: 'PICANHA BOV RESF', quantidade: 25, unidade: 'KG', valorUnitario: 48.9 }],
      },
    });

    const r1 = await criar();
    expect(r1.statusCode).toBe(201);
    expect(r1.json().chaveNfe).toBe(CHAVE_VALIDA);

    // Sem gravar a chave, o mesmo papel entraria duas vezes.
    const r2 = await criar();
    expect(r2.statusCode).toBe(409);
    expect(r2.json().code).toBe('NFE_DUPLICADA');
  });

  it('MANUAL: chave com DV errado é recusada (não vira duplicata falsa)', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/manual',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        fornecedorNome: 'Fornecedor X', chaveNfe: '35260612345678000190550010000000000011234567',
        itens: [{ descricaoNota: 'item', quantidade: 1, valorUnitario: 10 }],
      },
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('chave_invalida');
  });

  /* ── PDF: chave pela camada de texto (ADR-016 fase 3) ────────────────────── */

  it('PDF: acha a chave na camada de texto e identifica a nota', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const pdf = await gerarDanfePdf(CHAVE_VALIDA);
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'danfe.pdf');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/upload',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(200);
    const b = r.json();
    expect(b.identificacao.chave).toBe(CHAVE_VALIDA);
    expect(b.identificacao.emitenteCnpj).toBe('12345678000190');
    expect(b.jaImportado).toBe(false);
  });

  it('PDF sem camada de texto: recusa com motivo claro, não com erro genérico', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    // PDF válido, mas sem nenhum número: é o caso do scan/foto.
    const pdf = await gerarDanfePdf(null);
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'foto.pdf');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/upload',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('chave_nao_encontrada');
    expect(r.json().error).toMatch(/imagem escaneada|digite a chave/i);
  });

  it('PDF: arquivo que não é PDF é recusado antes de qualquer processamento', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const form = new FormData();
    form.append('arquivo', new Blob([new TextEncoder().encode('isto nao e um pdf')], { type: 'application/pdf' }), 'x.pdf');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/upload',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('nao_e_pdf');
  });

  /* ── Leitura por IA: NFS-e e foto (ADR-016 fase 4) ────────────────────────── */

  it('FOTO sem ANTHROPIC_API_KEY: recusa dizendo o porquê, sem fingir leitura', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const form = new FormData();
    // Assinatura JPEG real e com corpo: a rota agora valida o conteúdo (uploadSeguro)
    // ANTES de chamar o extrator, então bytes falsos parariam em 422 e nunca chegariam
    // ao 501 que este caso quer exercitar.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x00, 0x00]);
    form.append('arquivo', new Blob([jpeg], { type: 'image/jpeg' }), 'nota.jpg');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/foto',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(501);
    expect(r.json().code).toBe('ia_indisponivel');
    expect(r.json().error).toMatch(/XML da NF-e|chave de acesso|manualmente/i);
  });

  it('FOTO: arquivo que não é imagem é recusado antes de chamar a IA', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const form = new FormData();
    // `accept` no front é só filtro do seletor — cai com drag-and-drop ou DevTools.
    form.append('arquivo', new Blob([new TextEncoder().encode('<?php system($_GET[0]); ?>')], { type: 'image/png' }), 'nota.png');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/foto',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('arquivo_invalido');
  });

  it('CONCORRÊNCIA: dois uploads simultâneos do MESMO XML → um 201 e um 409', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const H = { authorization: `Bearer ${token}` };

    // A trava de aplicação (findFirst + create) é TOCTOU: os dois findFirst voltavam
    // null e nasciam DOIS documentos com a mesma chave, cada um aprovável — a mesma nota
    // entrando duas vezes em estoque e financeiro. Quem fecha a corrida é o índice
    // parcial único do banco.
    const [a, b] = await Promise.all([
      app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H, payload: { xml: XML('90777') } }),
      app.inject({ method: 'POST', url: '/compras/documentos/xml', headers: H, payload: { xml: XML('90777') } }),
    ]);

    expect([a.statusCode, b.statusCode].sort()).toEqual([201, 409]);
    const recusada = a.statusCode === 409 ? a : b;
    expect(recusada.json().code).toBe('NFE_DUPLICADA');

    const docs = await getPrisma().documentoCompra.count({ where: { chaveNfe: { not: null } } });
    expect(docs).toBe(1);
  });

  it('CAPACIDADES: ocr reflete a credencial da IA', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();
    const r = await app.inject({ method: 'GET', url: '/compras/capacidades', headers: { authorization: `Bearer ${token}` } });
    expect(r.json().ocr).toBe(false); // suíte roda sem ANTHROPIC_API_KEY
  });

  it('CONFIANÇA: campo abaixo do piso vira aviso legível para quem confere', async () => {
    const { avisosDeConfianca } = await import('../src/modules/compras/ia-extrator.js');

    expect(avisosDeConfianca({ fornecedor: 95, numeroNota: 90, valorTotal: 88, itens: 92 })).toEqual([]);

    const avisos = avisosDeConfianca({ fornecedor: 42, numeroNota: 90, valorTotal: 61, itens: 95 });
    expect(avisos).toHaveLength(2);
    expect(avisos[0]).toMatch(/fornecedor.*42%/i);
    expect(avisos[1]).toMatch(/valor total.*61%/i);
    // O aviso tem de dizer o que fazer, não só que está ruim.
    expect(avisos[0]).toMatch(/confira/i);
  });

  it('PDF sem chave e sem IA: mensagem manda digitar a chave (não erro genérico)', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    const pdf = await gerarDanfePdf(null);
    const form = new FormData();
    form.append('arquivo', new Blob([new Uint8Array(pdf)], { type: 'application/pdf' }), 'scan.pdf');

    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/upload',
      headers: { authorization: `Bearer ${token}` },
      payload: form,
    });
    expect(r.statusCode).toBe(422);
    expect(r.json().code).toBe('chave_nao_encontrada');
  });

  it('CHAVE: rejeita janela que passa no DV mas descreve nota impossível', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    // Caso REAL: numa DANFE a chave vem precedida do indicador Entrada/Saída, então
    // a linha tem 45 dígitos. A janela do offset 0 fecha o DV por acaso e afirma
    // UF 13 (AM) / mês 60 / modelo 25 — impossível. A verdadeira começa 1 à frente.
    const falsa = '13126070300733100103255001137947531149852820';
    const verdadeira = '31260703007331001032550011379475311498528200';

    const rFalsa = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` }, payload: { chave: falsa },
    });
    expect(rFalsa.statusCode).toBe(422);
    expect(rFalsa.json().code).toBe('chave_invalida');

    const rOk = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` }, payload: { chave: verdadeira },
    });
    expect(rOk.statusCode).toBe(200);
    expect(rOk.json().identificacao.uf).toBe('MG');
    expect(rOk.json().identificacao.modelo).toBe('NF-e');
  });

  it('CHAVE: a linha inteira da DANFE (45 dígitos) resolve na chave certa', async () => {
    const seed = await seedSimples();
    const token = await login(seed.master.email, seed.master.senha);
    const app = await getApp();

    // Exatamente como sai da camada de texto do PDF real.
    const linha = '1 3126 0703 0073 3100 1032 5500 1137 9475 3114 9852 8200';
    const r = await app.inject({
      method: 'POST', url: '/compras/documentos/chave-preview',
      headers: { authorization: `Bearer ${token}` }, payload: { chave: linha },
    });
    expect(r.statusCode).toBe(200);
    expect(r.json().identificacao.chave).toBe('31260703007331001032550011379475311498528200');
    expect(r.json().identificacao.uf).toBe('MG');
  });
});
