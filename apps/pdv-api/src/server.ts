/**
 * PDV-API — produto independente. App, deploy, porta e BANCO próprios.
 * Comunica com o CRM apenas por eventos (BullMQ), nunca acessando suas tabelas.
 */
import Fastify from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import { z } from 'zod';
import { prisma } from './db/prisma.js';
import { criarClientePdv, clienteComHistorico } from './modules/clientes/clientes.service.js';
import { startConsumidorCrm } from './eventos/consumer.js';
import { startOutboxWorker } from './eventos/outbox.js';
import { registerAuth, autorizadoNaEmpresa, escopoLoja } from './auth/auth.js';
import authRoutes from './auth/auth.routes.js';
import vendasRoutes from './modules/vendas/vendas.routes.js';
import caixaRoutes from './modules/caixa/caixa.routes.js';
import impressorasRoutes from './modules/impressao/impressoras.routes.js';
import { conexaoRedis } from './eventos/conexao-redis.js';
import { fotoDoProduto } from './modules/produtos/imagem.service.js';

const novoClienteSchema = z.object({
  empresaId: z.string().uuid(),
  nome: z.string().min(2).max(120),
  documento: z.string().max(20).nullish(),
  telefone: z.string().max(30).nullish(),
  email: z.string().email().max(120).nullish().or(z.literal('')),
  nascimento: z.string().nullish(),
  observacoes: z.string().max(500).nullish(),
});

export async function buildServer() {
  const app = Fastify({ logger: { level: process.env['NODE_ENV'] === 'test' ? 'silent' : 'info' } });
  await app.register(cors, { origin: true });
  // Rate-limit opt-in por rota (login). Desligado em testes p/ não interferir.
  if (process.env['NODE_ENV'] !== 'test') await app.register(rateLimit, { global: false });
  await registerAuth(app);

  app.get('/health', async () => {
    let db = 'down';
    try { await prisma.$queryRaw`SELECT 1`; db = 'ok'; } catch { /* db down */ }
    return { status: 'ok', service: 'pdv-api', db, timestamp: new Date().toISOString() };
  });

  // #63: liveness/readiness — o PDV é offline-first, então Redis fora NÃO derruba o
  // ready (vendas continuam; o outbox drena depois). Só o banco local é vital.
  app.get('/health/live', async () => ({ status: 'ok' }));
  app.get('/health/ready', async (_req, reply) => {
    const deps: Record<string, 'ok' | 'down'> = { postgres: 'down', redis: 'down' };
    try { await prisma.$queryRaw`SELECT 1`; deps['postgres'] = 'ok'; } catch { /* down */ }
    try {
      const { Queue } = await import('bullmq');
      const q = new Queue('health-ping', { connection: conexaoRedis() });
      await q.client.then((c) => (c as unknown as { ping: () => Promise<string> }).ping());
      await q.close();
      deps['redis'] = 'ok';
    } catch { /* down */ }
    const pronto = deps['postgres'] === 'ok';
    return reply.code(pronto ? 200 : 503).send({ status: pronto ? 'ok' : 'degraded', deps });
  });

  await app.register(authRoutes, { prefix: '/auth' });

  // Catálogo local (réplica sincronizada do CRM) — o PDV vende a partir daqui. Exige login + loja autorizada.
  /**
   * Foto do produto, servida pelo PRÓPRIO pdv-api a partir dos bytes locais.
   * É o que faz a imagem existir com o caixa offline — e o que dispensa o front
   * de conhecer o endereço do CRM.
   *
   * SEM `authenticate`, e isso é decisão, não esquecimento: a tag `<img>` do
   * navegador NÃO envia o header Authorization, então a rota autenticada daria
   * 401 em toda foto. As alternativas seriam token na query (que vaza em log de
   * acesso) ou baixar cada imagem por fetch e virar blob (mais memória e código
   * para o mesmo resultado visual).
   *
   * O que se expõe é uma foto de produto — imagem de catálogo público ou tirada
   * pela própria loja — atrás de um id UUID, não enumerável. Sem preço, sem
   * estoque, sem nada de cliente. O risco é proporcional ao dado.
   */
  app.get('/produtos/:id/imagem', async (request, reply) => {
    const { id } = request.params as { id: string };
    const foto = await fotoDoProduto(id);
    if (!foto) return reply.code(404).send({ error: 'Sem foto' });
    // Cache longo: o caminho muda quando a foto muda (carimbo de tempo no CRM),
    // então guardar por bastante tempo é seguro e poupa o banco do caixa.
    return reply
      .header('content-type', foto.imagemTipo)
      .header('cache-control', 'private, max-age=86400')
      .send(Buffer.from(foto.imagem));
  });

  app.get('/produtos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, busca } = request.query as { empresaId?: string; busca?: string };
    if (empresaId && !autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada para este operador.' });
    const itens = await prisma.produtoPdv.findMany({
      where: {
        ativo: true,
        empresaId: escopoLoja(request, empresaId),
        ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
      },
      orderBy: { nome: 'asc' },
      take: 500,
      // `imagem` sai do SELECT: são ~25KB por produto e 500 produtos por
      // resposta. Trazer os bytes só para saber se existem seria 12MB de JSON.
      select: {
        id: true, empresaId: true, nome: true, categoria: true, codigo: true,
        precoVenda: true, estoqueDisponivel: true, tipoEstoque: true,
        imagemTipo: true,
      },
    });
    return {
      data: itens.map((i) => ({
        id: i.id,
        empresaId: i.empresaId,
        nome: i.nome,
        categoria: i.categoria,
        codigo: i.codigo,
        precoVenda: Number(i.precoVenda),
        estoqueDisponivel: Number(i.estoqueDisponivel),
        tipoEstoque: i.tipoEstoque,
        // Booleano, não a URL do CRM: o front pede a foto ao PRÓPRIO pdv-api
        // (rota abaixo), que a tem em bytes. Assim funciona offline e o front
        // não precisa saber o endereço do CRM.
        temFoto: i.imagemTipo != null,
      })),
      total: itens.length,
    };
  });

  // Status de sincronização (offline-first): quantos eventos aguardam envio ao CRM.
  // Era a única rota de dados do server.ts sem `authenticate` (a exceção deliberada é
  // /produtos/:id/imagem). Expunha a contagem global de eventos pendentes — sinal de
  // operação/sincronia — a qualquer um que alcançasse a API.
  app.get('/sync/status', { onRequest: [app.authenticate] }, async () => {
    const pendentes = await prisma.eventoOutbox.count({ where: { enviadoEm: null } });
    // `tentativas`/`ultimoErro` já existiam na tabela e ninguém lia: uma linha travada
    // ficava invisível enquanto o painel dizia "tudo sincronizado".
    const comFalha = await prisma.eventoOutbox.count({ where: { enviadoEm: null, tentativas: { gt: 0 } } });
    return { pendentes, comFalha, em: new Date().toISOString() };
  });

  // Clientes (réplica do CRM) — busca por nome ou documento, p/ vincular na venda.
  app.get('/clientes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, busca } = request.query as { empresaId?: string; busca?: string };
    if (empresaId && !autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const itens = await prisma.clientePdv.findMany({
      where: {
        empresaId: escopoLoja(request, empresaId),
        ...(busca && busca.length >= 2 && {
          OR: [
            { nome: { contains: busca, mode: 'insensitive' as const } },
            { documento: { contains: busca.replace(/\D/g, '') || busca } }, // CPF: compara dígitos
            { telefone: { contains: busca.replace(/\D/g, '') || busca } },  // operador costuma buscar por telefone
          ],
        }),
      },
      orderBy: { nome: 'asc' },
      take: 50,
    });
    return { data: itens.map((c) => ({ id: c.id, nome: c.nome, telefone: c.telefone, documento: c.documento })) };
  });

  // Cadastro de cliente no ato da venda (CRM concilia por CPF e republica).
  app.post('/clientes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = novoClienteSchema.parse(request.body);
    if (!autorizadoNaEmpresa(request, input.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    return reply.code(201).send(await criarClientePdv(input));
  });

  // Histórico do cliente (métricas + últimas compras) para o atendimento.
  app.get('/clientes/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório.' });
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const c = await clienteComHistorico(empresaId, id);
    if (!c) return reply.code(404).send({ error: 'Cliente não encontrado.' });
    return c;
  });

  // Lojas disponíveis (réplica) — seletor de loja do caixa.
  /**
   * Lojas que o OPERADOR AUTENTICADO pode operar.
   *
   * Estava sem autenticação nenhuma e devolvia TODAS as empresas de TODOS os
   * tenants — nome, grupo e contagem de produtos — para quem alcançasse a API.
   * Inteligência competitiva vazando entre clientes, sem login. Corrigido em
   * 2026-09-01; ver ADR-019, que é a mesma classe de falha do CRM: id/listagem
   * não é autorização, escopo vem do TOKEN.
   */
  app.get('/lojas', { onRequest: [app.authenticate] }, async (request) => {
    const permitidas = (request.user?.empresas ?? []).map((e) => e.id);
    if (permitidas.length === 0) return { data: [] };

    const [empresas, contagem] = await Promise.all([
      prisma.empresaPdv.findMany({ where: { id: { in: permitidas } }, orderBy: { nome: 'asc' } }),
      prisma.produtoPdv.groupBy({ by: ['empresaId'], where: { ativo: true, empresaId: { in: permitidas } }, _count: { _all: true } }),
    ]);
    const porEmpresa = new Map(contagem.map((c) => [c.empresaId, c._count._all]));
    return {
      data: empresas.map((e) => ({ id: e.id, nome: e.nome, grupoNome: e.grupoNome, produtos: porEmpresa.get(e.id) ?? 0 })),
    };
  });

  await app.register(vendasRoutes, { prefix: '/vendas' });
  await app.register(caixaRoutes, { prefix: '/caixa' });
  await app.register(impressorasRoutes, { prefix: '/impressoras' });

  return app;
}

export async function start() {
  const port = parseInt(process.env['PORT'] ?? '3002');
  // HOST configurável: no servidor da loja precisa aceitar a rede (0.0.0.0), mas
  // embarcado no PerseuPDV Desktop escuta só em 127.0.0.1 — o banco do caixa não
  // fica exposto à rede da loja (ADR-020).
  const host = process.env['HOST'] ?? '0.0.0.0';
  const app = await buildServer();
  await app.listen({ port, host });
  app.log.info(`PDV-API rodando em http://${host}:${port}`);
  // Barramento de eventos.
  try {
    /**
     * CONSUMIR o barramento é OPT-IN quando esta instância tem banco próprio.
     *
     * `FILA_CRM_PARA_PDV` é fila de TRABALHO do BullMQ, não pub/sub: cada evento
     * é entregue a UM consumidor. Com duas instâncias de PDV ligadas ao mesmo
     * Redis — o servidor da loja e um PerseuPDV Desktop em modo local, por
     * exemplo — os eventos se DIVIDEM entre elas em vez de chegarem às duas.
     * Cada banco fica com metade do catálogo, sem erro nenhum aparecer.
     *
     * Não é hipótese: aconteceu duas vezes durante o desenvolvimento, e das duas
     * o sintoma foi "o produto não atualizou" — nada apontando para a causa.
     *
     * Por isso, em modo SQLite (desktop local) o consumidor só liga com
     * `PDV_CONSUMIR_BUS=1`, escolha explícita de quem sabe que essa instância é
     * a única na fila. Fan-out de verdade para várias instâncias exige uma fila
     * por consumidor, e isso é decisão de arquitetura ainda em aberto (ADR-002).
     */
    const bancoProprio = process.env['PDV_BANCO'] === 'sqlite';
    if (!bancoProprio || process.env['PDV_CONSUMIR_BUS'] === '1') {
      startConsumidorCrm();
    } else {
      app.log.info('[pdv-api] consumidor do CRM desligado (banco local; use PDV_CONSUMIR_BUS=1 para ligar)');
    }
    startOutboxWorker(); // drena vendas/caixa pendentes p/ o CRM (offline-first)
  } catch (e) {
    app.log.error(`[pdv-api] barramento não iniciou: ${(e as Error).message}`);
  }
}

// Sobe o servidor quando executado diretamente (não em testes).
if (process.env['NODE_ENV'] !== 'test') {
  start().catch((e) => {
    console.error('[pdv-api] falha ao iniciar:', e);
    process.exit(1);
  });
}
