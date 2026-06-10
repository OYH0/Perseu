import { defineConfig } from 'vitest/config';

/**
 * Vitest do web cobre apenas testes unitários (*.test.ts/tsx em src/).
 * Os testes E2E ficam em e2e/ e rodam com Playwright (script test:e2e),
 * NÃO com Vitest — por isso e2e/ é excluído aqui.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.{ts,tsx}'],
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
    passWithNoTests: true,
    environment: 'node',
  },
});
