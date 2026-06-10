/** Setup do Vitest do pdv-api — aponta para o banco pdv_test ANTES de instanciar o Prisma. */
process.env['DATABASE_URL'] =
  process.env['TEST_DATABASE_URL'] ??
  'postgresql://churrascaria:churrascaria_dev@localhost:5432/pdv_test?schema=public';

process.env['NODE_ENV'] = 'test';
process.env['JWT_SECRET'] = 'pdv-test-secret';

// TRAVA DE SEGURANÇA: testes apagam tabelas. Aborta se o banco não for de teste.
const nomeBanco = (process.env['DATABASE_URL'] ?? '').split('/').pop()?.split('?')[0] ?? '';
if (!/test/i.test(nomeBanco)) {
  throw new Error(`[SEGURANÇA] Testes do pdv-api abortados: banco "${nomeBanco}" não é de teste.`);
}
