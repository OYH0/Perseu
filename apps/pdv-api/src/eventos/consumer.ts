/**
 * Consome eventos do CRM (FILA_CRM_PARA_PDV) e mantém as RÉPLICAS locais
 * (ProdutoPdv, ClientePdv). É isso que permite o PDV operar offline: ele vende
 * a partir da própria cópia, sincronizada por eventos — nunca lê o banco do CRM.
 * Idempotente via tabela EventoProcessado.
 */
import { Worker, Queue } from 'bullmq';
import {
  FILA_CRM_PARA_PDV,
  FILA_DLQ,
  produtoUpsertSchema,
  produtoRemovidoSchema,
  clienteUpsertSchema,
  empresaUpsertSchema,
  operadorUpsertSchema,
  operadorRemovidoSchema,
  type Evento,
} from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { conexaoRedis } from './conexao-redis.js';
import { baixarFotoSeMudou } from '../modules/produtos/imagem.service.js';

const connection = conexaoRedis();

export function startConsumidorCrm(): Worker {
  const worker = new Worker(
    FILA_CRM_PARA_PDV,
    async (job) => {
      const ev = job.data as Evento;
      const ja = await prisma.eventoProcessado.findUnique({ where: { id: ev.id } });
      if (ja) return; // já aplicado — idempotência

      switch (ev.tipo) {
        case 'produto.upsert': {
          const p = produtoUpsertSchema.parse(ev.payload);
          const dados = {
            empresaId: p.empresaId,
            nome: p.nome,
            categoria: p.categoria,
            codigo: p.codigo ?? null,
            imagemUrl: p.imagemUrl ?? null,
            precoVenda: p.precoVenda,
            estoqueDisponivel: p.estoqueDisponivel,
            tipoEstoque: p.tipoEstoque ?? null,
            ativo: p.ativo,
            atualizadoEm: new Date(p.atualizadoEm),
          };
          // A foto vem em BYTES para o banco local: sem isso o caixa não a
          // enxergaria offline, e o front não conhece o endereço do CRM.
          const atual = await prisma.produtoPdv.findUnique({ where: { id: p.id }, select: { imagemUrl: true } });
          const foto = await baixarFotoSeMudou(p.imagemUrl, atual?.imagemUrl ?? null);

          // Três estados, escritos um a um em vez de spread condicional (o
          // `exactOptionalPropertyTypes` do projeto recusa a união de shapes, e
          // explícito fica mais claro de ler):
          //   sem imagemUrl  → foto removida no CRM, limpa aqui também;
          //   foto baixada   → grava os bytes novos;
          //   nenhum dos dois→ mantém o que já está.
          if (!p.imagemUrl) {
            const d = { ...dados, imagem: null, imagemTipo: null };
            await prisma.produtoPdv.upsert({ where: { id: p.id }, create: { id: p.id, ...d }, update: d });
          } else if (foto) {
            const d = { ...dados, imagem: foto.imagem, imagemTipo: foto.imagemTipo };
            await prisma.produtoPdv.upsert({ where: { id: p.id }, create: { id: p.id, ...d }, update: d });
          } else {
            await prisma.produtoPdv.upsert({ where: { id: p.id }, create: { id: p.id, ...dados }, update: dados });
          }
          break;
        }
        case 'produto.removido': {
          const p = produtoRemovidoSchema.parse(ev.payload);
          await prisma.produtoPdv.updateMany({ where: { id: p.id }, data: { ativo: false } });
          break;
        }
        case 'cliente.upsert': {
          const c = clienteUpsertSchema.parse(ev.payload);
          const dados = {
            empresaId: c.empresaId, nome: c.nome, telefone: c.telefone ?? null, documento: c.documento ?? null,
            email: c.email ?? null, nascimento: c.nascimento ? new Date(c.nascimento) : null, observacoes: c.observacoes ?? null,
            pontos: c.pontos, cashback: c.cashback, nivel: c.nivel, progressoNivel: c.progressoNivel,
            totalCompras: c.totalCompras, valorTotalComprado: c.valorTotalComprado, ticketMedio: c.ticketMedio,
            ultimaCompraEm: c.ultimaCompraEm ? new Date(c.ultimaCompraEm) : null, atualizadoEm: new Date(),
          };
          await prisma.clientePdv.upsert({ where: { id: c.id }, create: { id: c.id, ...dados }, update: dados });
          break;
        }
        case 'empresa.upsert': {
          const e = empresaUpsertSchema.parse(ev.payload);
          const dados = { nome: e.nome, grupoNome: e.grupoNome ?? null, exigirCliente: e.exigirCliente, exigirCpf: e.exigirCpf, atualizadoEm: new Date() };
          await prisma.empresaPdv.upsert({ where: { id: e.id }, create: { id: e.id, ...dados }, update: dados });
          break;
        }
        case 'operador.upsert': {
          const o = operadorUpsertSchema.parse(ev.payload);
          const dados = { grupoId: o.grupoId, nome: o.nome, codigo: o.codigo, pinHash: o.pinHash, ativo: o.ativo, papel: o.papel, supervisor: o.supervisor, empresas: o.empresas as unknown as object, atualizadoEm: new Date() };
          await prisma.operadorPdv.upsert({ where: { id: o.id }, create: { id: o.id, ...dados }, update: dados });
          break;
        }
        case 'operador.removido': {
          const o = operadorRemovidoSchema.parse(ev.payload);
          // DELETE físico contraria o espírito do ADR-007 e, sobretudo, deixa as vendas
          // históricas com `operadorId` sem contraparte — a trilha do caixa perde o nome.
          // `produto.removido` logo acima já desativa em vez de apagar.
          await prisma.operadorPdv.updateMany({ where: { id: o.id }, data: { ativo: false } });
          break;
        }
        default:
          return; // evento que não nos interessa
      }

      await prisma.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
    },
    { connection },
  );

  // DLQ (#63): esgotou as retentativas → guarda o evento + erro p/ inspeção na Plataforma.
  const dlq = new Queue(FILA_DLQ, { connection });
  worker.on('failed', (job, err) => {
    console.error('[pdv-api consumer] falhou', job?.id, err.message);
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1)) {
      void dlq
        .add('dlq', { filaOrigem: FILA_CRM_PARA_PDV, evento: job.data, erro: err.message.slice(0, 500), em: new Date().toISOString() }, { removeOnComplete: false, removeOnFail: false })
        .catch(() => undefined);
      console.error('[pdv-api consumer] evento movido para a DLQ:', (job.data as Evento)?.tipo, (job.data as Evento)?.id);
    }
  });
  worker.on('ready', () => console.log('[pdv-api] consumidor de eventos do CRM pronto'));
  return worker;
}
