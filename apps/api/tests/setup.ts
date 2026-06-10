/**
 * Setup global do Vitest — define DATABASE_URL para o banco de testes
 * antes que o PrismaClient seja instanciado.
 */
process.env['DATABASE_URL'] =
  process.env['TEST_DATABASE_URL'] ??
  'postgresql://churrascaria:churrascaria_dev@localhost:5432/churrascaria_test?schema=public';

process.env['NODE_ENV'] = 'test';
process.env['JWT_SECRET'] = 'test-secret';
process.env['JWT_REFRESH_SECRET'] = 'test-refresh-secret';
process.env['JWT_EXPIRES_IN'] = '15m';
process.env['BCRYPT_ROUNDS'] = '4'; // mais rápido em testes

// TRAVA DE SEGURANÇA: os testes fazem deleteMany() em tudo. Se o DATABASE_URL
// apontar para um banco que NÃO seja de teste, abortamos antes de qualquer dano.
// (Já apagou o banco de dev uma vez por engano — isto impede que aconteça de novo.)
const dbUrl = process.env['DATABASE_URL'] ?? '';
const nomeBanco = dbUrl.split('/').pop()?.split('?')[0] ?? '';
if (!/test/i.test(nomeBanco)) {
  throw new Error(
    `[SEGURANÇA] Testes abortados: DATABASE_URL aponta para "${nomeBanco}", que não é um banco de teste. ` +
      `O nome do banco precisa conter "test". Defina TEST_DATABASE_URL corretamente.`,
  );
}
