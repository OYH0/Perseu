import { test, expect } from '@playwright/test';

const EMAIL = 'lucas@grupocamerino.com.br';
const SENHA = 'Churrasco@2026';

test.describe('Fluxo de login → dashboard', () => {
  test('redireciona para /login quando não autenticado', async ({ page, context }) => {
    await context.clearCookies();
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText('Companhia')).toBeVisible();
  });

  test('login válido leva ao dashboard e mostra KPIs', async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('seu@email.com').fill(EMAIL);
    await page.getByPlaceholder('••••••••').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar' }).click();

    await expect(page).toHaveURL('/');
    await expect(page.getByRole('heading', { name: 'Visão Geral' })).toBeVisible();
    // KPI cards. O rótulo é "Receita" (não "Receita hoje"): desde os KPIs por
    // período (ADR-017) o card segue o PeriodoContext, não o dia. `exact` evita
    // casar com "Receitas" do menu e cair no strict mode do Playwright.
    await expect(page.getByText('Receita', { exact: true })).toBeVisible();
    await expect(page.getByText(/Pedidos abertos/i)).toBeVisible();
  });

  test('credenciais inválidas exibem erro', async ({ page }) => {
    await page.goto('/login');
    // usa um email único pra evitar contaminação do bloqueio entre execuções
    await page.getByPlaceholder('seu@email.com').fill(`inexistente-${Date.now()}@test.com`);
    await page.getByPlaceholder('••••••••').fill('errada');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByText(/Credenciais inválidas/i)).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
  });
});

test.describe('Navegação após login', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/login');
    await page.getByPlaceholder('seu@email.com').fill(EMAIL);
    await page.getByPlaceholder('••••••••').fill(SENHA);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL('/');
  });

  test('navega para Contas e alterna para todas as despesas', async ({ page }) => {
    // "Despesas" deixou de ser item de sidebar: virou uma visão de Contas, porque
    // era o mesmo /despesas de "Contas a Pagar" com outro filtro.
    await page.getByRole('link', { name: 'Contas' }).first().click();
    await expect(page).toHaveURL('/contas');
    await expect(page.getByRole('heading', { name: 'Contas' })).toBeVisible();

    await page.getByRole('tab', { name: 'Todas as despesas' }).click();
    await expect(page).toHaveURL('/contas?v=despesas');
    // Banner de atrasadas (seed)
    await expect(page.getByText(/despesa.*atrasada.*meses anteriores/i)).toBeVisible();
  });

  test('link antigo /despesas continua funcionando (redirect)', async ({ page }) => {
    await page.goto('/despesas');
    await expect(page).toHaveURL('/contas?v=despesas');
  });

  test('navega para Pedidos e vê KPIs', async ({ page }) => {
    await page.getByRole('link', { name: 'Pedidos' }).first().click();
    await expect(page).toHaveURL('/pedidos');
    await expect(page.getByRole('heading', { name: 'Pedidos' })).toBeVisible();
    await expect(page.getByText(/Receita total/i)).toBeVisible();
  });

  test('navega para Clientes', async ({ page }) => {
    await page.getByRole('link', { name: 'Clientes' }).click();
    await expect(page).toHaveURL('/clientes');
    await expect(page.getByRole('heading', { name: 'Clientes' })).toBeVisible();
  });

  test('toggle de tema alterna dark/light', async ({ page }) => {
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-theme', 'dark');
    await page.getByTitle(/Modo (claro|escuro)/).click();
    await expect(html).toHaveAttribute('data-theme', 'light');
  });
});
