import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, seedDev, login, closeAll } from './helpers';

/**
 * "Limpar as notificações" — marcar todos como lidos.
 *
 * O alerta NÃO é apagado (ele é histórico); some da tela porque os fronts abrem
 * filtrados em pendentes. O que se testa aqui é o efeito no servidor e, sobretudo,
 * o escopo: a operação é por empresa e não pode transbordar.
 */
describe('Alertas — marcar todos lidos', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  async function alerta(empresaId: string, titulo: string) {
    return getPrisma().alerta.create({
      data: {
        empresaId, severidade: 'critico', fonte: 'estoque', titulo,
        descricao: titulo, referenciaId: titulo,
        chaveUnica: `${empresaId}:${titulo}:${Math.random()}`,
      },
    });
  }

  it('marca os pendentes da empresa e o filtro de pendentes fica vazio', async () => {
    const seed = await seedSimples();
    await alerta(seed.empresa.id, 'Item em ruptura');
    await alerta(seed.empresa.id, 'Fatura em atraso');
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const h = { authorization: `Bearer ${token}` };

    const res = await app.inject({ method: 'PATCH', url: `/alertas/marcar-todos-lidos?empresaId=${seed.empresa.id}`, headers: h });
    expect(res.statusCode).toBe(200);
    expect(res.json().marcados).toBe(2);

    // é assim que os fronts pedem a lista depois da correção
    const pendentes = await app.inject({ method: 'GET', url: `/alertas?empresaId=${seed.empresa.id}&lido=false`, headers: h });
    expect(pendentes.json().data).toHaveLength(0);
    expect(pendentes.json().naoLidos).toBe(0);

    // e nada foi destruído: continuam existindo como histórico
    const todos = await app.inject({ method: 'GET', url: `/alertas?empresaId=${seed.empresa.id}`, headers: h });
    expect(todos.json().data).toHaveLength(2);
  });

  it('não vaza para a outra empresa do mesmo master', async () => {
    const seed = await seedSimples();
    await alerta(seed.empresa.id, 'Da empresa A');
    await alerta(seed.empresaB.id, 'Da empresa B');
    const app = await getApp();
    const token = await login(seed.master.email, seed.master.senha);
    const h = { authorization: `Bearer ${token}` };

    await app.inject({ method: 'PATCH', url: `/alertas/marcar-todos-lidos?empresaId=${seed.empresa.id}`, headers: h });

    const b = await app.inject({ method: 'GET', url: `/alertas?empresaId=${seed.empresaB.id}&lido=false`, headers: h });
    expect(b.json().data).toHaveLength(1); // a B continua pendente
  });

  /**
   * `podeAcessarEmpresa` libera o DEV com empresaId undefined. Sem o 400, o
   * `updateMany` ficaria com `empresaId: undefined` — que o Prisma DESCARTA,
   * marcando como lidos os alertas de TODOS os tenants numa tacada.
   */
  it('sem empresaId responde 400, inclusive para o DEV', async () => {
    const seed = await seedSimples();
    const dev = await seedDev();
    await alerta(seed.empresa.id, 'Pendente de outro tenant');
    const app = await getApp();
    const token = await login(dev.email, dev.senha);
    const h = { authorization: `Bearer ${token}` };

    const res = await app.inject({ method: 'PATCH', url: '/alertas/marcar-todos-lidos', headers: h });
    expect(res.statusCode).toBe(400);

    const ainda = await getPrisma().alerta.count({ where: { lido: false } });
    expect(ainda).toBe(1); // nada foi marcado
  });
});
