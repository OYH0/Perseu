/**
 * Client Prisma do PDV — banco próprio, independente do CRM.
 *
 * DOIS DESTINOS, UM CÓDIGO (ADR-020). O mesmo pdv-api roda contra:
 * - **Postgres**, no servidor da loja (padrão);
 * - **SQLite**, embarcado no PerseuPDV Desktop, para vender sem rede nenhuma.
 *
 * São dois clients gerados pelo Prisma, em diretórios diferentes, porque cada um
 * carrega o engine do seu banco. `PDV_BANCO=sqlite` escolhe o segundo.
 *
 * POR QUE `createRequire` E NÃO `import()`
 * `import()` é assíncrono e transformaria `prisma` numa Promise — o que obrigaria
 * a mexer em todos os services do PDV para escolher um banco. `createRequire`
 * carrega o client de forma SÍNCRONA, então nada além deste arquivo muda.
 *
 * Os tipos vêm sempre do client Postgres: os modelos são os mesmos nos dois (o
 * schema SQLite é DERIVADO do Postgres, ver prisma/gerar-schema-sqlite.mjs), e as
 * diferenças são de armazenamento, não de forma. A única exceção é a lista de
 * primitivo, tratada em `db/lista.ts`.
 */
import { createRequire } from 'node:module';
import type { PrismaClient as TipoPrismaClient } from '../../generated/prisma/index.js';

const requireLocal = createRequire(import.meta.url);

const CAMINHO = process.env['PDV_BANCO'] === 'sqlite'
  ? '../../generated/prisma-sqlite/index.js'
  : '../../generated/prisma/index.js';

const { PrismaClient } = requireLocal(CAMINHO) as { PrismaClient: new (o?: unknown) => TipoPrismaClient };

const globalForPrisma = globalThis as unknown as { pdvPrisma?: TipoPrismaClient };

export const prisma: TipoPrismaClient =
  globalForPrisma.pdvPrisma ??
  new PrismaClient({ log: process.env['NODE_ENV'] === 'development' ? ['warn', 'error'] : ['error'] });

if (process.env['NODE_ENV'] !== 'production') globalForPrisma.pdvPrisma = prisma;
