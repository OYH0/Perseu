import { test, expect } from '@playwright/test';

/**
 * Credenciais do `db:seed`, que é o que o CI popula. Sobrescritíveis por env
 * para rodar contra um banco semeado com `db:seed:demo` (TechCell) na máquina de
 * quem desenvolve — foi essa diferença que fez o teste passar local e cair no CI.
 */
const EMAIL = process.env['E2E_EMAIL'] ?? 'master@grupoaurora.test';
const SENHA = process.env['E2E_SENHA'] ?? 'Perseu@2026';

const LARGURAS = [1920, 1280, 1024, 768, 480];
// As telas mais densas — grade de KPIs, tabela larga, gráfico, kanban, formulário
// em duas colunas. Cobrem os cinco padrões de layout que quebravam; varrer as 19
// dobraria o tempo do job sem cobrir um padrão novo.
const TELAS = ['/', '/relatorios', '/pedidos', '/configuracoes', '/pipeline', '/inventario', '/master', '/alertas'];

/**
 * Trava as regressões de responsividade encontradas em 2026-08-30.
 *
 * Detecta DUAS coisas, e a segunda é a que importa: transbordo do documento
 * (barra horizontal indevida) e, principalmente, conteúdo CLIPADO dentro de um
 * container sem rolagem — que não gera barra nenhuma e por isso passava
 * despercebido. Era assim que colunas de tabela e campos de formulário sumiam
 * pela borda sem nenhum sinal para o usuário.
 *
 * Reticências (`text-overflow: ellipsis`) são ignoradas: ali o corte é
 * intencional e visível.
 */
test('nenhuma tela corta conteúdo em nenhuma largura', async ({ page }) => {
  await page.goto('/');
  // MESMAS credenciais do login.spec.ts, e isso importa: o CI popula com
  // `db:seed` (Grupo Aurora), não com `db:seed:demo` (TechCell). Escrevi este
  // teste contra o meu banco local e ele passou aqui e caiu no CI — o login nem
  // acontecia, e o erro aparecia como "timeout de navegação", que não diz nada
  // sobre a causa.
  await page.getByPlaceholder('seu@email.com').fill(EMAIL);
  await page.getByPlaceholder('••••••••').fill(SENHA);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 15000 });

  const falhas: string[] = [];
  for (const rota of TELAS) {
    await page.goto(rota);
    await page.waitForTimeout(700);
    for (const w of LARGURAS) {
      await page.setViewportSize({ width: w, height: 900 });
      await page.waitForTimeout(350);
      // Transbordo do documento: conteúdo mais largo que a viewport = corte.
      const excesso = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      if (excesso > 2) falhas.push(`${rota} @${w}px transborda ${excesso}px`);

      // O corte que as capturas mostravam NÃO transborda a página: o conteúdo é
      // clipado dentro do card. Procura elementos com conteúdo maior que a caixa
      // e SEM rolagem — ou seja, dado inalcançável.
      const cortados = await page.evaluate(() => {
        const out: string[] = [];
        for (const el of Array.from(document.querySelectorAll('body *'))) {
          const e = el as HTMLElement;
          const excesso = e.scrollWidth - e.clientWidth;
          if (excesso <= 8 || e.clientWidth === 0) continue;
          const cs = getComputedStyle(e);
          if (cs.overflowX === 'auto' || cs.overflowX === 'scroll') continue; // rola: alcançável
          // Reticências são corte INTENCIONAL, com sinal visível para o usuário.
          if (cs.textOverflow === 'ellipsis') continue;
          const tag = e.tagName.toLowerCase();
          if (tag === 'html' || tag === 'body') continue;
          out.push(`${tag}.${(e.className || '').toString().slice(0, 20)}[${(e.textContent||'').trim().slice(0,22)}] +${excesso}px`);
        }
        return [...new Set(out)].slice(0, 4);
      });
      for (const c of cortados) falhas.push(`${rota} @${w}px CORTADO: ${c}`);
    }
  }
  console.log(falhas.length ? 'FALHAS:\n' + falhas.join('\n') : 'nenhum transbordo');
  expect(falhas, falhas.join('; ')).toHaveLength(0);
});
