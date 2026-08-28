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
 * - Tipos de estoque NÃO viram itens de menu (ADR de IA, ago/2026): o item "Estoque"
 *   é único e os tipos são filtro dentro da tela (`EstoqueShell`).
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

  // ── FINANCEIRO — 4 destinos, um por pergunta que o usuário faz ──
  // Eram 11 itens (3 no topo + 8 sob os subcabeçalhos Fluxo/Cadastros/Relatórios).
  // Dois deles batiam no MESMO endpoint: "Contas a Pagar" e "Despesas" são
  // `/despesas` com filtros diferentes — o menu obrigava a escolher entre duas
  // portas para o mesmo dado. Agora cada destino é uma pergunta, e os recortes
  // viraram segmentos dentro da tela (ver screens/financeiro/*Shell.tsx).
  if (ativos.has('financeiro')) {
    groups.push({
      id: 'financeiro',
      label: 'Financeiro',
      items: [
        { id: 'contas', label: 'Contas', icon: 'creditCard', path: '/contas' },
        { id: 'fluxo-caixa', label: 'Fluxo de Caixa', icon: 'activity', path: '/fluxo-caixa' },
        { id: 'relatorios', label: 'Relatórios', icon: 'chart', path: '/relatorios' },
        { id: 'recorrencias', label: 'Recorrências', icon: 'calendar', path: '/recorrencias' },
      ],
    });
  }

  // ── ESTOQUE — um destino; os tipos viram filtro dentro da tela ──
  // Antes cada TipoEstoque cadastrado virava item de sidebar: a navegação crescia
  // com o cadastro do cliente. O item aponta para /estoque e o shell escolhe o
  // primeiro tipo (ver screens/estoque/EstoqueShell.tsx).
  if (ativos.has('estoque')) {
    const itensEstoque: NavItem[] = [
      { id: 'estoque', label: 'Estoque', icon: 'package', path: '/estoque' },
      { id: 'inventario', label: 'Inventário', icon: 'layers', path: '/inventario' },
    ];

    // Compras (motor): documento do fornecedor → estoque + custo + financeiro (#68).
    if (ativos.has('pedidos')) {
      itensEstoque.push({ id: 'compras', label: 'Compras', icon: 'box', path: '/compras' });
      itensEstoque.push({ id: 'pedidos', label: 'Pedidos', icon: 'cart', path: '/pedidos' });
    }
    // Fila de aprovação de perdas/ajustes — só gestor (admin/master)
    if (ehAdminOuMaster) {
      itensEstoque.push({ id: 'aprovacoes', label: 'Aprovações', icon: 'shield', path: '/aprovacoes' });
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
  tiposEstoque?: TipoEstoqueResumo[],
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
  // /estoque/:slug — o tipo não é item de menu, então o nome vem do grupo.
  if (pathname.startsWith('/estoque/')) {
    const slug = pathname.replace('/estoque/', '');
    const tipo = tiposEstoque?.find((t) => t.slug === slug);
    return { group: 'Estoque', label: tipo?.nome ?? slug };
  }
  return { group: 'Home', label: 'Visão Geral' };
}
