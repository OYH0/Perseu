import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';

export interface EmpresaResumo {
  id: string;
  nome: string;
  papel: 'master' | 'admin' | 'staff';
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: 'master' | 'admin' | 'staff';
  papelSistema?: 'dev' | 'suporte' | 'auditoria' | null; // plataforma (ADR-013); null = cliente
  empresas: EmpresaResumo[];
}

interface AuthState {
  usuario: Usuario | null;
  empresaSelecionada: EmpresaResumo | null;
  carregando: boolean;
  signIn: (email: string, senha: string, totpCode?: string) => Promise<{ requires2FA?: boolean }>;
  signOut: () => Promise<void>;
  setEmpresa: (id: string) => void;
  /**
   * Reconstrói as claims (novo access token) e recarrega a lista de empresas do banco.
   * Necessário quando uma ação CRIA uma empresa para o usuário — restaurar backup, por
   * exemplo: a lista do seletor vem do JWT/localStorage, então nenhuma invalidação de
   * query fazia a empresa nova aparecer, e o usuário concluía que a restauração falhou.
   */
  recarregarEmpresas: () => Promise<void>;
  /** RBAC no front: o usuário pode executar a ação no módulo da empresa ativa? */
  podeAcao: (modulo: string, acao: 'visualizar' | 'criar' | 'editar' | 'excluir' | 'exportar') => boolean;
  /** Atalho: pode visualizar o módulo (usado para esconder telas/itens de menu). */
  podeModulo: (modulo: string) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';
const USUARIO_KEY = 'usuario';
const EMPRESA_KEY = 'empresa_selecionada';

// Promise do refresh em curso. Antes era um booleano `isRefreshing` SEM fila: quem
// tomasse 401 durante um refresh já em andamento caía direto no reject — o Dashboard
// dispara 4 queries em paralelo, então na expiração do token uma renovava e as outras
// três morriam de vez, exigindo F5. Agora todas aguardam a MESMA promise e repetem.
let refreshEmCurso: Promise<string> | null = null;

// permissões por empresa → módulo → ações, lidas do JWT (fonte: backend).
type MapaPermissoes = Record<string, Record<string, string[]>>;

/** Decodifica o payload do JWT (sem validar assinatura — só p/ ler claims no front). */
function lerPermissoesJwt(token: string | null): MapaPermissoes {
  if (!token) return {};
  try {
    const base = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/') ?? '';
    const payload = JSON.parse(atob(base)) as { permissoes?: MapaPermissoes };
    return payload.permissoes ?? {};
  } catch {
    return {};
  }
}

function persistir(usuario: Usuario | null, access?: string, refresh?: string) {
  if (usuario) {
    localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
  } else {
    // Sair SEM apagar os tokens deixava o access_token (stateless, 8h) no disco: o
    // logout forçado do interceptor levava a UI para /login e o Bearer continuava
    // válido no DevTools de quem sentasse depois.
    localStorage.removeItem(USUARIO_KEY);
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(EMPRESA_KEY);
  }
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  // O QueryClientProvider está acima deste provider (main.tsx), então dá para limpar o
  // cache daqui. Sem isso o cache sobrevivia ao logout — a página não recarrega, o
  // client é criado uma vez fora da árvore de auth — e chaves como ['admin','usuarios']
  // ou ['auth','sessoes'], que não carregam empresaId nem usuário, eram servidas do
  // cache para o PRÓXIMO usuário logado na mesma aba (dentro do staleTime, sem nem
  // refazer o request). Numa estação compartilhada isso é vazamento cross-tenant.
  const qc = useQueryClient();
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [empresaSelecionada, setEmpresaSel] = useState<EmpresaResumo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [permissoes, setPermissoes] = useState<MapaPermissoes>(() => lerPermissoesJwt(localStorage.getItem(ACCESS_KEY)));

  useEffect(() => {
    const raw = localStorage.getItem(USUARIO_KEY);
    if (raw) {
      try {
        const u = JSON.parse(raw) as Usuario;
        setUsuario(u);
        setPermissoes(lerPermissoesJwt(localStorage.getItem(ACCESS_KEY)));
        const empresaId = localStorage.getItem(EMPRESA_KEY);
        const empresa = u.empresas.find((e) => e.id === empresaId) ?? u.empresas[0] ?? null;
        setEmpresaSel(empresa);
      } catch {
        /* token corrupto — ignora */
      }
    }
    setCarregando(false);
  }, []);

  // Interceptor de resposta: tenta refresh em 401
  useEffect(() => {
    const id = api.interceptors.response.use(
      (r) => r,
      async (error) => {
        const status = error?.response?.status;
        const original = error.config;
        const url: string = original?.url ?? '';
        // Não tentar refresh nas próprias rotas de auth (login/refresh/logout)
        const ehRotaAuth = url.includes('/auth/login') || url.includes('/auth/refresh') || url.includes('/auth/logout');
        if (status === 401 && !original?._retry && !ehRotaAuth) {
          original._retry = true;
          try {
            refreshEmCurso ??= (async () => {
              const refresh = localStorage.getItem(REFRESH_KEY);
              if (!refresh) throw new Error('no refresh');
              const { data } = await api.post('/auth/refresh', { refreshToken: refresh });
              localStorage.setItem(ACCESS_KEY, data.accessToken);
              return data.accessToken as string;
            })().finally(() => {
              refreshEmCurso = null;
            });
            const novoToken = await refreshEmCurso;
            original.headers.Authorization = `Bearer ${novoToken}`;
            return api(original);
          } catch {
            persistir(null);
            qc.clear();
            setUsuario(null);
            setEmpresaSel(null);
            setPermissoes({});
            window.location.assign('/login');
          }
        }
        return Promise.reject(error);
      },
    );
    return () => api.interceptors.response.eject(id);
  }, []);

  const signIn = async (email: string, senha: string, totpCode?: string) => {
    const { data } = await api.post('/auth/login', { email, senha, totpCode });
    if (data.requires2FA) return { requires2FA: true };

    const u: Usuario = data.usuario;
    persistir(u, data.accessToken, data.refreshToken);
    setUsuario(u);
    setPermissoes(lerPermissoesJwt(data.accessToken));
    const padrao = u.empresas[0] ?? null;
    setEmpresaSel(padrao);
    if (padrao) localStorage.setItem(EMPRESA_KEY, padrao.id);
    return {};
  };

  const recarregarEmpresas = async () => {
    const refresh = localStorage.getItem(REFRESH_KEY);
    if (refresh) {
      const { data } = await api.post('/auth/refresh', { refreshToken: refresh });
      localStorage.setItem(ACCESS_KEY, data.accessToken);
      setPermissoes(lerPermissoesJwt(data.accessToken));
    }
    const { data: me } = await api.get<{ empresas: { empresaId: string; papel: EmpresaResumo['papel']; empresa: { nome: string } }[] }>('/auth/me');
    setUsuario((atual) => {
      if (!atual) return atual;
      const novo: Usuario = {
        ...atual,
        empresas: me.empresas.map((ue) => ({ id: ue.empresaId, nome: ue.empresa.nome, papel: ue.papel })),
      };
      persistir(novo);
      return novo;
    });
  };

  const signOut = async () => {
    const refresh = localStorage.getItem(REFRESH_KEY);
    try {
      if (refresh) await api.post('/auth/logout', { refreshToken: refresh });
    } catch {
      /* ignora */
    }
    persistir(null);
    qc.clear(); // nenhum dado do tenant anterior sobrevive à troca de usuário
    setUsuario(null);
    setEmpresaSel(null);
    setPermissoes({});
  };

  const setEmpresa = (id: string) => {
    const e = usuario?.empresas.find((x) => x.id === id) ?? null;
    setEmpresaSel(e);
    if (e) localStorage.setItem(EMPRESA_KEY, e.id);
  };

  /** master/DEV podem tudo; demais dependem da ação no módulo da empresa ativa. */
  const podeAcao = (modulo: string, acao: 'visualizar' | 'criar' | 'editar' | 'excluir' | 'exportar'): boolean => {
    if (usuario?.papelSistema === 'dev') return true;
    if (empresaSelecionada?.papel === 'master') return true;
    const emp = empresaSelecionada?.id;
    if (!emp) return true; // sem empresa ativa: não filtra
    const perms = permissoes[emp];
    if (!perms) return true; // sem mapa (defensivo): backend continua sendo a fonte da verdade
    const liberado = (acoes?: string[]) => !!acoes && (acoes.includes('*') || acoes.includes(acao));
    return liberado(perms['*']) || liberado(perms[modulo]);
  };
  const podeModulo = (modulo: string): boolean => podeAcao(modulo, 'visualizar');

  return (
    <AuthContext.Provider
      value={{ usuario, empresaSelecionada, carregando, signIn, signOut, setEmpresa, recarregarEmpresas, podeAcao, podeModulo }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  return ctx;
}
