import type { FastifyPluginAsync } from 'fastify';
import { itemEstoqueSchema, movimentacaoSchema, transferenciaSchema, ajusteEstoqueSchema } from '@perseu/shared';
import { calcularInfoItem, parseDataLocal } from '@perseu/shared';
import { registrarAuditoria } from '../audit/audit.service.js';
import { prisma } from '../../db/prisma.js';
import { escopoEmpresa, type JwtPayload, podeAcessarEmpresa } from '../../middleware/auth.js';
import { publicarProdutoUpsert, publicarProdutoRemovido, produtoDeItem } from '../../eventos/publisher.js';
import path from 'node:path';
import { writeFile, unlink } from 'node:fs/promises';
import type { FastifyRequest } from 'fastify';
import { UPLOADS_DIR } from '../../plugins/uploads.js';
import { uploadSeguro } from '../../lib/upload-seguro.js';
import { buscarPorGtin, buscarPorNome, baixarImagem } from './imagem-busca.service.js';

/** Sinaliza corrida perdida na baixa atômica (dois pedidos disputando o mesmo saldo). */
class SaldoInsuficienteError extends Error {}

const estoqueRoutes: FastifyPluginAsync = async (app) => {
  // GET /estoque/resumo?empresaId= — totais por tipoEstoque para o overview
  app.get('/resumo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    // Sem empresaId o findUnique abaixo recebia `id: undefined` e estourava 500.
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    // Carrega tipos cadastrados pelo Master (dinâmico) — junta com o grupo da empresa
    const empresa = await prisma.empresa.findUnique({
      where: { id: empresaId },
      select: { grupoId: true },
    });
    const tiposDoGrupo = empresa?.grupoId
      ? await prisma.tipoEstoque.findMany({
          where: { grupoId: empresa.grupoId, ativo: true },
          orderBy: { ordem: 'asc' },
        })
      : [];

    const itens = await prisma.itemEstoque.findMany({
      where: { empresaId, deletedAt: null },
      select: { tipoEstoque: true, quantidadeAtual: true, quantidadeMinima: true },
    });

    // Slugs do banco que de fato têm itens — pode haver slug "órfão" (tipo deletado)
    const slugsComItens = Array.from(new Set(itens.map((i) => i.tipoEstoque)));

    // União: tipos cadastrados + slugs órfãos com itens
    const slugs = Array.from(
      new Set([...tiposDoGrupo.map((t) => t.slug), ...slugsComItens]),
    );

    const resumo = slugs.map((slug) => {
      const tipo = tiposDoGrupo.find((t) => t.slug === slug);
      const items = itens.filter((i) => i.tipoEstoque === slug);
      const baixo = items.filter((i) => Number(i.quantidadeAtual) < Number(i.quantidadeMinima)).length;
      return {
        tipo: slug,
        label: tipo?.nome ?? slug,
        icone: tipo?.icone ?? 'package',
        corHex: tipo?.corHex ?? null,
        total: items.length,
        baixoEstoque: baixo,
        ocupacaoPct: items.length === 0 ? 0 : Math.round(((items.length - baixo) / items.length) * 100),
      };
    });

    return reply.send(resumo);
  });

  /**
   * GET /estoque/itens-mais-movimentados?empresaId=&tipoEstoque= — top 6 por saída
   * nos últimos 7 dias.
   *
   * Era `/carnes-mais-usadas` e filtrava `tipoEstoque: 'camara-fria'` DENTRO do
   * código. O nome já era herança da churrascaria de origem, mas o filtro era pior
   * que o nome: o card vinha VAZIO para todo tenant que não tivesse esse slug — ou
   * seja, para qualquer cliente que não fosse uma churrascaria. Verificado num
   * tenant de eletrônicos: 0 itens, com movimentação existindo.
   *
   * Agora cobre todos os tipos, e `tipoEstoque` vira filtro OPCIONAL de quem quiser
   * recortar — o recorte é escolha de quem consulta, não do produto.
   */
  app.get('/itens-mais-movimentados', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, tipoEstoque } = request.query as { empresaId: string; tipoEstoque?: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const sete = new Date(Date.now() - 7 * 86_400_000);
    const saidas = await prisma.movimentacaoEstoque.groupBy({
      by: ['itemId'],
      where: {
        tipo: 'saida',
        data: { gte: sete },
        item: { empresaId, deletedAt: null, ...(tipoEstoque && { tipoEstoque }) },
      },
      _sum: { quantidade: true },
    });
    const itens = await prisma.itemEstoque.findMany({
      where: { id: { in: saidas.map((s) => s.itemId) } },
      select: { id: true, nome: true },
    });
    const total = saidas.reduce((s, x) => s + Number(x._sum.quantidade ?? 0), 0);
    const sorted = saidas
      .map((s) => ({
        itemId: s.itemId,
        nome: itens.find((i) => i.id === s.itemId)?.nome ?? '?',
        quantidade: Number(s._sum.quantidade ?? 0),
      }))
      .sort((a, b) => b.quantidade - a.quantidade);

    const top6 = sorted.slice(0, 6);
    const outros = sorted.slice(6).reduce((s, x) => s + x.quantidade, 0);
    const fatias = total === 0
      ? []
      : [
          ...top6.map((t) => ({ nome: t.nome, percentual: Math.round((t.quantidade / total) * 100) })),
          ...(outros > 0 ? [{ nome: 'Outros', percentual: Math.round((outros / total) * 100) }] : []),
        ];
    return reply.send(fatias);
  });

  // Alias da rota antiga: o app instalado no celular do usuário continua chamando
  // `/carnes-mais-usadas` até ele atualizar. Remover só depois que a base migrar.
  app.get('/carnes-mais-usadas', { onRequest: [app.authenticate] }, async (request, reply) => {
    const q = request.query as Record<string, string>;
    const url = `/estoque/itens-mais-movimentados?${new URLSearchParams(q).toString()}`;
    return app.inject({ method: 'GET', url, headers: { authorization: request.headers.authorization ?? '' } })
      .then((r) => reply.code(r.statusCode).send(r.json()));
  });

  // GET /estoque/kpis?empresaId=
  app.get('/kpis', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const itens = await prisma.itemEstoque.findMany({
      where: { empresaId, deletedAt: null },
    });

    const sete_dias_atras = new Date(Date.now() - 7 * 86_400_000);
    const movs = await prisma.movimentacaoEstoque.count({
      where: {
        item: { empresaId },
        data: { gte: sete_dias_atras },
      },
    });

    const totalItens = itens.length;
    const baixoEstoque = itens.filter((i) => Number(i.quantidadeAtual) < Number(i.quantidadeMinima)).length;
    const valorInventariado = itens.reduce((s, i) => s + Number(i.quantidadeAtual) * Number(i.custoUnitario), 0);
    const estoques = new Set(itens.map((i) => i.tipoEstoque)).size;

    return reply.send({
      totalItens,
      quantidadeEstoques: estoques,
      baixoEstoque,
      movimentacoes7d: movs,
      valorInventariado: Math.round(valorInventariado * 100) / 100,
    });
  });

  // GET /estoque/itens?empresaId=&tipoEstoque=&status=&busca=&unidadeId=&page=&pageSize=
  app.get('/itens', { onRequest: [app.authenticate] }, async (request, reply) => {
    const user = request.user as JwtPayload;
    const { empresaId, tipoEstoque, status, busca, unidadeId, page = '1', pageSize = '50' } =
      request.query as Record<string, string>;

    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const p = parseInt(page), ps = parseInt(pageSize);
    const where: NonNullable<Parameters<typeof prisma.itemEstoque.findMany>[0]>['where'] = {
      deletedAt: null,
      // P0 multiempresa: nunca lista todas as empresas quando empresaId vem vazio.
      empresaId: escopoEmpresa(user, empresaId),
      ...(tipoEstoque && { tipoEstoque }),
      ...(unidadeId && { unidadeId }),
      ...(busca && busca.length >= 2 && { nome: { contains: busca, mode: 'insensitive' as const } }),
    };

    const [total, itens] = await Promise.all([
      prisma.itemEstoque.count({ where }),
      prisma.itemEstoque.findMany({
        where,
        orderBy: [{ quantidadeAtual: 'asc' }, { nome: 'asc' }],
        skip: (p - 1) * ps,
        take: ps,
        include: { unidade: { select: { codigo: true } } },
      }),
    ]);

    const data = itens
      .map((i) => {
        const qtd = Number(i.quantidadeAtual);
        const min = Number(i.quantidadeMinima);
        const { status: itemStatus, percentual, cor } = calcularInfoItem(qtd, min);
        return { ...i, quantidadeAtual: qtd, quantidadeMinima: min, custoUnitario: Number(i.custoUnitario), precoVenda: i.precoVenda != null ? Number(i.precoVenda) : null, status: itemStatus, percentualBarra: percentual, corBarra: cor };
      })
      .filter((i) => !status || status === 'Todos' || i.status === status)
      .sort((a, b) => (a.status === 'Baixo' ? -1 : 1) - (b.status === 'Baixo' ? -1 : 1));

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // POST /estoque/itens
  app.post('/itens', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = itemEstoqueSchema.parse(request.body);
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, input.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const item = await prisma.itemEstoque.create({
      data: {
        ...input,
        ...(input.dataValidade && { dataValidade: parseDataLocal(input.dataValidade) }),
      },
    });
    void publicarProdutoUpsert(produtoDeItem(item)); // sincroniza catálogo com o PDV
    return reply.code(201).send(item);
  });

  // PUT /estoque/itens/:id
  app.put('/itens/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
        // ADR-009: `empresaId` é IMUTÁVEL no update. Os schemas aceitam o campo (o POST
    // precisa dele) e o `...input` derramava no Prisma, que reatribui o escalar — um
    // master movia despesa/cliente/item para a empresa de OUTRO tenant com status 200.
    // Mesmo padrão que oportunidades.routes.ts já aplicava.
    const { empresaId: _imutavel, ...input } = itemEstoqueSchema.partial().parse(request.body);
    void _imutavel;
    const item = await prisma.itemEstoque.findUnique({ where: { id } });
    if (!item || item.deletedAt) return reply.code(404).send({ error: 'Item não encontrado' });
    const user = request.user as JwtPayload;
    if (!podeAcessarEmpresa(user, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    // `quantidadeAtual` NÃO se edita por aqui: saldo é derivado do ledger e baixa manual
    // passa por POST /estoque/ajustes, que nasce `pendente` e exige aprovação. Pelo PUT
    // o saldo mudava na hora, sem MovimentacaoEstoque, sem auditoria e sem papel — o
    // extrato do item não mostrava nada e a soma do ledger divergia do campo (ADR-007).
    // (O formulário do CRM já não envia este campo na edição, só na criação.)
    if (input.quantidadeAtual !== undefined && Number(input.quantidadeAtual) !== Number(item.quantidadeAtual)) {
      return reply.code(400).send({
        error: 'Saldo não se edita direto: registre um ajuste em /estoque/ajustes.',
        code: 'saldo_via_ajuste',
      });
    }
    const { quantidadeAtual: _saldo, ...campos } = input;
    void _saldo;

    const updated = await prisma.itemEstoque.update({
      where: { id },
      data: { ...campos, ...(input.dataValidade && { dataValidade: parseDataLocal(input.dataValidade) }) },
    });
    // O PUT não registrava auditoria nenhuma — e ele altera custo unitário, que é a base
    // do CMV de toda venda futura do item.
    await registrarAuditoria({
      req: request, acao: 'update', modulo: 'estoque', entidadeId: id, empresaId: item.empresaId,
      descricao: `Editou item de estoque "${updated.nome}"`, antes: item, depois: updated,
    });
    void publicarProdutoUpsert(produtoDeItem(updated)); // sincroniza preço/dados com o PDV
    return reply.send(updated);
  });

  // DELETE /estoque/itens/:id
  app.delete('/itens/:id', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel === 'staff') return reply.code(403).send({ error: 'Ação requer papel Admin ou Master' });
    const item = await prisma.itemEstoque.findUnique({ where: { id } });
    if (!item || item.deletedAt) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(user, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    await prisma.itemEstoque.update({ where: { id }, data: { deletedAt: new Date() } });
    void publicarProdutoRemovido(id, item.empresaId); // remove do catálogo do PDV
    return reply.send({ ok: true });
  });

  // POST /estoque/movimentacoes — entrada ou saída
  app.post('/movimentacoes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = movimentacaoSchema.parse(request.body);
    const item = await prisma.itemEstoque.findUnique({ where: { id: input.itemId } });
    if (!item || item.deletedAt) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const novaQtd = input.tipo === 'entrada'
      ? Number(item.quantidadeAtual) + input.quantidade
      : Number(item.quantidadeAtual) - input.quantidade;

    if (novaQtd < 0) {
      return reply.code(400).send({ error: 'Quantidade insuficiente em estoque' });
    }

    // O saldo é aplicado de forma ATÔMICA (increment/decrement), com guarda condicional
    // na própria escrita. Antes era `novaQtd` calculado em JS e gravado como absoluto:
    // duas saídas simultâneas de um saldo de 5 liam ambas 5, ambas passavam na checagem
    // e ambas commitavam — campo em 0 com duas saídas de 5 no ledger (soma −5).
    // O mesmo arquivo já usa a forma atômica em outros pontos.
    const mov = await prisma.$transaction(async (trx) => {
      if (input.tipo === 'saida') {
        const aplicado = await trx.itemEstoque.updateMany({
          where: { id: input.itemId, quantidadeAtual: { gte: input.quantidade } },
          data: { quantidadeAtual: { decrement: input.quantidade } },
        });
        if (aplicado.count === 0) throw new SaldoInsuficienteError();
      } else {
        await trx.itemEstoque.update({
          where: { id: input.itemId },
          data: { quantidadeAtual: { increment: input.quantidade } },
        });
      }
      return trx.movimentacaoEstoque.create({
        data: {
          itemId: input.itemId,
          tipo: input.tipo,
          quantidade: input.quantidade,
          data: parseDataLocal(input.data),
          responsavel: input.responsavel,
          observacao: input.observacao,
        },
      });
    }).catch((e: unknown) => {
      if (e instanceof SaldoInsuficienteError) return null;
      throw e;
    });
    if (mov === null) return reply.code(400).send({ error: 'Quantidade insuficiente em estoque' });

    void publicarProdutoUpsert(produtoDeItem({ ...item, quantidadeAtual: novaQtd })); // estoque atualizado → PDV
    return reply.code(201).send(mov);
  });

  // POST /estoque/transferencias — transação atômica ACID
  app.post('/transferencias', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = transferenciaSchema.parse(request.body);
    const item = await prisma.itemEstoque.findUnique({ where: { id: input.itemId } });
    if (!item || item.deletedAt) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    if (Number(item.quantidadeAtual) < input.quantidade) {
      return reply.code(400).send({ error: 'Quantidade insuficiente para transferência' });
    }

    const transferencia = await prisma.$transaction(async (trx) => {
      const transfer = await trx.transferencia.create({
        data: {
          itemId: input.itemId,
          quantidade: input.quantidade,
          origemUnidadeId: input.origemUnidadeId,
          destinoUnidadeId: input.destinoUnidadeId,
        },
      });

      await trx.movimentacaoEstoque.createMany({
        data: [
          {
            itemId: input.itemId,
            tipo: 'saida',
            quantidade: input.quantidade,
            responsavel: 'transferencia',
            transferenciaId: transfer.id,
          },
          {
            itemId: input.itemId,
            tipo: 'entrada',
            quantidade: input.quantidade,
            responsavel: 'transferencia',
            transferenciaId: transfer.id,
          },
        ],
      });

      await trx.itemEstoque.update({
        where: { id: input.itemId },
        data: { quantidadeAtual: { decrement: input.quantidade } },
      });

      return transfer;
    });

    return reply.code(201).send(transferencia);
  });

  // GET /estoque/itens/:id/historico
  app.get('/itens/:id/historico', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { page = '1', pageSize = '20' } = request.query as Record<string, string>;
    const p = parseInt(page), ps = parseInt(pageSize);

    const item = await prisma.itemEstoque.findUnique({ where: { id }, select: { empresaId: true } });
    if (!item) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const [total, data] = await Promise.all([
      prisma.movimentacaoEstoque.count({ where: { itemId: id } }),
      prisma.movimentacaoEstoque.findMany({
        where: { itemId: id },
        orderBy: { data: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
      }),
    ]);

    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  // GET /estoque/itens/qr/:codigo
  app.get('/itens/qr/:codigo', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { codigo } = request.params as { codigo: string };
    const item = await prisma.itemEstoque.findUnique({ where: { codigoQr: codigo } });
    // Item de outro tenant responde como inexistente — não confirma que o QR existe.
    if (!item || item.deletedAt || !podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(404).send({ error: 'Item não encontrado', podeCadastrar: true });
    }
    return reply.send(item);
  });

  // ─── CÂMARA REFRIGERADA / DESCONGELAMENTO ───────────────────────────────

  // GET /estoque/descongelamento?empresaId=
  app.get('/descongelamento', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.query as { empresaId: string };
    const user = request.user as JwtPayload;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const data = await prisma.descongelamento.findMany({
      // `empresaId: undefined` some com o filtro no Prisma: sem escopoEmpresa isto
      // devolvia o descongelamento de TODOS os tenants (ADR-019).
      where: { item: { empresaId: escopoEmpresa(user, empresaId) } },
      include: { item: { select: { nome: true } } },
      orderBy: { inicioDescongelamento: 'desc' },
    });
    return reply.send(data);
  });

  // POST /estoque/descongelamento
  app.post('/descongelamento', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { itemId, quantidade, unidadeCodigo } = request.body as { itemId: string; quantidade: number; unidadeCodigo: string };
    const item = await prisma.itemEstoque.findUnique({ where: { id: itemId }, select: { empresaId: true } });
    if (!item) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const d = await prisma.descongelamento.create({
      data: { itemId, quantidade, unidadeCodigo, status: 'Descongelando' },
    });
    return reply.code(201).send(d);
  });

  // PATCH /estoque/descongelamento/:id/pronto
  app.patch('/descongelamento/:id/pronto', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const atual = await prisma.descongelamento.findUnique({ where: { id }, select: { item: { select: { empresaId: true } } } });
    if (!atual) return reply.code(404).send({ error: 'Descongelamento não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, atual.item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const d = await prisma.descongelamento.update({
      where: { id },
      data: { status: 'Pronto', concluidoEm: new Date() },
    });
    return reply.send(d);
  });

  // PATCH /estoque/descongelamento/retirar-prontos
  app.patch('/descongelamento/retirar-prontos', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId } = request.body as { empresaId: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }
    const { count } = await prisma.descongelamento.deleteMany({
      where: { status: 'Pronto', item: { empresaId } },
    });
    return reply.send({ removidos: count });
  });

  // ─── GOVERNANÇA: AJUSTES / PERDAS COM APROVAÇÃO ─────────────────────────
  // Regra de ouro: estoque só muda via movimentação APROVADA. Staff solicita
  // (entra como "pendente"); admin/master aprova e só então o saldo é debitado.

  // POST /estoque/ajustes — registrar perda/quebra/consumo/validade/ajuste
  app.post('/ajustes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const input = ajusteEstoqueSchema.parse(request.body);
    const user = request.user as JwtPayload;

    const item = await prisma.itemEstoque.findUnique({ where: { id: input.itemId } });
    if (!item || item.deletedAt) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(user, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    // Admin/master aprova na hora; staff cria pendente (não mexe no saldo).
    const aprovaDireto = user.papel === 'master' || user.papel === 'admin';
    const delta = input.tipo === 'entrada' ? input.quantidade : -input.quantidade;

    if (aprovaDireto && input.tipo === 'saida' && Number(item.quantidadeAtual) < input.quantidade) {
      return reply.code(400).send({ error: 'Quantidade insuficiente em estoque' });
    }

    const mov = await prisma.$transaction(async (trx) => {
      const m = await trx.movimentacaoEstoque.create({
        data: {
          itemId: input.itemId,
          tipo: input.tipo,
          motivo: input.motivo,
          quantidade: input.quantidade,
          custoUnitario: item.custoUnitario,
          responsavel: user.email,
          observacao: input.justificativa,
          referenceType: 'ajuste',
          status: aprovaDireto ? 'aprovada' : 'pendente',
          createdById: user.sub,
          ...(aprovaDireto ? { aprovadoPorId: user.sub, aprovadoEm: new Date() } : {}),
        },
      });
      if (aprovaDireto) {
        await trx.itemEstoque.update({
          where: { id: input.itemId },
          data: { quantidadeAtual: { increment: delta } },
        });
      }
      return m;
    });

    return reply.code(201).send(mov);
  });

  // GET /estoque/ajustes?empresaId=&status=pendente — fila de aprovação
  app.get('/ajustes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { empresaId, status } = request.query as { empresaId?: string; status?: string };
    const user = request.user as JwtPayload;
    if (empresaId && !podeAcessarEmpresa(user, empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const movs = await prisma.movimentacaoEstoque.findMany({
      where: {
        referenceType: 'ajuste',
        ...(status && { status }),
        // P0 multiempresa: escopo obrigatório por empresa do item (mesmo sem empresaId).
        item: { empresaId: escopoEmpresa(user, empresaId) },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        item: { select: { id: true, nome: true, unidadeId: true, quantidadeAtual: true } },
        createdBy: { select: { nome: true, email: true } },
        aprovadoPor: { select: { nome: true } },
      },
    });
    return reply.send(movs);
  });

  // PATCH /estoque/ajustes/:id/aprovar — admin/master homologa e debita
  app.patch('/ajustes/:id/aprovar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && user.papel !== 'admin') {
      return reply.code(403).send({ error: 'Apenas admin ou master podem aprovar ajustes' });
    }

    const mov = await prisma.movimentacaoEstoque.findUnique({ where: { id }, include: { item: true } });
    if (!mov || mov.referenceType !== 'ajuste') return reply.code(404).send({ error: 'Ajuste não encontrado' });
    if (mov.status !== 'pendente') return reply.code(409).send({ error: `Ajuste já está ${mov.status}` });
    if (!podeAcessarEmpresa(user, mov.item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const delta = mov.tipo === 'entrada' ? Number(mov.quantidade) : -Number(mov.quantidade);
    if (mov.tipo === 'saida' && Number(mov.item.quantidadeAtual) < Number(mov.quantidade)) {
      return reply.code(400).send({ error: 'Quantidade insuficiente em estoque para aprovar' });
    }

    const atualizado = await prisma.$transaction(async (trx) => {
      const m = await trx.movimentacaoEstoque.update({
        where: { id },
        data: { status: 'aprovada', aprovadoPorId: user.sub, aprovadoEm: new Date() },
      });
      await trx.itemEstoque.update({
        where: { id: mov.itemId },
        data: { quantidadeAtual: { increment: delta } },
      });
      return m;
    });
    await registrarAuditoria({
      req: request, acao: 'approve', modulo: 'estoque-ajuste', entidadeId: id,
      empresaId: mov.item.empresaId,
      descricao: `Aprovou ${mov.motivo} de ${Number(mov.quantidade)}× "${mov.item.nome}"`,
      antes: { status: 'pendente' }, depois: { status: 'aprovada' },
    });
    return reply.send(atualizado);
  });

  // PATCH /estoque/ajustes/:id/recusar — admin/master rejeita (auditável, não debita)
  app.patch('/ajustes/:id/recusar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { motivoRecusa } = request.body as { motivoRecusa?: string };
    const user = request.user as JwtPayload;
    if (user.papel !== 'master' && user.papel !== 'admin') {
      return reply.code(403).send({ error: 'Apenas admin ou master podem recusar ajustes' });
    }

    const mov = await prisma.movimentacaoEstoque.findUnique({ where: { id }, include: { item: true } });
    if (!mov || mov.referenceType !== 'ajuste') return reply.code(404).send({ error: 'Ajuste não encontrado' });
    if (mov.status !== 'pendente') return reply.code(409).send({ error: `Ajuste já está ${mov.status}` });
    if (!podeAcessarEmpresa(user, mov.item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const atualizado = await prisma.movimentacaoEstoque.update({
      where: { id },
      data: { status: 'recusada', aprovadoPorId: user.sub, aprovadoEm: new Date(), motivoRecusa: motivoRecusa ?? null },
    });
    await registrarAuditoria({
      req: request, acao: 'reject', modulo: 'estoque-ajuste', entidadeId: id,
      empresaId: mov.item.empresaId,
      descricao: `Recusou ${mov.motivo} de ${Number(mov.quantidade)}× "${mov.item.nome}"${motivoRecusa ? ` — ${motivoRecusa}` : ''}`,
      antes: { status: 'pendente' }, depois: { status: 'recusada' },
    });
    return reply.send(atualizado);
  });

  // GET /estoque/itens/:id/extrato — histórico completo de auditoria do item
  app.get('/itens/:id/extrato', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { page = '1', pageSize = '30' } = request.query as Record<string, string>;
    const p = parseInt(page), ps = parseInt(pageSize);

    const item = await prisma.itemEstoque.findUnique({ where: { id }, select: { empresaId: true } });
    if (!item) return reply.code(404).send({ error: 'Item não encontrado' });
    if (!podeAcessarEmpresa(request.user as JwtPayload, item.empresaId)) {
      return reply.code(403).send({ error: 'Acesso não autorizado' });
    }

    const [total, data] = await Promise.all([
      prisma.movimentacaoEstoque.count({ where: { itemId: id } }),
      prisma.movimentacaoEstoque.findMany({
        where: { itemId: id },
        orderBy: { createdAt: 'desc' },
        skip: (p - 1) * ps,
        take: ps,
        include: {
          createdBy: { select: { nome: true, email: true } },
          aprovadoPor: { select: { nome: true } },
        },
      }),
    ]);
    return reply.send({ data, total, page: p, pageSize: ps, totalPages: Math.ceil(total / ps) });
  });

  /* ─── Imagem do produto ─────────────────────────────────────────────────
   * Três caminhos para chegar à MESMA coisa: um arquivo servido por nós.
   * Nunca gravamos URL externa — link de terceiro muda, morre, e não existe
   * quando o caixa está sem internet (o PDV é offline-first, ADR-020).
   */

  /** Item + escopo, para as rotas de imagem não repetirem a verificação. */
  async function itemAutorizado(id: string, user: JwtPayload) {
    const item = await prisma.itemEstoque.findUnique({ where: { id } });
    if (!item || item.deletedAt) return { erro: 404 as const };
    if (!podeAcessarEmpresa(user, item.empresaId)) return { erro: 403 as const };
    return { item };
  }

  /** Grava o arquivo, aponta o item para ele e replica para o PDV. */
  async function salvarImagem(item: { id: string; empresaId: string }, buf: Buffer, mimetype: string, req: FastifyRequest) {
    const ext = mimetype === 'image/jpeg' ? 'jpg' : mimetype.split('/')[1];
    // Nome com carimbo de tempo: o navegador e o PDV cacheiam por URL, então
    // trocar a foto precisa trocar o caminho — senão a antiga fica na tela.
    const nome = `produto-${item.id}-${Date.now()}.${ext}`;
    await writeFile(path.join(UPLOADS_DIR, nome), buf);

    const anterior = await prisma.itemEstoque.findUnique({ where: { id: item.id }, select: { imagemUrl: true } });
    const atualizado = await prisma.itemEstoque.update({
      where: { id: item.id },
      data: { imagemUrl: `/uploads/${nome}`, imagemAutomatica: false },
    });

    // Remove a anterior: sem isso a pasta cresce a cada troca de foto.
    if (anterior?.imagemUrl?.startsWith('/uploads/produto-')) {
      await unlink(path.join(UPLOADS_DIR, anterior.imagemUrl.replace('/uploads/', ''))).catch(() => undefined);
    }

    await publicarProdutoUpsert(produtoDeItem(atualizado));
    await registrarAuditoria({
      req, acao: 'update', modulo: 'estoque', entidadeId: item.id, empresaId: item.empresaId,
      descricao: `Definiu a foto de ${atualizado.nome}`,
    });
    return atualizado.imagemUrl;
  }

  // POST /estoque/itens/:id/imagem — envio manual (arquivo ou foto da câmera)
  app.post('/itens/:id/imagem', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const r = await itemAutorizado(id, request.user as JwtPayload);
    if (r.erro) return reply.code(r.erro).send({ error: r.erro === 404 ? 'Item não encontrado' : 'Acesso não autorizado' });

    const arquivo = await request.file();
    if (!arquivo) return reply.code(400).send({ error: 'Envie um arquivo de imagem.' });

    const aceitos = ['image/png', 'image/jpeg', 'image/webp'];
    if (!aceitos.includes(arquivo.mimetype)) {
      return reply.code(415).send({ error: 'Use PNG, JPG ou WEBP.' });
    }
    const buf = await arquivo.toBuffer();
    // O mimetype vem do cliente e é forjável — os magic bytes decidem.
    if (!uploadSeguro(buf, arquivo.mimetype)) {
      return reply.code(415).send({ error: 'O conteúdo do arquivo não é uma imagem válida.' });
    }

    const url = await salvarImagem(r.item, buf, arquivo.mimetype, request);
    return reply.send({ imagemUrl: url });
  });

  // GET /estoque/itens/:id/imagem/sugestoes?fonte=gtin|nome
  app.get('/itens/:id/imagem/sugestoes', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { fonte } = request.query as { fonte?: string };
    const r = await itemAutorizado(id, request.user as JwtPayload);
    if (r.erro) return reply.code(r.erro).send({ error: r.erro === 404 ? 'Item não encontrado' : 'Acesso não autorizado' });

    if (fonte === 'nome') {
      const res = await buscarPorNome(r.item.nome, r.item.marca);
      return res.ok ? reply.send({ sugestoes: res.sugestoes }) : reply.code(422).send({ error: res.motivo, code: res.code });
    }

    if (!r.item.gtin) {
      return reply.code(422).send({
        error: 'Este item não tem código de barras cadastrado — a busca exata precisa dele.',
        code: 'sem_gtin',
      });
    }
    const res = await buscarPorGtin(r.item.gtin);
    return res.ok ? reply.send({ sugestoes: res.sugestoes }) : reply.code(422).send({ error: res.motivo, code: res.code });
  });

  // POST /estoque/itens/:id/imagem/aplicar — baixa a candidata escolhida
  app.post('/itens/:id/imagem/aplicar', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const { url } = request.body as { url?: string };
    const r = await itemAutorizado(id, request.user as JwtPayload);
    if (r.erro) return reply.code(r.erro).send({ error: r.erro === 404 ? 'Item não encontrado' : 'Acesso não autorizado' });
    if (!url) return reply.code(400).send({ error: 'Informe a URL da imagem escolhida.' });

    const baixada = await baixarImagem(url);
    if (!baixada) return reply.code(422).send({ error: 'Não foi possível baixar essa imagem (formato, tamanho ou origem inválidos).' });

    const salvo = await salvarImagem(r.item, baixada.buf, baixada.mimetype, request);
    return reply.send({ imagemUrl: salvo });
  });

  // DELETE /estoque/itens/:id/imagem
  app.delete('/itens/:id/imagem', { onRequest: [app.authenticate] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const r = await itemAutorizado(id, request.user as JwtPayload);
    if (r.erro) return reply.code(r.erro).send({ error: r.erro === 404 ? 'Item não encontrado' : 'Acesso não autorizado' });

    if (r.item.imagemUrl?.startsWith('/uploads/produto-')) {
      await unlink(path.join(UPLOADS_DIR, r.item.imagemUrl.replace('/uploads/', ''))).catch(() => undefined);
    }
    const atualizado = await prisma.itemEstoque.update({ where: { id }, data: { imagemUrl: null } });
    await publicarProdutoUpsert(produtoDeItem(atualizado));
    return reply.send({ ok: true });
  });

};

export default estoqueRoutes;
