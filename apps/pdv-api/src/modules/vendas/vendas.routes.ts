import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { registrarVenda, cancelarVenda, registrarDevolucao, VendaError } from './vendas.service.js';
import { prisma } from '../../db/prisma.js';
import { autorizadoNaEmpresa, escopoLoja, verificarAprovacao, pode } from '../../auth/auth.js';
import { gerarCupomPosVenda, reimprimir } from '../impressao/print.service.js';

const vendaSchema = z.object({
  empresaId: z.string().uuid(),
  caixaId: z.string().uuid().nullish(),
  clienteId: z.string().uuid().nullish(),
  itens: z.array(z.object({ produtoId: z.string(), quantidade: z.number().positive(), precoUnitario: z.number().nonnegative() })).min(1),
  formaPagamento: z.enum(['dinheiro', 'cartao_credito', 'cartao_debito', 'pix', 'fiado']).default('dinheiro'),
  desconto: z.number().nonnegative().default(0),
  valorPago: z.number().nonnegative().optional(),
  aprovacaoSupervisor: z.string().optional(), // token de POST /auth/supervisor (desconto > limite)
});

const vendasRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', app.authenticate); // toda venda exige operador autenticado

  app.post('/', async (request, reply) => {
    const input = vendaSchema.parse(request.body);
    const op = request.user; // operador do token (nunca confiar em nome do body)
    if (!autorizadoNaEmpresa(request, input.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada para este operador.' });
    // Se veio token de supervisor, valida (ação 'desconto' + loja). Token inválido/expirado → 403.
    let aprovadoPor: { id: string; nome: string } | null = null;
    if (input.aprovacaoSupervisor) {
      const ap = verificarAprovacao(app, input.aprovacaoSupervisor, 'desconto', input.empresaId);
      if (!ap) return reply.code(403).send({ error: 'Autorização de supervisor inválida ou expirada.', code: 'supervisor_invalido' });
      aprovadoPor = { id: ap.supervisorId, nome: ap.supervisorNome };
    }
    try {
      const descontoAutorizado = pode(request, 'pdv.aplicar_desconto'); // RBAC: papel próprio dispensa supervisor
      const venda = await registrarVenda({ ...input, operador: op.nome, operadorId: op.sub, aprovadoPor, descontoAutorizado });
      // Pós-venda: gera o cupom e imprime conforme a config da loja + forma de pagamento.
      // Nunca derruba a venda se a impressão falhar — o status fica registrado p/ reimpressão.
      let cupom = null;
      try { cupom = await gerarCupomPosVenda(venda.vendaId, venda.formaPagamento, venda.troco); }
      catch (e) { request.log.error(`[cupom] falha ao gerar: ${(e as Error).message}`); }
      return reply.code(201).send({ ...venda, cupom });
    } catch (e) {
      if (e instanceof VendaError) return reply.code(e.statusCode).send({ error: e.message, code: e.code });
      throw e;
    }
  });

  app.get('/', async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    if (empresaId && !autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const inicio = new Date(); inicio.setHours(0, 0, 0, 0);
    const vendas = await prisma.venda.findMany({
      where: { empresaId: escopoLoja(request, empresaId), ocorridaEm: { gte: inicio } },
      orderBy: { ocorridaEm: 'desc' },
      take: 100,
      include: { itens: true },
    });
    return {
      data: vendas.map((v) => ({
        id: v.id, total: Number(v.total), formaPagamento: v.formaPagamento, pago: v.pago,
        status: v.status, ocorridaEm: v.ocorridaEm, operador: v.operador, itens: v.itens.length,
      })),
    };
  });

  // Última venda da loja — base do "Última venda [Reimprimir cupom]".
  app.get('/ultima', async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório.' });
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const venda = await prisma.venda.findFirst({ where: { empresaId }, orderBy: { ocorridaEm: 'desc' }, include: { itens: true } });
    if (!venda) return reply.code(404).send({ error: 'Nenhuma venda registrada.' });
    const cupom = await prisma.cupom.findFirst({ where: { vendaId: venda.id }, orderBy: { criadoEm: 'desc' } });
    return {
      vendaId: venda.id, total: Number(venda.total), formaPagamento: venda.formaPagamento,
      ocorridaEm: venda.ocorridaEm, operador: venda.operador, itens: venda.itens.length, status: venda.status,
      cupom: cupom ? { id: cupom.id, status: cupom.status, reimpressoes: cupom.reimpressoes, texto: cupom.texto, conteudo: cupom.conteudo } : null,
    };
  });

  // Cupom de uma venda (pré-visualização da reimpressão).
  app.get('/:id/cupom', async (request, reply) => {
    const { id } = request.params as { id: string };
    const venda = await prisma.venda.findUnique({ where: { id }, select: { empresaId: true } });
    if (!venda) return reply.code(404).send({ error: 'Venda não encontrada.' });
    if (!autorizadoNaEmpresa(request, venda.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const cupom = await prisma.cupom.findFirst({ where: { vendaId: id }, orderBy: { criadoEm: 'desc' } });
    if (!cupom) return reply.code(404).send({ error: 'Cupom não encontrado.' });
    return { id: cupom.id, status: cupom.status, reimpressoes: cupom.reimpressoes, vias: cupom.vias, texto: cupom.texto, conteudo: cupom.conteudo };
  });

  // Reimpressão (papel acabou / impressão falhou). Reusa o cupom da venda.
  app.post('/:id/imprimir', async (request, reply) => {
    const { id } = request.params as { id: string };
    const venda = await prisma.venda.findUnique({ where: { id }, select: { empresaId: true } });
    if (!venda) return reply.code(404).send({ error: 'Venda não encontrada.' });
    if (!autorizadoNaEmpresa(request, venda.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    return reimprimir(id);
  });

  // Cancelar venda concluída — SEMPRE exige supervisor + motivo. Nunca apaga (status).
  app.post('/:id/cancelar', async (request, reply) => {
    const { id } = request.params as { id: string };
    // motivo sempre obrigatório; o token só é exigido se o operador NÃO tiver a permissão.
    const body = z.object({ motivo: z.string().min(3, 'Motivo obrigatório'), aprovacaoSupervisor: z.string().optional() }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? 'Dados inválidos.' });
    const venda = await prisma.venda.findUnique({ where: { id }, select: { empresaId: true } });
    if (!venda) return reply.code(404).send({ error: 'Venda não encontrada.' });
    if (!autorizadoNaEmpresa(request, venda.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const op = request.user;
    let aprovadoPor: { id: string; nome: string } | null = null;
    if (!pode(request, 'pdv.cancelar_venda')) {
      // Operador sem permissão → precisa de token de supervisor (acao cancelar_venda).
      const ap = body.data.aprovacaoSupervisor ? verificarAprovacao(app, body.data.aprovacaoSupervisor, 'cancelar_venda', venda.empresaId) : null;
      if (!ap) return reply.code(403).send({ error: 'Cancelamento exige autorização de supervisor.', code: 'supervisor_requerido' });
      aprovadoPor = { id: ap.supervisorId, nome: ap.supervisorNome };
    }
    try {
      return reply.send(await cancelarVenda(id, { operador: op.nome, operadorId: op.sub, motivo: body.data.motivo, aprovadoPor }));
    } catch (e) {
      if (e instanceof VendaError) return reply.code(e.statusCode).send({ error: e.message, code: e.code });
      throw e;
    }
  });

  // Devolver venda (parcial/total) — exige permissão pdv.devolver_venda ou token de
  // supervisor (acao 'devolver_venda'). Sem itens ⇒ devolução total do restante.
  app.post('/:id/devolver', async (request, reply) => {
    const { id } = request.params as { id: string };
    const body = z.object({
      motivo: z.string().min(3, 'Motivo obrigatório'),
      formaReembolso: z.enum(['dinheiro', 'vale_credito', 'estorno']),
      itens: z.array(z.object({ itemVendaId: z.string().uuid(), quantidade: z.number().positive() })).optional(),
      aprovacaoSupervisor: z.string().optional(),
    }).safeParse(request.body);
    if (!body.success) return reply.code(400).send({ error: body.error.issues[0]?.message ?? 'Dados inválidos.' });

    const venda = await prisma.venda.findUnique({ where: { id }, select: { empresaId: true } });
    if (!venda) return reply.code(404).send({ error: 'Venda não encontrada.' });
    if (!autorizadoNaEmpresa(request, venda.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });

    const op = request.user;
    let aprovadoPor: { id: string; nome: string } | null = null;
    if (!pode(request, 'pdv.devolver_venda')) {
      const ap = body.data.aprovacaoSupervisor ? verificarAprovacao(app, body.data.aprovacaoSupervisor, 'devolver_venda', venda.empresaId) : null;
      if (!ap) return reply.code(403).send({ error: 'Devolução exige autorização de supervisor.', code: 'supervisor_requerido' });
      aprovadoPor = { id: ap.supervisorId, nome: ap.supervisorNome };
    }
    try {
      return reply.send(await registrarDevolucao(id, {
        operador: op.nome, operadorId: op.sub, motivo: body.data.motivo,
        formaReembolso: body.data.formaReembolso, itens: body.data.itens, aprovadoPor,
      }));
    } catch (e) {
      if (e instanceof VendaError) return reply.code(e.statusCode).send({ error: e.message, code: e.code });
      throw e;
    }
  });

  // Confirmação do navegador: o pdv-web imprimiu (window.print) e confirma sucesso/erro.
  app.post('/:id/cupom/confirmar', async (request, reply) => {
    const { id } = request.params as { id: string };
    const { sucesso } = (request.body ?? {}) as { sucesso?: boolean };
    const venda = await prisma.venda.findUnique({ where: { id }, select: { empresaId: true } });
    if (!venda) return reply.code(404).send({ error: 'Venda não encontrada.' });
    if (!autorizadoNaEmpresa(request, venda.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const cupom = await prisma.cupom.findFirst({ where: { vendaId: id }, orderBy: { criadoEm: 'desc' } });
    if (!cupom) return reply.code(404).send({ error: 'Cupom não encontrado.' });
    const status = sucesso === false ? 'erro' : 'impresso';
    await prisma.cupom.update({ where: { id: cupom.id }, data: { status, impressoEm: status === 'impresso' ? new Date() : null } });
    return { ok: true, status };
  });
};

export default vendasRoutes;
