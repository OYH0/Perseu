/** Configuração de impressoras por loja (uma ou mais por empresa). */
import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { prisma } from '../../db/prisma.js';
import { autorizadoNaEmpresa } from '../../auth/auth.js';

const FORMAS = ['dinheiro', 'cartao_credito', 'cartao_debito', 'pix', 'fiado'] as const;

const baseSchema = z.object({
  nome: z.string().min(1),
  tipo: z.enum(['browser', 'esc_pos_tcp']).default('browser'),
  ip: z.string().nullish(),
  porta: z.number().int().positive().max(65535).default(9100),
  modoImpressao: z.enum(['auto', 'perguntar', 'nao']).default('auto'),
  vias: z.number().int().min(1).max(3).default(1),
  tipoDocumento: z.enum(['cupom_simples', 'nao_fiscal', 'pedido_interno', 'comprovante']).default('cupom_simples'),
  formasAutoImprimir: z.array(z.enum(FORMAS)).default([...FORMAS]),
  padrao: z.boolean().default(true),
  ativa: z.boolean().default(true),
});

const criarSchema = baseSchema.extend({ empresaId: z.string().uuid() });

function out(i: { id: string; empresaId: string; nome: string; tipo: string; ip: string | null; porta: number | null; modoImpressao: string; vias: number; tipoDocumento: string; formasAutoImprimir: string[]; padrao: boolean; ativa: boolean }) {
  return { id: i.id, empresaId: i.empresaId, nome: i.nome, tipo: i.tipo, ip: i.ip, porta: i.porta, modoImpressao: i.modoImpressao, vias: i.vias, tipoDocumento: i.tipoDocumento, formasAutoImprimir: i.formasAutoImprimir, padrao: i.padrao, ativa: i.ativa };
}

// Só pode haver uma impressora padrão por loja — desmarca as demais.
async function garantirPadraoUnica(empresaId: string, idAtual: string) {
  await prisma.impressora.updateMany({ where: { empresaId, padrao: true, id: { not: idAtual } }, data: { padrao: false } });
}

const impressorasRoutes: FastifyPluginAsync = async (app) => {
  app.addHook('onRequest', app.authenticate);

  app.get('/', async (request, reply) => {
    const { empresaId } = request.query as { empresaId?: string };
    if (!empresaId) return reply.code(400).send({ error: 'empresaId é obrigatório.' });
    if (!autorizadoNaEmpresa(request, empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const itens = await prisma.impressora.findMany({ where: { empresaId }, orderBy: [{ padrao: 'desc' }, { criadoEm: 'asc' }] });
    return { data: itens.map(out) };
  });

  app.post('/', async (request, reply) => {
    const input = criarSchema.parse(request.body);
    if (!autorizadoNaEmpresa(request, input.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    if (input.tipo === 'esc_pos_tcp' && !input.ip) return reply.code(400).send({ error: 'Impressora de rede exige IP.' });
    const imp = await prisma.impressora.create({ data: input });
    if (imp.padrao) await garantirPadraoUnica(imp.empresaId, imp.id);
    return reply.code(201).send(out(imp));
  });

  app.put('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const atual = await prisma.impressora.findUnique({ where: { id } });
    if (!atual) return reply.code(404).send({ error: 'Impressora não encontrada.' });
    if (!autorizadoNaEmpresa(request, atual.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    const input = baseSchema.partial().parse(request.body);
    if ((input.tipo ?? atual.tipo) === 'esc_pos_tcp' && !(input.ip ?? atual.ip)) return reply.code(400).send({ error: 'Impressora de rede exige IP.' });
    const imp = await prisma.impressora.update({ where: { id }, data: input });
    if (imp.padrao) await garantirPadraoUnica(imp.empresaId, imp.id);
    return out(imp);
  });

  app.delete('/:id', async (request, reply) => {
    const { id } = request.params as { id: string };
    const atual = await prisma.impressora.findUnique({ where: { id } });
    if (!atual) return reply.code(404).send({ error: 'Impressora não encontrada.' });
    if (!autorizadoNaEmpresa(request, atual.empresaId)) return reply.code(403).send({ error: 'Loja não autorizada.' });
    await prisma.impressora.delete({ where: { id } });
    return { ok: true };
  });
};

export default impressorasRoutes;
