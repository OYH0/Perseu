import { useEffect, useState } from 'react';
import { Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { Sidebar } from './layout/Sidebar';
import { Topbar } from './layout/Topbar';
import { AuthProvider, useAuth } from './auth/AuthContext';
import { GrupoProvider, useGrupo } from './grupo/GrupoContext';
import { buildNav, primeiraRota } from './nav';
import { CommandPalette } from './layout/CommandPalette';
import { PeriodoProvider } from './periodo/PeriodoContext';
import { EstoqueDinamico } from './screens/EstoqueDinamico';
import { ScreenClientes } from './screens/Clientes';
import { ScreenFornecedores } from './screens/Fornecedores';
import { Leads } from './screens/Leads';
import { Pipeline } from './screens/Pipeline';
import { Recorrencias } from './screens/Recorrencias';
import { ScreenRH } from './screens/RH';
import { Dashboard } from './screens/Dashboard';
import { Despesas } from './screens/Despesas';
import { DashboardExecutivo } from './screens/DashboardExecutivo';
import { ContasPagar } from './screens/ContasPagar';
import { ContasReceber } from './screens/ContasReceber';
import { FluxoCaixa } from './screens/FluxoCaixa';
import { Conciliacao } from './screens/Conciliacao';
import { CentrosCusto } from './screens/CentrosCusto';
import { Backups } from './screens/Backups';
import { Pedidos } from './screens/Pedidos';
import { Relatorios } from './screens/Relatorios';
import { DRE } from './screens/DRE';
import { Receitas } from './screens/Receitas';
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
            <Route path="/despesas" element={<Despesas />} />
            <Route path="/receitas" element={<Receitas />} />
            <Route path="/financeiro/executivo" element={<DashboardExecutivo />} />
            <Route path="/contas-a-pagar" element={<ContasPagar />} />
            <Route path="/contas-a-receber" element={<ContasReceber />} />
            <Route path="/fluxo-caixa" element={<FluxoCaixa />} />
            <Route path="/conciliacao" element={<Conciliacao />} />
            <Route path="/centros-custo" element={<CentrosCusto />} />
            <Route path="/backups" element={<Backups />} />
            <Route path="/relatorios" element={<Relatorios />} />
            <Route path="/dre" element={<DRE />} />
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
            <Route path="/estoque/:slug" element={<EstoqueDinamico />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </div>
      </main>
    </div>
  );
}

