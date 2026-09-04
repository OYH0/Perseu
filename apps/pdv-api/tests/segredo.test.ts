import { describe, it, expect } from 'vitest';
import { resolverSegredoPdv } from '../src/auth/auth.js';

/**
 * ADR-001 — o PDV deve assinar com chave PRÓPRIA.
 *
 * Achado da auditoria de 2026-09-03: docker-compose.prod.yml entregava o MESMO
 * JWT_SECRET aos dois apps e o `authenticate` do PDV só fazia `jwtVerify()`, então um
 * access token do CRM autenticava no caixa. A trava de FORMATO (multitenant.test.ts) já
 * fecha o caso prático; `PDV_JWT_SECRET` é a defesa em profundidade — chaves distintas
 * fazem o token de um produto sequer verificar no outro.
 *
 * Função pura para poder testar a resolução sem subir o servidor.
 */
describe('resolverSegredoPdv — chave própria do PDV (ADR-001)', () => {
  it('usa PDV_JWT_SECRET quando definido, e não sinaliza compartilhamento', () => {
    const r = resolverSegredoPdv({ PDV_JWT_SECRET: 'chave-do-pdv', JWT_SECRET: 'chave-do-crm' });
    expect(r.secret).toBe('chave-do-pdv');
    expect(r.compartilhadoComCrm).toBe(false);
  });

  it('cai no JWT_SECRET quando PDV_JWT_SECRET falta — e SINALIZA a degradação', () => {
    // O fallback existe para não derrubar instalação já rodando no próximo deploy.
    const r = resolverSegredoPdv({ JWT_SECRET: 'chave-do-crm' });
    expect(r.secret).toBe('chave-do-crm');
    expect(r.compartilhadoComCrm).toBe(true);
  });

  it('detecta o caso em que as duas variáveis foram preenchidas com o MESMO valor', () => {
    // Copiar e colar a mesma chave nas duas variáveis não é chave própria.
    const r = resolverSegredoPdv({ PDV_JWT_SECRET: 'mesma', JWT_SECRET: 'mesma' });
    expect(r.secret).toBe('mesma');
    expect(r.compartilhadoComCrm).toBe(true);
  });

  it('ignora espaços em branco (variável definida vazia não conta como chave própria)', () => {
    const r = resolverSegredoPdv({ PDV_JWT_SECRET: '   ', JWT_SECRET: 'chave-do-crm' });
    expect(r.secret).toBe('chave-do-crm');
    expect(r.compartilhadoComCrm).toBe(true);
  });

  it('sem nenhuma variável: segredo de dev, e não há CRM com quem compartilhar', () => {
    const r = resolverSegredoPdv({});
    expect(r.secret).toBe('pdv-dev-secret');
    expect(r.compartilhadoComCrm).toBe(false);
  });
});
