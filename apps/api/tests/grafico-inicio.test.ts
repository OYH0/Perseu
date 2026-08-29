import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { getApp, getPrisma, resetDb, seedSimples, login, closeAll } from './helpers';

/**
 * O gráfico anual começa quando a empresa começou.
 *
 * Antes o eixo era sempre Jan→Dez: uma empresa aberta em agosto rendia sete
 * barras de zero à esquerda — período em que ela não existia — e os dados
 * espremidos na direita. O backend passa a marcar esses meses com
 * `antesDoInicio`, e cada front decide a janela (ano na web, semestre no
 * celular). Ver `packages/shared/src/business/grafico-meses.ts`.
 */
describe('Dashboard — início do gráfico anual', () => {
  beforeAll(async () => { await getApp(); });
  afterAll(async () => { await closeAll(); });
  beforeEach(async () => { await resetDb(); });

  const ano = new Date().getFullYear();

  async function grafico(token: string, empresaId: string) {
    const app = await getApp();
    const res = await app.inject({
      method: 'GET',
      url: `/dashboard/grafico-financeiro?empresaId=${empresaId}`,
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode).toBe(200);
    return res.json() as { mesIndex: number; antesDoInicio: boolean; receitas: number | null }[];
  }

  it('empresa aberta em março: Jan e Fev ficam fora, Março é a primeira barra', async () => {
    const seed = await seedSimples();
    await getPrisma().empresa.update({
      where: { id: seed.empresa.id },
      data: { createdAt: new Date(ano, 2, 10) }, // 2 = março
    });
    const token = await login(seed.master.email, seed.master.senha);

    const meses = await grafico(token, seed.empresa.id);
    const visiveis = meses.filter((m) => !m.antesDoInicio);
    expect(visiveis[0]!.mesIndex).toBe(2);
    expect(meses.filter((m) => m.antesDoInicio).map((m) => m.mesIndex)).toEqual([0, 1]);
  });

  it('empresa de ano anterior: o gráfico começa em janeiro', async () => {
    const seed = await seedSimples();
    await getPrisma().empresa.update({
      where: { id: seed.empresa.id },
      data: { createdAt: new Date(ano - 1, 5, 1) },
    });
    const token = await login(seed.master.email, seed.master.senha);

    const meses = await grafico(token, seed.empresa.id);
    expect(meses.every((m) => !m.antesDoInicio)).toBe(true);
  });

  /**
   * O caso que mais importa: recorte nenhum pode esconder lançamento real.
   * Histórico importado e seed de demonstração gravam movimento anterior ao
   * cadastro da empresa — a barra some, mas o dinheiro não pode sumir com ela.
   */
  it('receita anterior ao cadastro puxa o início para trás', async () => {
    const seed = await seedSimples();
    const p = getPrisma();
    await p.empresa.update({
      where: { id: seed.empresa.id },
      data: { createdAt: new Date(ano, 7, 1) }, // cadastrada em agosto
    });
    await p.receita.create({
      data: {
        empresaId: seed.empresa.id,
        descricao: 'Faturamento importado de janeiro',
        categoria: 'Vendas',
        valor: 1234.56,
        data: new Date(ano, 0, 20), // mas com movimento em JANEIRO
        status: 'Recebida',
      },
    });
    const token = await login(seed.master.email, seed.master.senha);

    const meses = await grafico(token, seed.empresa.id);
    expect(meses.every((m) => !m.antesDoInicio)).toBe(true);
    expect(meses.find((m) => m.mesIndex === 0)!.receitas).toBeCloseTo(1234.56, 2);
  });
});
