import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from './layout/Sidebar';
import { Topbar } from './layout/Topbar';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { GrupoProvider, useGrupo } from './grupo/GrupoContext';
import { buildNav, primeiraRota } from './nav';
import { CommandPalette } from './layout/CommandPalette';
import { PeriodoProvider } from './periodo/PeriodoContext';
import { ScreenClientes } from './screens/Clientes';
import { ScreenFornecedores } from './screens/Fornecedores';
import { Leads } from './screens/Leads';
import { Pipeline } from './screens/Pipeline';
import { Recorrencias } from './screens/Recorrencias';
import { ScreenRH } from './screens/RH';
import { Dashboard } from './screens/Dashboard';
import { ContasShell } from './screens/financeiro/ContasShell';
import { FluxoShell } from './screens/financeiro/FluxoShell';
import { RelatoriosShell } from './screens/financeiro/RelatoriosShell';
import { EstoqueShell } from './screens/estoque/EstoqueShell';
import { DashboardExecutivo } from './screens/DashboardExecutivo';
import { Backups } from './screens/Backups';
import { Pedidos } from './screens/Pedidos';
import { Alertas } from './screens/Alertas';
import { Configuracoes } from './screens/Configuracoes';
import { Inventario } from './screens/Inventario';
import { Aprovacoes } from './screens/Aprovacoes';
import { Compras } from './screens/Compras';
import { PainelMaster } from './screens/PainelMaster';
import { PlataformaShell } from './screens/plataforma/Shell';
import { Login } from './screens/Login';
import { AceitarConvite } from './screens/AceitarConvite';

type Theme = 'dark' | 'light';

export function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/aceitar-convite" element={<AceitarConvite />} />
        <Route path="/*" element={<Protected />} />
      </Routes>
    </AuthProvider>
  );
}

function Protected() {
  const { usuario, carregando } = useAuth();
  const location = useLocation();

  if (carregando) {
    return (
      <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-3)' }}>
        Carregando…
      </div>
    );
  }
  if (!usuario) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  // ADR-013: DEV cai num painel de PLATAFORMA próprio e enxuto — interface separada,
  // sem os módulos operacionais do cliente (estoque/financeiro/CRM) nem GrupoProvider.
  if (usuario.papelSistema === 'dev') {
    return <PlataformaShell />;
  }
  return (
    <GrupoProvider>
      <PeriodoProvider>
        <Shell />
      </PeriodoProvider>
    </GrupoProvider>
  );
}

/**
 * Landing de "/": gestores (master/admin/DEV) veem a Visão Geral (dashboard
 * executivo); usuários operacionais caem direto no primeiro módulo que acessam.
 */
function RotaInicial() {
  const { usuario, empresaSelecionada, podeModulo } = useAuth();
  const { grupo } = useGrupo();
  const ehGestor =
    empresaSelecionada?.papel === 'master' ||
    empresaSelecionada?.papel === 'admin' ||
    usuario?.papelSistema === 'dev';
  if (ehGestor) return <Dashboard />;
  const groups = buildNav({
    modulosAtivos: grupo?.modulosAtivos,
    tiposEstoque: grupo?.tiposEstoque,
    papel: usuario?.papel,
    podeModulo,
  });
  return <Navigate to={primeiraRota(groups)} replace />;
}

function Shell() {
  const { usuario, signOut } = useAuth();
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem('theme') as Theme) ?? 'dark');
  const [collapsed, setCollapsed] = useState<boolean>(() => localStorage.getItem('sidebar-collapsed') === 'true');
  // drawer da sidebar em telas pequenas (CSS controla a exibição)
  const [menuAberto, setMenuAberto] = useState(false);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', String(collapsed));
  }, [collapsed]);

  return (
    <div style={{ display: 'flex', height: '100vh', overflow: 'hidden' }}>
      <CommandPalette />
      {/* Em telas pequenas a sidebar vira drawer: o overlay fecha ao tocar fora. */}
      {menuAberto && <div className="app-overlay" onClick={() => setMenuAberto(false)} />}
      <Sidebar
        collapsed={collapsed}
        onToggle={() => setCollapsed((c) => !c)}
        userName={usuario!.nome}
        mobileOpen={menuAberto}
        onNavigate={() => setMenuAberto(false)}
      />
      <main style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
        <Topbar
          onOpenMenu={() => setMenuAberto((v) => !v)}
          userName={usuario!.nome}
          theme={theme}
          onToggleTheme={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          onSignOut={signOut}
        />
        <div className="app-content" style={{ flex: 1, overflow: 'auto', padding: 18 }}>
          <Routes>
            <Route path="/" element={<RotaInicial />} />
            {/* Financeiro: 4 destinos; cada um agrupa as visões que eram itens soltos de menu. */}
            <Route path="/contas" element={<ContasShell />} />
            <Route path="/fluxo-caixa" element={<FluxoShell />} />
            <Route path="/relatorios" element={<RelatoriosShell />} />
            {/* Caminhos antigos seguem válidos: link salvo e memória muscular não quebram. */}
            <Route path="/contas-a-pagar" element={<Navigate to="/contas" replace />} />
            <Route path="/contas-a-receber" element={<Navigate to="/contas?v=a-receber" replace />} />
            <Route path="/despesas" element={<Navigate to="/contas?v=despesas" replace />} />
            <Route path="/receitas" element={<Navigate to="/contas?v=receitas" replace />} />
            <Route path="/conciliacao" element={<Navigate to="/fluxo-caixa?v=conciliacao" replace />} />
            <Route path="/dre" element={<Navigate to="/relatorios" replace />} />
            <Route path="/centros-custo" element={<Navigate to="/relatorios?v=centros" replace />} />
            <Route path="/financeiro/executivo" element={<DashboardExecutivo />} />
            <Route path="/backups" element={<Backups />} />
            <Route path="/recorrencias" element={<Recorrencias />} />
            <Route path="/inventario" element={<Inventario />} />
            <Route path="/aprovacoes" element={<Aprovacoes />} />
            {/* Rotas antigas redirecionam para slugs dinâmicos (compat de bookmarks) */}
            <Route path="/camara-fria" element={<Navigate to="/estoque/camara-fria" replace />} />
            <Route path="/camara-refrigerada" element={<Navigate to="/estoque/camara-refrigerada" replace />} />
            <Route path="/estoque-seco" element={<Navigate to="/estoque/estoque-seco" replace />} />
            <Route path="/bebidas" element={<Navigate to="/estoque/bebidas" replace />} />
            <Route path="/descartaveis" element={<Navigate to="/estoque/descartaveis" replace />} />
            <Route path="/pedidos" element={<Pedidos />} />
            <Route path="/compras" element={<Compras />} />
            <Route path="/alertas" element={<Alertas />} />
            <Route path="/clientes" element={<ScreenClientes />} />
            <Route path="/fornecedores" element={<ScreenFornecedores />} />
            <Route path="/leads" element={<Leads />} />
            <Route path="/pipeline" element={<Pipeline />} />
            <Route path="/rh" element={<ScreenRH />} />
            <Route path="/configuracoes" element={<Configuracoes />} />
            <Route path="/master" element={<PainelMaster />} />
            {/* /personalizar foi absorvido pelo /master (tabs internas) */}
            <Route path="/personalizar" element={<Navigate to="/master" replace />} />
            <Route path="/estoque" element={<EstoqueShell />} />
            <Route path="/estoque/:slug" element={<EstoqueShell />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

