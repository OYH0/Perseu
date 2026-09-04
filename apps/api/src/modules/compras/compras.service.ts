/**
 * Compras como MOTOR (#68 / ADR-016) — origem de verdade do sistema.
 *
 * Documento do fornecedor → extração → matching → APROVAÇÃO dispara a cascata:
 *   estoque (+entrada)  ·  custo médio ponderado  ·  pedido de compra (Entregue)
 *   despesa/conta(s) a pagar  ·  histórico do fornecedor  ·  auditoria.
 *
 * A cascata é transacional e idempotente (status + pedidoId travam relançamento).
 */
import type { Prisma } from '@prisma/client';
import type { FastifyRequest } from 'fastify';
import { prisma } from '../../db/prisma.js';
import { registrarAuditoria } from '../audit/audit.service.js';
import { proximoNumeroPedido } from '../pedidos/pedidos.service.js';
import { custoMedioPonderado } from './custo.service.js';
import { unidadesCompativeis, conferirParcelas } from '@perseu/shared';
import { sugerirVinculo, registrarAprendizado } from './matching.service.js';
import { extrairDeXml, type ExtracaoDocumento } from './extrator.js';

export class CompraError extends Error {
  constructor(public statusCode: number, message: string, public code?: string, public documentoId?: string) { super(message); }
}

const CATEGORIA_DESPESA_COMPRA = 'Compras';

/** Cria o DocumentoCompra a partir de uma extração já feita e roda o matching dos itens. */
export async function criarDocumento(
  empresaId: string,
  ex: ExtracaoDocumento,
  arquivoUrl?: string | null,
) {
  // Trava P0: não importa a MESMA NF-e duas vezes (evita documento/conferência
  // duplicados e aprovação acidental). Manual (sem chave) não entra aqui.
  //
  // Esta checagem é o caminho FELIZ — dá a mensagem boa, com o id do documento
  // existente. Ela sozinha é TOCTOU (findFirst + create): dois cliques no mesmo XML
  // retornavam null nos dois findFirst e criavam DOIS documentos com a mesma chave, cada
  // um aprovável — a mesma nota entrando duas vezes em estoque e financeiro. Quem fecha
  // a corrida é o índice parcial único no banco (migration
  // 20260904120000_unique_chave_nfe_por_empresa); o catch abaixo o traduz.
  if (ex.chaveNfe) {
    const existente = await prisma.documentoCompra.findFirst({ where: { empresaId, chaveNfe: ex.chaveNfe, status: { not: 'descartado' } }, select: { id: true } });
    if (existente) throw new CompraError(409, 'Esta NF-e já foi importada anteriormente.', 'NFE_DUPLICADA', existente.id);
  }

  // Matching em lote: busca os produtos da empresa uma vez só (com identificadores).
  const produtos = await prisma.itemEstoque.findMany({ where: { empresaId, deletedAt: null }, select: { id: true, nome: true, gtin: true, sku: true } });
  const matches = await Promise.all(
    ex.itens.map((it) => sugerirVinculo(empresaId, { descricaoNota: it.descricaoNota, gtin: it.gtin, codigoFornecedor: it.codigoFornecedor }, produtos, ex.fornecedorCnpj)),
  );
  const confiancas = matches.map((m) => m.confianca);
  const confiancaMedia = confiancas.length ? Math.round(confiancas.reduce((s, c) => s + c, 0) / confiancas.length) : 0;

  try {
    return await prisma.documentoCompra.create({
      data: {
        empresaId,
        origem: ex.origem,
        tipoArquivo: ex.origem === 'xml' ? 'xml' : ex.origem === 'manual' ? null : ex.origem,
        arquivoUrl: arquivoUrl ?? null,
        status: 'conferencia',
        fornecedorNome: ex.fornecedorNome,
        fornecedorCnpj: ex.fornecedorCnpj,
        numeroNota: ex.numeroNota,
        chaveNfe: ex.chaveNfe,
        serie: ex.serie,
        dataEmissao: ex.dataEmissao,
        valorTotal: ex.valorTotal ?? null,
        condicaoPagamento: ex.condicaoPagamento,
        parcelas: ex.parcelas.length ? (ex.parcelas as unknown as Prisma.InputJsonValue) : undefined,
        extracaoBruta: ex.bruto !== undefined ? (ex.bruto as Prisma.InputJsonValue) : undefined,
        confiancaMedia,
        itens: {
          create: ex.itens.map((it, i) => ({
            descricaoNota: it.descricaoNota,
            codigoFornecedor: it.codigoFornecedor,
            gtin: it.gtin,
            quantidade: it.quantidade,
            unidade: it.unidade,
            valorUnitario: it.valorUnitario,
            valorTotal: it.valorTotal,
            desconto: it.desconto,
            valorLiquido: it.valorLiquido,
            produtoId: matches[i]!.produtoId,
            produtoNomeSnapshot: matches[i]!.produtoNome,
            confianca: matches[i]!.confianca,
            statusVinculo: matches[i]!.statusVinculo,
            ordem: i,
          })),
        },
      },
      include: { itens: { orderBy: { ordem: 'asc' } } },
    });
  } catch (e) {
    // Perdeu a corrida para outra requisição idêntica: o índice único do banco barrou.
    if ((e as { code?: string }).code === 'P2002' && ex.chaveNfe) {
      const dono = await prisma.documentoCompra.findFirst({ where: { empresaId, chaveNfe: ex.chaveNfe, status: { not: 'descartado' } }, select: { id: true } });
      throw new CompraError(409, 'Esta NF-e já foi importada anteriormente.', 'NFE_DUPLICADA', dono?.id);
    }
    throw e;
  }
}

/**
 * PREVIEW de um XML de NF-e — extrai + analisa SEM GRAVAR NADA. Alimenta a tela de
 * conferência (Sprint 9.2): dados da NF, financeiro (bruto/desconto/frete/líquido),
 * parcelas, itens com matching (novo vs cadastrado) e avisos operacionais.
 */
export interface PreviewCompra {
  nf: { fornecedorNome: string | null; fornecedorCnpj: string | null; numeroNota: string | null; serie: string | null; chaveNfe: string | null; dataEmissao: string | null };
  financeiro: { valorBruto: number | null; desconto: number | null; frete: number; outras: number; valorLiquido: number | null };
  fornecedor: { cadastrado: boolean; ativo: boolean; id: string | null; nome: string | null };
  pagamento: { aVista: boolean; parcelas: ExtracaoDocumento['parcelas']; conferem: boolean; somaParcelas: number };
  itens: Array<ExtracaoDocumento['itens'][number] & { jaCadastrado: boolean; produtoNome: string | null; confianca: number; statusVinculo: string; unidadeProduto: string | null; unidadeCompativel: boolean }>;
  jaImportado: boolean;
  documentoExistenteId: string | null;
  avisos: string[];
}

const soDig = (s: string | null | undefined): string => (s ?? '').replace(/\D/g, '');

export async function montarPreviewXml(empresaId: string, xml: string): Promise<PreviewCompra> {
  return montarPreview(empresaId, extrairDeXml(xml)); // lança ExtracaoError se inválido — a rota traduz
}

/**
 * Preview a partir de uma extração já pronta, venha ela de onde vier (XML, IA).
 *
 * O motor conhece `ExtracaoDocumento`, não a origem — é o que permite a leitura por
 * IA cair exatamente na mesma conferência do XML, com o mesmo matching e os mesmos
 * avisos, sem um segundo caminho de aprovação para manter.
 */
export async function montarPreview(empresaId: string, ex: ExtracaoDocumento): Promise<PreviewCompra> {
  if (ex.itens.length === 0) throw new CompraError(422, 'Documento sem itens legíveis.', 'sem_itens');

  // Fornecedor: casa por CNPJ (dígitos), pois o banco pode ter máscara.
  let fornecedor: PreviewCompra['fornecedor'] = { cadastrado: false, ativo: false, id: null, nome: null };
  const cnpj = soDig(ex.fornecedorCnpj);
  if (cnpj) {
    const fs = await prisma.fornecedor.findMany({ where: { empresaId }, select: { id: true, nome: true, cnpj: true, deletedAt: true } });
    const f = fs.find((x) => soDig(x.cnpj) === cnpj);
    if (f) fornecedor = { cadastrado: true, ativo: !f.deletedAt, id: f.id, nome: f.nome };
  }

  // Matching dos itens (mesmo motor da cascata) — sem gravar.
  const produtos = await prisma.itemEstoque.findMany({ where: { empresaId, deletedAt: null }, select: { id: true, nome: true, gtin: true, sku: true, unidadeMedida: true } });
  const unidadePorProduto = new Map(produtos.map((p) => [p.id, p.unidadeMedida]));
  const itens = await Promise.all(ex.itens.map(async (it) => {
    const m = await sugerirVinculo(empresaId, { descricaoNota: it.descricaoNota, gtin: it.gtin, codigoFornecedor: it.codigoFornecedor }, produtos, ex.fornecedorCnpj);
    const unidadeProduto = m.produtoId ? (unidadePorProduto.get(m.produtoId) ?? null) : null;
    return {
      ...it,
      jaCadastrado: m.produtoId != null, produtoNome: m.produtoNome, confianca: m.confianca, statusVinculo: m.statusVinculo,
      unidadeProduto,
      // só é "incompatível" quando há produto vinculado com unidade definida
      unidadeCompativel: m.produtoId != null ? unidadesCompativeis(it.unidade, unidadeProduto) : true,
    };
  }));

  const docExistente = ex.chaveNfe
    ? await prisma.documentoCompra.findFirst({ where: { empresaId, chaveNfe: ex.chaveNfe }, select: { id: true } })
    : null;
  const jaImportado = !!docExistente;

  const avisos: string[] = [];
  if (jaImportado) avisos.push('Esta NF-e já foi importada anteriormente.');
  if (!fornecedor.cadastrado) avisos.push('Fornecedor não cadastrado — será criado ao confirmar.');
  else if (!fornecedor.ativo) avisos.push('Fornecedor está marcado como inativo/excluído.');
  const novos = itens.filter((i) => !i.jaCadastrado).length;
  if (novos > 0) avisos.push(`${novos} produto(s) sem vínculo no estoque (serão tratados na conferência/cascata).`);
  const semGtin = ex.itens.filter((i) => !i.gtin).length;
  if (semGtin > 0) avisos.push(`${semGtin} item(ns) sem GTIN.`);
  const incompat = itens.filter((i) => !i.unidadeCompativel);
  if (incompat.length > 0) avisos.push(`${incompat.length} item(ns) com UNIDADE INCOMPATÍVEL com o produto cadastrado — aprovação bloqueada até conferência.`);
  // Reconciliação Σ duplicatas × vNF: se não fechar, perdemos um <dup> ou o emissor está inconsistente.
  const confParc = conferirParcelas(ex.parcelas, ex.valorTotal);
  if (confParc.aplicavel && !confParc.ok) {
    const rs = (n: number) => `R$ ${n.toFixed(2).replace('.', ',')}`;
    avisos.push(`Parcelas somam ${rs(confParc.soma)}, mas a nota é ${rs(ex.valorTotal ?? 0)} (diferença ${rs(confParc.diferenca)}) — confira as duplicatas antes de aprovar.`);
  }
  if (ex.derivadoDeCupom) {
    avisos.push('Documento derivado de cupom fiscal — verifique se o pagamento já ocorreu (risco de duplicar a conta a pagar).');
  }

  return {
    nf: { fornecedorNome: ex.fornecedorNome, fornecedorCnpj: ex.fornecedorCnpj, numeroNota: ex.numeroNota, serie: ex.serie, chaveNfe: ex.chaveNfe, dataEmissao: ex.dataEmissao ? ex.dataEmissao.toISOString().slice(0, 10) : null },
    financeiro: { valorBruto: ex.valorBruto, desconto: ex.desconto, frete: ex.frete, outras: ex.outras, valorLiquido: ex.valorTotal },
    fornecedor,
    pagamento: { aVista: ex.parcelas.length === 0, parcelas: ex.parcelas, conferem: confParc.ok, somaParcelas: confParc.soma },
    itens,
    jaImportado,
    documentoExistenteId: docExistente?.id ?? null,
    avisos,
  };
}

export async function listarDocumentos(empresaId: string, status?: string) {
  return prisma.documentoCompra.findMany({
    where: { empresaId, ...(status ? { status } : {}) },
    orderBy: { recebidoEm: 'desc' },
    include: { _count: { select: { itens: true } } },
    take: 200,
  });
}

export async function obterDocumento(id: string, empresaId: string) {
  const doc = await prisma.documentoCompra.findFirst({
    where: { id, empresaId },
    include: {
      itens: { orderBy: { ordem: 'asc' }, include: { produto: { select: { id: true, nome: true, custoUnitario: true, quantidadeAtual: true } } } },
      despesas: { select: { id: true, dataVencimento: true, valor: true, status: true, descricao: true } },
      pedido: { select: { id: true, numero: true, status: true } },
    },
  });
  if (!doc) throw new CompraError(404, 'Documento não encontrado.');
  return doc;
}

/**
 * RASTREABILIDADE (Documento Único de Origem) — mostra o que o documento GEROU:
 * Compra (pedido) · Estoque (movimentações) · Financeiro (contas a pagar) · Fluxo.
 * Genérico/multi-segmento: não conhece o segmento do produto.
 */
export async function rastreabilidadeDocumento(id: string, empresaId: string) {
  const doc = await prisma.documentoCompra.findFirst({
    where: { id, empresaId },
    include: {
      pedido: { select: { id: true, numero: true, status: true, valorTotal: true } },
      despesas: { select: { id: true, descricao: true, valor: true, status: true, dataVencimento: true, dataPrevistaPagamento: true, valorPago: true } },
    },
  });
  if (!doc) throw new CompraError(404, 'Documento não encontrado.');

  const movimentacoes = doc.pedidoId
    ? await prisma.movimentacaoEstoque.findMany({
        where: { pedidoId: doc.pedidoId, motivo: 'entrada_nf' },
        orderBy: { data: 'asc' },
        select: { id: true, quantidade: true, custoUnitario: true, data: true, item: { select: { nome: true } } },
      })
    : [];

  const totalContas = doc.despesas.reduce((s, d) => s + Number(d.valor), 0);
  const noFluxo = doc.despesas.filter((d) => d.dataPrevistaPagamento != null || d.status === 'Pago').length;

  const etapas = [
    { etapa: 'Documento', ok: true, detalhe: doc.numeroNota ? `NF ${doc.numeroNota}` : `Doc ${doc.id.slice(0, 8)}` },
    { etapa: 'Compra', ok: !!doc.pedido, detalhe: doc.pedido ? `Pedido ${doc.pedido.numero} (${doc.pedido.status})` : 'Ainda não lançado', refId: doc.pedido?.id ?? null },
    { etapa: 'Estoque', ok: movimentacoes.length > 0, detalhe: `${movimentacoes.length} entrada(s) de estoque` },
    { etapa: 'Financeiro', ok: doc.despesas.length > 0, detalhe: `${doc.despesas.length} conta(s) a pagar` },
    { etapa: 'Fluxo de Caixa', ok: noFluxo > 0, detalhe: noFluxo > 0 ? `${noFluxo} conta(s) na projeção` : 'Sem previsão no fluxo' },
  ];

  return {
    origem: {
      tipo: 'DocumentoCompra', id: doc.id, numeroNota: doc.numeroNota, fornecedorNome: doc.fornecedorNome,
      dataEmissao: doc.dataEmissao, valorTotal: doc.valorTotal != null ? Number(doc.valorTotal) : null,
      status: doc.status, lancado: doc.status === 'lancado',
    },
    etapas,
    pedido: doc.pedido,
    movimentacoes: movimentacoes.map((m) => ({ id: m.id, produto: m.item?.nome ?? '', quantidade: Number(m.quantidade), custoUnitario: Number(m.custoUnitario), data: m.data })),
    despesas: doc.despesas.map((d) => ({ ...d, valor: Number(d.valor), valorPago: d.valorPago != null ? Number(d.valorPago) : null })),
    totais: { contasAPagar: totalContas, contasNoFluxo: noFluxo, movimentacoes: movimentacoes.length },
  };
}

/** Vincula/ignora/marca-como-novo um item do documento (decisão do conferente). */
export async function revincularItem(
  itemId: string,
  empresaId: string,
  acao: { produtoId?: string | null; statusVinculo?: 'vinculado' | 'ignorado' | 'novo' | 'pendente' },
) {
  const item = await prisma.itemDocumentoCompra.findUnique({ where: { id: itemId }, include: { documento: true } });
  if (!item || item.documento.empresaId !== empresaId) throw new CompraError(404, 'Item não encontrado.');
  if (item.documento.status === 'lancado') throw new CompraError(400, 'Documento já lançado — não é possível alterar vínculos.', 'ja_lancado');

  if (acao.produtoId) {
    const produto = await prisma.itemEstoque.findFirst({ where: { id: acao.produtoId, empresaId, deletedAt: null }, select: { id: true, nome: true } });
    if (!produto) throw new CompraError(400, 'Produto inválido para esta empresa.');
    // Confirmação manual VIRA aprendizado na hora — a próxima nota reconhece sozinha.
    await registrarAprendizado(empresaId, item.descricaoNota, produto.id, item.documento.fornecedorCnpj, item.codigoFornecedor);
    return prisma.itemDocumentoCompra.update({
      where: { id: itemId },
      data: { produtoId: produto.id, produtoNomeSnapshot: produto.nome, statusVinculo: 'vinculado', confianca: 100 },
    });
  }
  const novoStatus = acao.statusVinculo ?? 'pendente';
  return prisma.itemDocumentoCompra.update({
    where: { id: itemId },
    data: {
      statusVinculo: novoStatus,
      ...(novoStatus === 'ignorado' || novoStatus === 'pendente' || novoStatus === 'novo'
        ? { produtoId: null, produtoNomeSnapshot: null, confianca: novoStatus === 'pendente' ? 0 : null }
        : {}),
    },
  });
}

/**
 * Cria um produto NOVO a partir do item da nota e o VINCULA na hora (#68) — o
 * conferente nunca sai da tela de Compras. O produto nasce com saldo 0; a entrada
 * (quantidade) vem na aprovação, pela cascata. Aprende a descrição → produto.
 */
export async function criarProdutoEVincular(
  itemId: string,
  empresaId: string,
  dados: {
    nome: string; tipoEstoque: string; categoria: string; custoUnitario: number;
    unidadeMedida?: string | null; quantidadeMinima?: number;
    gtin?: string | null; sku?: string | null; marca?: string | null; precoVenda?: number | null;
  },
  quem: { id?: string | null; email?: string | null },
) {
  const item = await prisma.itemDocumentoCompra.findUnique({ where: { id: itemId }, include: { documento: true } });
  if (!item || item.documento.empresaId !== empresaId) throw new CompraError(404, 'Item não encontrado.');
  if (item.documento.status === 'lancado') throw new CompraError(400, 'Documento já lançado — não é possível alterar.', 'ja_lancado');

  const produto = await prisma.itemEstoque.create({
    data: {
      empresaId,
      tipoEstoque: dados.tipoEstoque,
      nome: dados.nome.trim(),
      categoria: dados.categoria.trim() || 'Geral',
      unidadeMedida: dados.unidadeMedida ?? item.unidade ?? null,
      gtin: dados.gtin ?? item.gtin ?? null,
      sku: dados.sku ?? null,
      marca: dados.marca ?? null,
      ncm: null,
      quantidadeAtual: 0,                 // a entrada vem na aprovação (cascata) — sem dupla contagem
      quantidadeMinima: dados.quantidadeMinima ?? 0,
      custoUnitario: dados.custoUnitario,
      precoVenda: dados.precoVenda ?? null,
      createdById: quem.id ?? null,
    },
  });

  // Aprendizado: a próxima nota deste fornecedor com esta descrição reconhece sozinha.
  await registrarAprendizado(empresaId, item.descricaoNota, produto.id, item.documento.fornecedorCnpj, item.codigoFornecedor);

  const atualizado = await prisma.itemDocumentoCompra.update({
    where: { id: itemId },
    data: { produtoId: produto.id, produtoNomeSnapshot: produto.nome, statusVinculo: 'vinculado', confianca: 100 },
  });

  await publicarProdutosBestEffort([produto.id]); // novo produto vira catálogo no PDV
  return atualizado;
}

interface Quem { id?: string | null; email?: string | null }

/**
 * APROVA o documento e dispara a cascata. Idempotente: documento já lançado falha.
 * Exige que todos os itens estejam VINCULADOS ou IGNORADOS (nenhum pendente/sugerido/novo).
 */
export async function aprovarDocumento(
  documentoId: string,
  empresaId: string,
  quem: Quem,
  req?: FastifyRequest,
) {
  const doc = await prisma.documentoCompra.findFirst({
    where: { id: documentoId, empresaId },
    include: { itens: true },
  });
  if (!doc) throw new CompraError(404, 'Documento não encontrado.');
  if (doc.status === 'lancado' || doc.pedidoId) throw new CompraError(400, 'Documento já foi lançado.', 'ja_lancado');

  const pendentes = doc.itens.filter((i) => i.statusVinculo !== 'vinculado' && i.statusVinculo !== 'ignorado');
  if (pendentes.length > 0) {
    throw new CompraError(409, `${pendentes.length} item(ns) ainda precisam ser vinculados ou ignorados.`, 'itens_pendentes');
  }
  const aLancar = doc.itens.filter((i) => i.statusVinculo === 'vinculado' && i.produtoId);
  if (aLancar.length === 0) throw new CompraError(409, 'Nenhum item vinculado para lançar.', 'sem_itens');

  // P2: trava HARD de unidade incompatível — antes de qualquer escrita. Vale p/ API,
  // script ou front alterado (a UI já bloqueia visualmente; aqui é a fonte da verdade).
  const prodsUnidade = await prisma.itemEstoque.findMany({ where: { id: { in: aLancar.map((i) => i.produtoId!) } }, select: { id: true, unidadeMedida: true } });
  const unidadeProd = new Map(prodsUnidade.map((p) => [p.id, p.unidadeMedida]));
  for (const item of aLancar) {
    const uProd = unidadeProd.get(item.produtoId!);
    if (!unidadesCompativeis(item.unidade, uProd)) {
      throw new CompraError(422, `Unidade incompatível em "${item.descricaoNota}": nota "${item.unidade}" × produto "${uProd}". Resolva na conferência antes de aprovar.`, 'UNIDADE_INCOMPATIVEL');
    }
  }

  // P2 (segunda trava dura): Σ duplicatas × valor da nota. `conferirParcelas` existia e
  // só era usada no PREVIEW, como AVISO — e POST /documentos/xml grava sem exigir preview,
  // então o aviso podia nunca ter sido exibido. Resultado: NF de 1.852,50 com duplicatas
  // somando 1.800,00 criava contas a pagar de 1.800,00 enquanto pedido e estoque usavam
  // 1.852,50 — R$ 52,50 que o fornecedor cobra e o sistema diz que já foi lançado.
  // Mesma tolerância de centavos do preview (1 centavo por parcela).
  const parcelasDoc = (doc.parcelas as { valor?: number }[] | null) ?? [];
  const conf = conferirParcelas(parcelasDoc.map((p) => ({ valor: Number(p.valor ?? 0) })), doc.valorTotal == null ? null : Number(doc.valorTotal));
  if (conf.aplicavel && !conf.ok) {
    const rs = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;
    throw new CompraError(
      422,
      `As duplicatas somam ${rs(conf.soma)}, mas a nota é ${rs(Number(doc.valorTotal ?? 0))} (diferença ${rs(conf.diferenca)}). Corrija as parcelas na conferência antes de aprovar.`,
      'PARCELAS_NAO_CONFEREM',
    );
  }
  // Parcela sem valor viraria conta a pagar de R$ 0,00 — silenciosa e nunca cobrada.
  const semValor = parcelasDoc.filter((p) => !p.valor || Number(p.valor) <= 0).length;
  if (semValor > 0) {
    throw new CompraError(422, `${semValor} duplicata(s) sem valor. Corrija na conferência antes de aprovar.`, 'PARCELA_SEM_VALOR');
  }

  const dataDoc = doc.dataEmissao ?? new Date();
  const produtosAtualizados: string[] = [];
  let numero = '';

  await prisma.$transaction(async (trx) => {
    // 0) CLAIM do documento. O guard de `ja_lancado` lá em cima roda FORA da transação
    // e o status só virava `lancado` no fim dela, então duas aprovações simultâneas
    // passavam as duas pelo guard. Marcar aqui, com o estado esperado no `where`, faz a
    // segunda achar 0 linhas e abortar ANTES de qualquer escrita da cascata.
    // Sem isto a corrida morria lá na frente, no unique de `Pedido.numero`, devolvendo
    // 500 com stack do Prisma no corpo da resposta.
    const claim = await trx.documentoCompra.updateMany({
      where: { id: doc.id, empresaId, status: { not: 'lancado' }, pedidoId: null },
      data: { status: 'lancado' },
    });
    if (claim.count === 0) throw new CompraError(400, 'Documento já foi lançado.', 'ja_lancado');

    // O número sai de dentro da transação (era calculado fora, sobre estado já obsoleto).
    // Nota: `proximoNumeroPedido` é count-then-generate e continua podendo colidir entre
    // documentos DIFERENTES aprovados ao mesmo tempo — resolver isso pede uma sequence.
    numero = await proximoNumeroPedido(dataDoc);

    // 1) Fornecedor (acha por CNPJ/nome na empresa; cria se novo) — histórico nasce aqui.
    let fornecedorId = doc.fornecedorId ?? null;
    if (!fornecedorId) {
      const achado = doc.fornecedorCnpj
        ? await trx.fornecedor.findFirst({ where: { empresaId, cnpj: doc.fornecedorCnpj, deletedAt: null } })
        : doc.fornecedorNome
          ? await trx.fornecedor.findFirst({ where: { empresaId, nome: doc.fornecedorNome, deletedAt: null } })
          : null;
      if (achado) fornecedorId = achado.id;
      else if (doc.fornecedorNome) {
        const novo = await trx.fornecedor.create({
          data: { empresaId, nome: doc.fornecedorNome, cnpj: doc.fornecedorCnpj, categoria: CATEGORIA_DESPESA_COMPRA, createdById: quem.id ?? null },
        });
        fornecedorId = novo.id;
      }
    }

    // 2) Pedido de compra ENTREGUE (a venda/financeiro/estoque nascem dele).
    const valorTotal = Number(doc.valorTotal ?? aLancar.reduce((s, i) => s + Number(i.valorLiquido ?? i.valorTotal), 0));
    const pedido = await trx.pedido.create({
      data: {
        numero, empresaId, tipo: 'Compra', fornecedorId, data: dataDoc, status: 'Entregue',
        valorTotal, pagamento: 'Não pago',
        observacoes: `Gerado do documento de compra ${doc.numeroNota ? `NF ${doc.numeroNota}` : doc.id.slice(0, 8)}`,
        createdById: quem.id ?? null,
      },
    });
    await trx.pedidoHistorico.create({
      data: { pedidoId: pedido.id, evento: 'criado', descricao: `Pedido lançado automaticamente a partir do documento de compra (motor)`, usuarioId: quem.id ?? null, usuarioEmail: quem.email ?? null },
    });

    // 3) Itens: pedido + estoque + custo médio ponderado + movimentação + aprendizado.
    for (const item of aLancar) {
      const estoque = await trx.itemEstoque.findUnique({ where: { id: item.produtoId! } });
      if (!estoque) continue;
      const qEntrada = Number(item.quantidade);
      // Custo da entrada = valor LÍQUIDO por unidade (já com desconto). Fallback p/ o
      // unitário bruto quando não há líquido (docs antigos) ou quantidade inválida.
      const liquido = item.valorLiquido != null ? Number(item.valorLiquido) : null;
      const custoEntrada = liquido != null && qEntrada > 0 ? liquido / qEntrada : Number(item.valorUnitario);
      const subtotalLiquido = liquido != null ? liquido : Number(item.valorTotal);
      const custoNovo = custoMedioPonderado(Number(estoque.quantidadeAtual), Number(estoque.custoUnitario), qEntrada, custoEntrada);

      await trx.itemPedido.create({
        data: { pedidoId: pedido.id, produtoId: estoque.id, produtoNome: estoque.nome, quantidade: qEntrada, precoUnitario: custoEntrada, subtotal: subtotalLiquido },
      });
      await trx.itemEstoque.update({
        where: { id: estoque.id },
        data: {
          quantidadeAtual: { increment: qEntrada }, custoUnitario: custoNovo, updatedById: quem.id ?? null,
          // Enriquece o cadastro a partir da nota (genérico): GTIN e unidade quando faltarem.
          ...(!estoque.gtin && item.gtin ? { gtin: item.gtin } : {}),
          ...(!estoque.unidadeMedida && item.unidade ? { unidadeMedida: item.unidade } : {}),
        },
      });
      await trx.movimentacaoEstoque.create({
        data: {
          itemId: estoque.id, tipo: 'entrada', motivo: 'entrada_nf', quantidade: qEntrada,
          custoUnitario: custoEntrada, responsavel: quem.email ?? 'motor-compras',
          observacao: `Entrada por compra (NF ${doc.numeroNota ?? '—'})`,
          referenceType: 'pedido', referenceId: pedido.id, pedidoId: pedido.id, createdById: quem.id ?? null,
        },
      });
      // Aprendizado: a próxima nota deste fornecedor (descrição OU código) reconhece sozinha.
      await registrarAprendizadoTrx(trx, empresaId, item.descricaoNota, estoque.id, doc.fornecedorCnpj, item.codigoFornecedor);
      produtosAtualizados.push(estoque.id);
    }

    // 4) Despesa / contas a pagar — uma por duplicata, ou uma única pelo total.
    const parcelas = (doc.parcelas as { numero?: string; vencimento?: string | null; valor?: number }[] | null) ?? [];
    const fornecedorNomeLabel = doc.fornecedorNome ?? 'Fornecedor';
    if (parcelas.length > 0) {
      let n = 0;
      for (const p of parcelas) {
        n++;
        const venc = p.vencimento ? new Date(`${p.vencimento}T12:00:00`) : dataDoc;
        await trx.despesa.create({
          data: {
            empresaId, fornecedorId, documentoCompraId: doc.id,
            dataVencimento: venc,
            // Previsão de pagamento = vencimento da duplicata → entra no Fluxo de Caixa projetado.
            dataPrevistaPagamento: venc,
            descricao: `NF ${doc.numeroNota ?? '—'} ${fornecedorNomeLabel} — parcela ${p.numero || n}/${parcelas.length}`,
            categoria: CATEGORIA_DESPESA_COMPRA, numeronf: doc.numeroNota,
            valor: Number(p.valor ?? 0), status: 'Pendente', createdById: quem.id ?? null,
          },
        });
      }
    } else {
      await trx.despesa.create({
        data: {
          empresaId, fornecedorId, documentoCompraId: doc.id,
          dataVencimento: dataDoc,
          // Previsão de pagamento = vencimento → entra no Fluxo de Caixa projetado.
          dataPrevistaPagamento: dataDoc,
          descricao: `NF ${doc.numeroNota ?? '—'} ${fornecedorNomeLabel}`,
          categoria: CATEGORIA_DESPESA_COMPRA, numeronf: doc.numeroNota,
          valor: valorTotal, status: 'Pendente', createdById: quem.id ?? null,
        },
      });
    }

    // 5) Fecha o documento: ligado ao pedido (idempotência). O `status: 'lancado'` já
    // foi gravado no claim do passo 0 — aqui só amarramos o resto.
    await trx.documentoCompra.update({
      where: { id: doc.id },
      data: { pedidoId: pedido.id, fornecedorId, lancadoEm: new Date(), lancadoPorId: quem.id ?? null },
    });
  });

  // 6) Auditoria + publicação p/ o PDV (best-effort, fora da transação).
  await registrarAuditoria({
    req: req as FastifyRequest, acao: 'create', modulo: 'compra', entidadeId: documentoId, empresaId,
    descricao: `Lançou documento de compra ${doc.numeroNota ? `NF ${doc.numeroNota}` : ''} (${aLancar.length} itens) — estoque, custo e financeiro atualizados`,
    depois: { numero, itens: aLancar.length, valorTotal: Number(doc.valorTotal ?? 0) },
  });
  await publicarProdutosBestEffort(produtosAtualizados);

  return obterDocumento(documentoId, empresaId);
}

/** Aprendizado dentro da transação (mesma lógica do matching.service, sem novo client). */
async function registrarAprendizadoTrx(trx: Prisma.TransactionClient, empresaId: string, descricaoNota: string, produtoId: string, fornecedorCnpj: string | null, codigoFornecedor: string | null) {
  const { normalizarDescricaoProduto } = await import('@perseu/shared');
  const descricaoNorm = normalizarDescricaoProduto(descricaoNota);
  if (!descricaoNorm) return;
  await trx.vinculoProdutoFornecedor.upsert({
    where: { empresaId_descricaoNorm: { empresaId, descricaoNorm } },
    create: { empresaId, descricaoNorm, produtoId, fornecedorCnpj, codigoFornecedor },
    update: { produtoId, acertos: { increment: 1 }, fornecedorCnpj: fornecedorCnpj ?? undefined, codigoFornecedor: codigoFornecedor ?? undefined },
  });
}

/** Publica os produtos atualizados para o PDV. Nunca derruba a request se o bus falhar. */
async function publicarProdutosBestEffort(produtoIds: string[]) {
  if (produtoIds.length === 0 || process.env['NODE_ENV'] === 'test') return;
  try {
    const { publicarProdutoUpsert, produtoDeItem } = await import('../../eventos/publisher.js');
    const itens = await prisma.itemEstoque.findMany({ where: { id: { in: produtoIds } } });
    for (const i of itens) await publicarProdutoUpsert(produtoDeItem(i));
  } catch {
    /* bus indisponível — o backfill /admin/sync/pdv reconcilia depois */
  }
}

/** Histórico de compras de um fornecedor (total, última, média mensal, produtos). */
export async function historicoFornecedor(fornecedorId: string, empresaId: string) {
  const fornecedor = await prisma.fornecedor.findFirst({ where: { id: fornecedorId, empresaId } });
  if (!fornecedor) throw new CompraError(404, 'Fornecedor não encontrado.');

  const docs = await prisma.documentoCompra.findMany({
    where: { empresaId, fornecedorId, status: 'lancado' },
    orderBy: { dataEmissao: 'desc' },
    include: { itens: { where: { statusVinculo: 'vinculado' }, select: { produtoNomeSnapshot: true } } },
  });

  const totalComprado = docs.reduce((s, d) => s + Number(d.valorTotal ?? 0), 0);
  const ultima = docs[0] ?? null;
  const produtos = Array.from(new Set(docs.flatMap((d) => d.itens.map((i) => i.produtoNomeSnapshot).filter(Boolean) as string[])));

  // média mensal: total / meses distintos com compra (mínimo 1).
  const meses = new Set(docs.map((d) => (d.dataEmissao ?? d.recebidoEm).toISOString().slice(0, 7)));
  const mediaMensal = totalComprado / Math.max(1, meses.size);

  return {
    fornecedor: { id: fornecedor.id, nome: fornecedor.nome, cnpj: fornecedor.cnpj },
    totalComprado,
    totalNotas: docs.length,
    ultimaCompra: ultima ? { data: ultima.dataEmissao, valor: Number(ultima.valorTotal ?? 0), numeroNota: ultima.numeroNota } : null,
    mediaMensal: Math.round(mediaMensal * 100) / 100,
    produtosFornecidos: produtos,
  };
}

export { registrarAprendizado };
