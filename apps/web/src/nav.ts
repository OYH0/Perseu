import { Icons } from './ui/icons';
import type { TipoEstoqueResumo } from './grupo/GrupoContext';

export interface NavItem {
  id: string;
  label: string;
  icon: keyof typeof Icons;
  iconColor?: string;
  path: string;
  badge?: { tone: 'danger' | 'warning' | 'accent' | 'info' | 'success'; text: string };
  // Módulo RBAC do item; se definido, só aparece se o usuário puder "visualizar".
  modulo?: string;
}

export interface NavSubgroup {
  id: string;
  label: string;
  items: NavItem[];
}

export interface NavGroup {
  id: string;
  label?: string;
  items: NavItem[];
  // Subseções por intenção (ex.: Financeiro → Operação / Cadastros / Análises).
  // Quando presente, a Sidebar renderiza sub-cabeçalhos; `items` fica vazio.
  subgroups?: NavSubgroup[];
}

const TODOS_OS_MODULOS_DEFAULT = ['estoque', 'pedidos', 'financeiro', 'crm', 'rh', 'alertas'] as const;

interface BuildNavInput {
  modulosAtivos?: string[];
  tiposEstoque?: TipoEstoqueResumo[];
  papel?: 'master' | 'admin' | 'staff';
  // RBAC por usuário: oculta itens cujo módulo o usuário não pode visualizar.
  // Ausente = não filtra (compat). master/DEV recebem () => true.
  podeModulo?: (modulo: string) => boolean;
}

/**
 * Gera a estrutura de navegação a partir da configuração do grupo.
 * - Se `modulosAtivos` for vazio ou indefinido, assume todos ligados (para grupos legados).
 * - Tipos de estoque vêm do banco; cada um vira item dentro do grupo "Estoque" com rota /estoque/:slug.
 * - Painel Master e Personalizar aparecem apenas para admin/master.
 */
export function buildNav(input: BuildNavInput = {}): NavGroup[] {
  const ativos = input.modulosAtivos && input.modulosAtivos.length > 0
    ? new Set(input.modulosAtivos)
    : new Set<string>(TODOS_OS_MODULOS_DEFAULT);

  const ehAdminOuMaster = input.papel === 'master' || input.papel === 'admin';

  const groups: NavGroup[] = [];

  // ── VISÃO GERAL — dashboard executivo do negócio: só para quem gerencia ──
  // Usuários operacionais (staff) não têm Visão Geral; entram direto no seu módulo.
  if (ehAdminOuMaster) {
    groups.push({
      id: 'home',
      items: [{ id: 'dashboard', label: 'Visão Geral', icon: 'home', path: '/' }],
    });
  }

  // ── FINANCEIRO — itens de uso diário no topo + subseções (Fluxo/Cadastros/Relatórios) ──
  // Reduz a quantidade de itens visíveis sem esconder funcionalidades.
  if (ativos.has('financeiro')) {
    groups.push({
      id: 'financeiro',
      label: 'Financeiro',
      // Topo: o que se abre todo dia.
      items: [
        { id: 'dashboard-exec', label: 'Dashboard', icon: 'barChart', path: '/financeiro/executivo' },
        { id: 'contas-pagar', label: 'Contas a Pagar', icon: 'creditCard', path: '/contas-a-pagar' },
        { id: 'contas-receber', label: 'Contas a Receber', icon: 'dollar', path: '/contas-a-receber' },
      ],
      subgroups: [
        {
          id: 'fin-fluxo',
          label: 'Fluxo', // tesouraria
          items: [
            { id: 'fluxo-caixa', label: 'Fluxo de Caixa', icon: 'activity', path: '/fluxo-caixa' },
            { id: 'conciliacao', label: 'Conciliação', icon: 'check', path: '/conciliacao' },
            { id: 'recorrencias', label: 'Recorrências', icon: 'calendar', path: '/recorrencias' },
          ],
        },
        {
          id: 'fin-cadastros',
          label: 'Cadastros', // base de lançamentos
          items: [
            { id: 'despesas', label: 'Despesas', icon: 'trendingDown', path: '/despesas' },
            { id: 'receitas', label: 'Receitas', icon: 'trending', path: '/receitas' },
            { id: 'centros-custo', label: 'Centros de Custo', icon: 'layers', path: '/centros-custo' },
          ],
        },
        {
          id: 'fin-relatorios',
          label: 'Relatórios', // onde se decide
          items: [
            { id: 'dre', label: 'DRE', icon: 'book', path: '/dre' },
            { id: 'relatorios', label: 'Relatórios Gerais', icon: 'chart', path: '/relatorios' },
          ],
        },
      ],
    });
  }

  // ── ESTOQUE — dinâmico a partir de TipoEstoque ──
  if (ativos.has('estoque')) {
    const itensEstoque: NavItem[] = [
      { id: 'inventario', label: 'Inventário', icon: 'layers', path: '/inventario' },
    ];

    // Compras (motor): documento do fornecedor → estoque + custo + financeiro (#68).
    if (ativos.has('pedidos')) {
      itensEstoque.push({ id: 'compras', label: 'Compras', icon: 'box', path: '/compras' });
    }

    // Fila de aprovação de perdas/ajustes — só gestor (admin/master)
    if (ehAdminOuMaster) {
      itensEstoque.push({ id: 'aprovacoes', label: 'Aprovações', icon: 'shield', path: '/aprovacoes' });
    }

    const tipos = (input.tiposEstoque ?? [])
      .filter((t) => t.ativo)
      .sort((a, b) => a.ordem - b.ordem);

    for (const t of tipos) {
      const icone = (t.icone && (t.icone in Icons) ? (t.icone as keyof typeof Icons) : 'package');
      const item: NavItem = {
        id: `estoque-${t.slug}`,
        label: t.nome,
        icon: icone,
        path: `/estoque/${t.slug}`,
      };
      if (t.corHex) item.iconColor = t.corHex;
      itensEstoque.push(item);
    }

    if (ativos.has('pedidos')) {
      itensEstoque.push({ id: 'pedidos', label: 'Pedidos', icon: 'cart', path: '/pedidos' });
    }
    if (ativos.has('alertas')) {
      itensEstoque.push({ id: 'alertas', label: 'Alertas', icon: 'bell', path: '/alertas' });
    }

    groups.push({
      id: 'estoque',
      label: 'Estoque',
      items: itensEstoque,
    });
  }

  // ── CRM / RH ──
  if (ativos.has('crm') || ativos.has('rh')) {
    const items: NavItem[] = [];
    if (ativos.has('crm')) {
      items.push({ id: 'leads', label: 'Leads', icon: 'users', path: '/leads' });
      items.push({ id: 'pipeline', label: 'Pipeline', icon: 'barChart', path: '/pipeline' });
      items.push({ id: 'clientes', label: 'Clientes', icon: 'users', path: '/clientes' });
      items.push({ id: 'fornecedores', label: 'Fornecedores', icon: 'truck', path: '/fornecedores' });
    }
    if (ativos.has('rh')) {
      items.push({ id: 'rh', label: 'RH / Equipe', icon: 'briefcase', path: '/rh' });
    }
    groups.push({ id: 'crm', label: 'CRM', items });
  }

  // ── SISTEMA ──
  // Personalização (tipos de estoque, categorias, branding, estrutura do grupo)
  // vive dentro do Painel Master e é exclusivo do papel master.
  const ehMaster = input.papel === 'master';
  const sistemaItems: NavItem[] = [
    { id: 'settings', label: 'Configurações', icon: 'settings', path: '/configuracoes' },
  ];
  // Backup/Restore é governança: visível a admin/master (a restauração em si é só master).
  if (ehAdminOuMaster) {
    sistemaItems.push({ id: 'backups', label: 'Backup', icon: 'shield', path: '/backups' });
  }
  if (ehMaster) {
    sistemaItems.push({ id: 'master', label: 'Administração do Grupo', icon: 'shield', path: '/master', badge: { tone: 'accent', text: 'PRO' } });
  }
  groups.push({ id: 'sistema', label: 'Sistema', items: sistemaItems });
  // Silenciamos a flag antiga que considerava admin no painel.
  void ehAdminOuMaster;

  // Nota (ADR-013): NÃO existe item "Plataforma" aqui. O DEV nem usa esta sidebar —
  // ele cai num shell próprio (PlataformaShell), interface separada do cliente.

  // ── RBAC por usuário: oculta o que ele não pode visualizar (espelha o backend) ──
  const pode = input.podeModulo;
  if (pode) {
    const passa = (groupId: string, item: NavItem): boolean => {
      const modulo = item.modulo ?? moduloDoItem(groupId, item.id);
      return !modulo || pode(modulo);
    };
    for (const g of groups) {
      g.items = g.items.filter((it) => passa(g.id, it));
      if (g.subgroups) {
        g.subgroups = g.subgroups
          .map((sg) => ({ ...sg, items: sg.items.filter((it) => passa(g.id, it)) }))
          .filter((sg) => sg.items.length > 0);
      }
    }
    // remove grupos que ficaram sem nenhum item visível
    return groups.filter((g) => g.items.length > 0 || (g.subgroups?.length ?? 0) > 0);
  }

  return groups;
}

/**
 * Primeira rota acessível (para a landing de quem não tem Visão Geral): primeiro
 * item do primeiro grupo (ignorando 'home'). Fallback: Configurações.
 */
export function primeiraRota(groups: NavGroup[]): string {
  for (const g of groups) {
    if (g.id === 'home') continue;
    const it = g.items[0] ?? g.subgroups?.[0]?.items[0];
    if (it) return it.path;
  }
  return '/configuracoes';
}

/** Módulo RBAC de um item a partir do grupo onde vive (home/sistema = sem módulo). */
function moduloDoItem(groupId: string, itemId: string): string | undefined {
  if (groupId === 'financeiro') return 'financeiro';
  if (groupId === 'estoque') return itemId === 'pedidos' ? 'pedidos' : itemId === 'alertas' ? 'alertas' : 'estoque';
  if (groupId === 'crm') return itemId === 'rh' ? 'rh' : 'crm';
  return undefined;
}

/** Resolve breadcrumb a partir da estrutura calculada. Aceita rotas dinâmicas /estoque/:slug. */
export function resolveCrumbs(
  pathname: string,
  groups: NavGroup[],
): { group: string; label: string } {
  for (const g of groups) {
    const found = g.items.find((i) => i.path === pathname);
    if (found) return { group: g.label ?? 'Home', label: found.label };
    // procura também nas subseções (ex.: Financeiro → Operação/Cadastros/Análises)
    for (const sg of g.subgroups ?? []) {
      const it = sg.items.find((i) => i.path === pathname);
      if (it) return { group: g.label ?? sg.label, label: it.label };
    }
  }
  // tenta match prefixado /estoque/:slug
  if (pathname.startsWith('/estoque/')) {
    const slug = pathname.replace('/estoque/', '');
    for (const g of groups) {
      const it = g.items.find((i) => i.path === `/estoque/${slug}`);
      if (it) return { group: g.label ?? 'Estoque', label: it.label };
    }
    return { group: 'Estoque', label: slug };
  }
  return { group: 'Home', label: 'Visão Geral' };
}
