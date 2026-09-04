/**
 * CRM aplica cliente.criado (vindo do PDV). O CRM é DONO dos dados:
 * - dedup por CPF/CNPJ na empresa (não cria duplicado; associa ao existente);
 * - se novo, cria honrando o id do PDV (mantém o vínculo da venda);
 * - republica cliente.upsert (canônico) para a réplica do PDV.
 * Idempotente via EventoProcessado.
 */
import { clienteCriadoSchema, type Evento } from '@perseu/contracts';
import { prisma } from '../db/prisma.js';
import { publicarClienteUpsert, clienteUpsertDe } from './publisher.js';

export async function aplicarClienteCriado(ev: Evento): Promise<void> {
  const ja = await prisma.eventoProcessado.findUnique({ where: { id: ev.id } });
  if (ja) return;
  const c = clienteCriadoSchema.parse(ev.payload);

  const doc = (c.documento ?? '').replace(/\D/g, '') || null; // sempre só dígitos
  // Dedup por documento normalizado na empresa — o CRM nunca duplica o cliente.
  let canonical = doc
    ? await prisma.cliente.findFirst({ where: { empresaId: c.empresaId, cpfCnpj: doc, deletedAt: null } })
    : null;

  if (!canonical) {
    // O marcador de processamento fica na MESMA transação da escrita — como já faziam
    // aplicar-venda / -cancelada / -devolvida. Separados, uma queda entre os dois (ou
    // duas instâncias consumindo a fila) deixava o cliente criado e o evento não
    // marcado; na retentativa, cliente SEM documento não é reencontrado pelo dedup e o
    // create colidia na PK até estourar a DLQ — o upsert canônico nunca era republicado.
    canonical = await prisma.$transaction(async (trx) => {
      const criado = await trx.cliente.create({
      data: {
        id: c.id, // novo: honra o id gerado no PDV (a venda já referencia esse id)
        empresaId: c.empresaId,
        nome: c.nome,
        segmento: doc && doc.length > 11 ? 'PJ' : 'PF',
        cpfCnpj: doc,
        telefone: c.telefone ?? null,
        email: c.email ?? null,
        nascimento: c.nascimento ? new Date(c.nascimento) : null,
        observacoes: c.observacoes ?? null,
      },
      });
      await trx.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
      return criado;
    });
  } else {
    await prisma.eventoProcessado.create({ data: { id: ev.id, tipo: ev.tipo } });
  }

  // Reconcilia a réplica do PDV com o registro canônico (id + fidelidade corretos).
  await publicarClienteUpsert(clienteUpsertDe(canonical));
}
