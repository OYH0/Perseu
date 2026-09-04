/**
 * Rotas de Compras (#68 / ADR-016) — o "motor". Escopo por empresa (master/admin/staff).
 * Entrada: XML de NF-e (determinístico) ou manual. PDF/imagem → 501 até a IA entrar.
 */
import type { FastifyPluginAsync, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { extrairChaveNFe, parseChaveNFe } from '@perseu/shared';
import type { JwtPayload } from '../../middleware/auth.js';
import { prisma } from '../../db/prisma.js';
import { uploadSeguro } from '../../lib/upload-seguro.js';
import { extrairDeXml, ExtracaoError, type ExtracaoDocumento } from './extrator.js';
import { buscarXmlPorChave, buscaSefazDisponivel } from './sefaz.service.js';
import { acharChaveNoPdf } from './pdf-chave.js';
import { extrairPorIa, iaDisponivel } from './ia-extrator.js';
import {
  criarDocumento, montarPreviewXml, montarPreview, listarDocumentos, obterDocumento, revincularItem,
  aprovarDocumento, historicoFornecedor, criarProdutoEVincular, rastreabilidadeDocumento, CompraError,
} from './compras.service.js';

/**
 * Resolve a empresa ativa: usa a `empresaId` enviada (query/body) se o usuário tiver
 * acesso a ela — respeitando o seletor de empresa do front —, senão a primeira.
 */
function resolverEmpresa(user: JwtPayload, request: FastifyRequest): string | null {
  if (user.empresaIds.length === 0) return null;
  const q = (request.query ?? {}) as { empresaId?: string };
  const b = (request.body ?? {}) as { empresaId?: string };
  const pedido = q.empresaId || b.empresaId;
  if (pedido && user.empresaIds.includes(pedido)) return pedido;
  return user.empresaIds[0] ?? null;
}

/** Aceita a chave crua, com máscara, ou o conteúdo do QR Code da DANFE. */
const chaveSchema = z.object({ chave: z.string().min(20).max(300), empresaId: z.string().uuid().optional() });

function tratar(e: unknown, reply: FastifyReply): void {
  if (e instanceof CompraError || e instanceof ExtracaoError) {
    reply.code(e.statusCode).send({
      error: e.message,
      code: 'code' in e ? e.code : undefined,
      documentoId: (e as { documentoId?: string }).documentoId,
    });
    return;
  }
  throw e;
}

const xmlSchema = z.object({ xml: z.string().min(40, 'XML vazio ou inválido') });
const manualSchema = z.object({
  fornecedorNome: z.string().min(2).max(120),
  fornecedorCnpj: z.string().max(20).optional().nullable(),
  numeroNota: z.string().max(40).optional().nullable(),
  // Chave conhecida (lida do QR/DANFE) mesmo sem o XML: GRAVAR é o que faz a
  // trava de duplicata funcionar depois, e é o que liga este lançamento manual
  // à mesma nota se o XML aparecer mais tarde.
  chaveNfe: z.string().max(60).optional().nullable(),
  serie: z.string().max(10).optional().nullable(),
  dataEmissao: z.string().datetime().optional().nullable(),
  condicaoPagamento: z.string().max(60).optional().nullable(),
  itens: z.array(z.object({
    descricaoNota: z.string().min(1).max(200),
    codigoFornecedor: z.string().max(60).optional().nullable(),
    gtin: z.string().max(14).optional().nullable(),
    quantidade: z.number().positive(),
    unidade: z.string().max(10).optional().nullable(),
    valorUnitario: z.number().min(0),
  })).min(1, 'Informe ao menos um item'),
});
const revincularSchema = z.object({
  produtoId: z.string().uuid().optional().nullable(),
  statusVinculo: z.enum(['vinculado', 'ignorado', 'novo', 'pendente']).optional(),
});
const criarProdutoSchema = z.object({
  nome: z.string().min(1).max(200),
  tipoEstoque: z.string().min(1).max(60),
  categoria: z.string().min(1).max(60),
  custoUnitario: z.number().min(0),
  unidadeMedida: z.string().max(10).optional().nullable(),
  quantidadeMinima: z.number().min(0).optional(),
  marca: z.string().max(80).optional().nullable(),
  gtin: z.string().max(14).optional().nullable(),
  sku: z.string().max(60).optional().nullable(),
  precoVenda: z.number().min(0).optional().nullable(),
});

const SEM_EMPRESA = 'Usuário sem empresa ativa.';

/**
 * Identifica uma nota a partir da chave: o que os 44 dígitos revelam, a trava de
 * duplicata e — se a busca estiver ligada — o XML oficial já analisado.
 *
 * Usada pela chave digitada/QR e pelo PDF (que só descobre a chave por um caminho
 * diferente). Uma função só para os dois: o que o usuário vê não pode depender de
 * como a chave chegou.
 */
async function identificarPorChave(empresaId: string, chave: string) {
  const dados = parseChaveNFe(chave)!;
  const existente = await prisma.documentoCompra.findFirst({
    where: { empresaId, chaveNfe: chave },
    select: { id: true, status: true },
  });

  const identificacao = {
    chave,
    uf: dados.uf,
    emitenteCnpj: dados.cnpjEmitente,
    emitenteCnpjFormatado: dados.cnpjFormatado,
    modelo: dados.modelo,
    serie: String(Number(dados.serie)),
    numero: String(dados.numeroInt),
    competencia: `${String(dados.mes).padStart(2, '0')}/${dados.ano}`,
  };

  if (existente) {
    return { identificacao, jaImportado: true, documentoExistenteId: existente.id, preview: null, buscaIndisponivel: null };
  }

  const busca = await buscarXmlPorChave(empresaId, chave);
  if (!busca.ok) {
    return { identificacao, jaImportado: false, documentoExistenteId: null, preview: null, buscaIndisponivel: busca.motivo };
  }
  return {
    identificacao,
    jaImportado: false,
    documentoExistenteId: null,
    preview: await montarPreviewXml(empresaId, busca.xml),
    xml: busca.xml,
    buscaIndisponivel: null,
  };
}

/**
 * Lê o documento por IA e devolve o mesmo envelope da chave, para a tela não
 * precisar saber de onde veio. Os avisos de confiança entram JUNTO com os avisos
 * do preview: quem confere vê tudo num lugar só.
 */
async function lerPorIa(empresaId: string, arquivo: Buffer, mime: string) {
  const { extracao, avisos } = await extrairPorIa(arquivo, mime);
  const preview = await montarPreview(empresaId, extracao);
  return {
    identificacao: null,
    jaImportado: false,
    documentoExistenteId: null,
    preview: { ...preview, avisos: [...avisos, ...preview.avisos] },
    extracao,
    origem: 'ia' as const,
    buscaIndisponivel: null,
  };
}

const comprasRoutes: FastifyPluginAsync = async (app) => {
  // GET /compras/documentos?status=
  app.get('/documentos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { status } = request.query as { status?: string };
    return reply.send({ documentos: await listarDocumentos(empresaId, status) });
  });

  // GET /compras/documentos/:id
  app.get('/documentos/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    try { return reply.send(await obterDocumento(id, empresaId)); }
    catch (e) { return tratar(e, reply); }
  });

  // GET /compras/documentos/:id/rastreabilidade — Documento Único de Origem (o que ele gerou).
  app.get('/documentos/:id/rastreabilidade', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    try { return reply.send(await rastreabilidadeDocumento(id, empresaId)); }
    catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/xml-preview — extrai e ANALISA o XML, SEM gravar nada.
  // Alimenta a tela de conferência: o usuário confirma antes de qualquer escrita.
  app.post('/documentos/xml-preview', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { xml } = xmlSchema.parse(request.body);
    try {
      return reply.send(await montarPreviewXml(empresaId, xml));
    } catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/chave-preview — entrada por CHAVE de acesso (ADR-016).
  //
  // A chave está impressa em toda DANFE e dentro do QR Code, então ela é o caminho
  // mais barato entre "o fornecedor me mandou um papel/PDF" e o XML oficial: nada
  // de OCR para adivinhar valores — lê-se a chave e busca-se o documento na fonte.
  app.post('/documentos/chave-preview', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { chave: entrada } = chaveSchema.parse(request.body);

    const chave = extrairChaveNFe(entrada);
    if (!chave) {
      return reply.code(422).send({
        error: 'Chave de acesso inválida. Confira os 44 dígitos impressos na DANFE (ou aponte a câmera para o QR Code).',
        code: 'chave_invalida',
      });
    }
    if (parseChaveNFe(chave)!.modelo === 'NFC-e') {
      return reply.code(422).send({
        error: 'Esta chave é de NFC-e (cupom do consumidor), não de NF-e de compra.',
        code: 'modelo_invalido',
      });
    }
    try {
      return reply.send(await identificarPorChave(empresaId, chave));
    } catch (e) { return tratar(e, reply); }
  });

  // GET /compras/capacidades — o que esta empresa consegue fazer hoje. A UI usa
  // para não oferecer um caminho que vai falhar (ex.: prometer busca na SEFAZ sem
  // certificado configurado).
  app.get('/capacidades', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    return reply.send({ xml: true, chave: true, buscaSefaz: buscaSefazDisponivel(empresaId), ocr: iaDisponivel() });
  });

  // POST /compras/documentos/xml — CONFIRMA: extrai e grava (após o preview).
  app.post('/documentos/xml', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { xml } = xmlSchema.parse(request.body);
    try {
      const ex = extrairDeXml(xml);
      const doc = await criarDocumento(empresaId, ex);
      return reply.code(201).send(doc);
    } catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/manual — cadastro manual (sem XML).
  app.post('/documentos/manual', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const input = manualSchema.parse(request.body);
    // Se veio chave, ela tem de ser válida — senão a trava de duplicata passaria a
    // comparar lixo, e um erro de digitação viraria uma nota "diferente".
    const chaveNormalizada = input.chaveNfe ? extrairChaveNFe(input.chaveNfe) : null;
    if (input.chaveNfe && !chaveNormalizada) {
      return reply.code(422).send({ error: 'Chave de acesso inválida.', code: 'chave_invalida' });
    }
    const ex: ExtracaoDocumento = {
      origem: 'manual',
      fornecedorNome: input.fornecedorNome,
      fornecedorCnpj: input.fornecedorCnpj ?? null,
      numeroNota: input.numeroNota ?? null,
      chaveNfe: chaveNormalizada,
      serie: input.serie ?? null,
      dataEmissao: input.dataEmissao ? new Date(input.dataEmissao) : null,
      valorTotal: input.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0),
      valorBruto: input.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0),
      desconto: null, // cadastro manual não tem desconto por item (por ora)
      frete: 0,
      outras: 0,
      condicaoPagamento: input.condicaoPagamento ?? null,
      parcelas: [],
      derivadoDeCupom: false,
      itens: input.itens.map((i) => ({
        descricaoNota: i.descricaoNota, codigoFornecedor: i.codigoFornecedor ?? null,
        gtin: i.gtin ?? null, ncm: null,
        quantidade: i.quantidade, unidade: i.unidade ?? null,
        valorUnitario: i.valorUnitario, valorTotal: i.quantidade * i.valorUnitario,
        desconto: 0, valorLiquido: i.quantidade * i.valorUnitario,
      })),
      bruto: null,
    };
    try {
      const doc = await criarDocumento(empresaId, ex);
      return reply.code(201).send(doc);
    } catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/upload — PDF (ADR-016 fase 3).
  //
  // Não usa OCR: a DANFE impressa traz a chave na CAMADA DE TEXTO do PDF, então
  // basta descomprimir os content streams e procurar 44 dígitos que fechem o DV.
  // Achou → mesmo caminho da chave digitada. Não achou (PDF que é só imagem, ou
  // fonte sem codificação legível) → diz isso com clareza, e o usuário digita a
  // chave ou cadastra manualmente. Nunca fica pior que antes desta rota existir.
  app.post('/documentos/upload', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });

    const arquivo = await request.file();
    if (!arquivo) return reply.code(400).send({ error: 'Envie um arquivo PDF.', code: 'sem_arquivo' });

    const buf = await arquivo.toBuffer();
    if (buf.subarray(0, 5).toString('latin1') !== '%PDF-') {
      return reply.code(422).send({ error: 'O arquivo não é um PDF.', code: 'nao_e_pdf' });
    }

    const chave = acharChaveNoPdf(buf);
    if (chave) return reply.send(await identificarPorChave(empresaId, chave));

    // Sem chave: é NFS-e, scan ou foto. Só aqui a IA entra — depois de esgotar o
    // que é determinístico e de graça (ADR-016).
    if (!iaDisponivel()) {
      return reply.code(422).send({
        error:
          'Não foi possível ler a chave de acesso neste PDF — ele pode ser uma imagem escaneada ' +
          'ou usar fonte sem texto legível. Digite a chave impressa na DANFE ou cadastre manualmente.',
        code: 'chave_nao_encontrada',
      });
    }
    try {
      return reply.send(await lerPorIa(empresaId, buf, 'application/pdf'));
    } catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/foto — imagem (NFS-e fotografada, print, scan).
  //
  // Imagem não tem camada de texto: aqui a IA é o único caminho. A saída é a MESMA
  // `ExtracaoDocumento` do XML, então cai na mesma conferência, com o mesmo matching
  // e a mesma aprovação — não existe atalho para o dado entrar sem passar por olho
  // humano (ADR-016/007).
  app.post('/documentos/foto', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });

    const arquivo = await request.file();
    if (!arquivo) return reply.code(400).send({ error: 'Envie uma imagem.', code: 'sem_arquivo' });

    // Era a única rota de upload sem conferência de conteúdo: /documentos/upload valida
    // magic bytes de PDF, e logo e foto de produto passam por uploadSeguro. `accept` no
    // front é só filtro do seletor de arquivo — cai com drag-and-drop ou DevTools.
    const buf = await arquivo.toBuffer();
    if (!uploadSeguro(buf, arquivo.mimetype)) {
      return reply.code(422).send({ error: 'Arquivo inválido: envie PNG, JPEG ou WEBP.', code: 'arquivo_invalido' });
    }

    try {
      return reply.send(await lerPorIa(empresaId, buf, arquivo.mimetype));
    } catch (e) { return tratar(e, reply); }
  });

  // PATCH /compras/itens/:id — vincular/ignorar/marcar como novo.
  app.patch('/itens/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    const input = revincularSchema.parse(request.body);
    try { return reply.send(await revincularItem(id, empresaId, input)); }
    catch (e) { return tratar(e, reply); }
  });

  // POST /compras/itens/:id/criar-produto — cria o produto da nota e vincula na hora.
  app.post('/itens/:id/criar-produto', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const empresaId = resolverEmpresa(user, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    const input = criarProdutoSchema.parse(request.body);
    try { return reply.send(await criarProdutoEVincular(id, empresaId, input, { id: user.sub, email: user.email })); }
    catch (e) { return tratar(e, reply); }
  });

  // POST /compras/documentos/:id/aprovar — dispara a cascata.
  app.post('/documentos/:id/aprovar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const empresaId = resolverEmpresa(user, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    try {
      const doc = await aprovarDocumento(id, empresaId, { id: user.sub, email: user.email }, request);
      return reply.send(doc);
    } catch (e) { return tratar(e, reply); }
  });

  // DELETE /compras/documentos/:id — descarta um documento ainda não lançado.
  app.delete('/documentos/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    const doc = await prisma.documentoCompra.findFirst({ where: { id, empresaId } });
    if (!doc) return reply.code(404).send({ error: 'Documento não encontrado.' });
    if (doc.status === 'lancado') return reply.code(400).send({ error: 'Documento já lançado não pode ser descartado.', code: 'ja_lancado' });
    // O schema já prevê o status `descartado`, mas a rota fazia DELETE físico — levando
    // junto os ItemDocumentoCompra e a extracaoBruta, e apagando o rastro de "esta NF
    // chegou e foi rejeitada". Não há efeito financeiro pré-aprovação, mas o histórico
    // de documentos recusados é justamente o que se quer auditar depois (ADR-007).
    await prisma.documentoCompra.update({ where: { id }, data: { status: 'descartado' } });
    return reply.send({ ok: true });
  });

  // GET /compras/fornecedores/:id/historico
  app.get('/fornecedores/:id/historico', { onRequest: [app.authenticate] }, async (request, reply) => {
    const empresaId = resolverEmpresa(request.user as JwtPayload, request);
    if (!empresaId) return reply.code(400).send({ error: SEM_EMPRESA });
    const { id } = request.params as { id: string };
    try { return reply.send(await historicoFornecedor(id, empresaId)); }
    catch (e) { return tratar(e, reply); }
  });
};

export default comprasRoutes;
