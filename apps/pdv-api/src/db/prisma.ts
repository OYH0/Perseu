// Client Prisma do PDV — gerado em ../../generated/prisma (banco próprio 'pdv').
// Importado deste caminho custom para não colidir com o client do CRM.
import { PrismaClient } from '../../generated/prisma/index.js';

const globalForPrisma = globalThis as unknown as { pdvPrisma?: PrismaClient };

export const prisma =
  globalForPrisma.pdvPrisma ??
  new PrismaClient({ log: process.env['NODE_ENV'] === 'development' ? ['warn', 'error'] : ['error'] });

if (process.env['NODE_ENV'] !== 'production') globalForPrisma.pdvPrisma = prisma;
