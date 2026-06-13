/**
 * Landing Perseu (#67) — JS mínimo, sem framework:
 * 1. Planos: o HTML já traz o catálogo estático (SEO/no-JS); aqui atualizamos
 *    com os planos REAIS cadastrados no sistema (GET /public/planos).
 * 2. Formulário de demonstração: POST /public/leads (salva lead no CRM).
 * 3. Navegação mobile + ano do footer.
 */

const API_BASE = (import.meta.env['VITE_API_URL'] as string | undefined) ?? '/api';

interface PlanoPublico {
  id: string;
  nome: string;
  descricao: string | null;
  precoMensal: number | null;
  maxEmpresas: number | null;
  maxTiposEstoque: number | null;
  maxUsuariosCrm: number | null;
  maxOperadoresPdv: number | null;
  apiLiberada: boolean;
  relatoriosAvancados: boolean;
  suportePrioritario: boolean;
}

/* ─── 1. Planos dinâmicos ─── */
async function atualizarPlanos(): Promise<void> {
  try {
    const r = await fetch(`${API_BASE}/public/planos`, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) return; // mantém o estático
    const { planos } = (await r.json()) as { planos: PlanoPublico[] };

    for (const p of planos) {
      const card = document.querySelector<HTMLElement>(`[data-plano="${p.id}"]`);
      if (!card) continue; // custom não tem card — fica no link "sob medida"

      const preco = card.querySelector('.plano-preco');
      if (preco && p.precoMensal != null) preco.innerHTML = `R$ ${p.precoMensal}<small>/mês</small>`;
      const desc = card.querySelector('.plano-desc');
      if (desc && p.descricao) desc.textContent = p.descricao;

      setLimite(card, 'empresas', p.maxEmpresas, 'empresa', 'empresas');
      setLimite(card, 'estoques', p.maxTiposEstoque, 'tipo de estoque', 'tipos de estoque');
      setLimite(card, 'usuarios', p.maxUsuariosCrm, 'usuário', 'usuários');
      setLimite(card, 'operadores', p.maxOperadoresPdv, 'operador de PDV', 'operadores de PDV');
      setFlag(card, 'api', p.apiLiberada, 'Acesso à API');
      setFlag(card, 'relatorios', p.relatoriosAvancados, 'Relatórios avançados');
      setFlag(card, 'suporte', p.suportePrioritario, 'Suporte prioritário');
    }
  } catch {
    /* API fora do ar — o conteúdo estático já cobre */
  }
}

function setLimite(card: HTMLElement, chave: string, valor: number | null, singular: string, plural: string): void {
  const li = card.querySelector(`[data-limite="${chave}"]`);
  if (!li) return;
  li.textContent = valor == null
    ? `✓ ${plural.charAt(0).toUpperCase()}${plural.slice(1)} ilimitados`
    : `✓ ${valor} ${valor === 1 ? singular : plural}`;
}

function setFlag(card: HTMLElement, chave: string, ativo: boolean, rotulo: string): void {
  const li = card.querySelector(`[data-flag="${chave}"]`);
  if (!li) return;
  li.textContent = `${ativo ? '✓' : '✗'} ${rotulo}`;
  li.classList.toggle('off', !ativo);
}

/* ─── 2. Formulário de demonstração ─── */
function configurarForm(): void {
  const form = document.getElementById('form-demo') as HTMLFormElement | null;
  const msg = document.getElementById('form-msg');
  const btn = document.getElementById('form-btn') as HTMLButtonElement | null;
  if (!form || !msg || !btn) return;

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    msg.className = 'form-msg';

    if (!form.reportValidity()) return;

    const dados = Object.fromEntries(new FormData(form).entries());
    btn.disabled = true;
    btn.textContent = 'Enviando…';

    try {
      const r = await fetch(`${API_BASE}/public/leads`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dados),
        signal: AbortSignal.timeout(8000),
      });
      if (!r.ok) {
        const corpo = (await r.json().catch(() => null)) as { error?: string } | null;
        throw new Error(corpo?.error ?? 'Não foi possível enviar. Tente de novo.');
      }
      form.reset();
      msg.textContent = '✅ Recebido! Entraremos em contato em até 1 dia útil para agendar sua demonstração.';
      msg.className = 'form-msg ok';
      btn.textContent = 'Enviado';
    } catch (err) {
      msg.textContent = err instanceof Error ? err.message : 'Não foi possível enviar. Tente de novo.';
      msg.className = 'form-msg erro';
      btn.disabled = false;
      btn.textContent = 'Solicitar demonstração';
    }
  });
}

/* ─── 3. Navegação mobile + ano ─── */
function configurarNav(): void {
  const toggle = document.getElementById('nav-toggle');
  const nav = document.getElementById('nav');
  if (toggle && nav) {
    toggle.addEventListener('click', () => {
      const aberta = nav.classList.toggle('aberta');
      toggle.setAttribute('aria-expanded', String(aberta));
    });
    nav.querySelectorAll('a').forEach((a) => a.addEventListener('click', () => nav.classList.remove('aberta')));
  }
  const ano = document.getElementById('ano');
  if (ano) ano.textContent = String(new Date().getFullYear());
}

configurarNav();
configurarForm();
void atualizarPlanos();
