import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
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
}

const AuthContext = createContext<AuthState | null>(null);

const ACCESS_KEY = 'access_token';
const REFRESH_KEY = 'refresh_token';
const USUARIO_KEY = 'usuario';
const EMPRESA_KEY = 'empresa_selecionada';

let isRefreshing = false;

function persistir(usuario: Usuario | null, access?: string, refresh?: string) {
  if (usuario) localStorage.setItem(USUARIO_KEY, JSON.stringify(usuario));
  else localStorage.removeItem(USUARIO_KEY);
  if (access) localStorage.setItem(ACCESS_KEY, access);
  if (refresh) localStorage.setItem(REFRESH_KEY, refresh);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [empresaSelecionada, setEmpresaSel] = useState<EmpresaResumo | null>(null);
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    const raw = localStorage.getItem(USUARIO_KEY);
    if (raw) {
      try {
        const u = JSON.parse(raw) as Usuario;
        setUsuario(u);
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
        if (status === 401 && !original?._retry && !isRefreshing && !ehRotaAuth) {
          isRefreshing = true;
          original._retry = true;
          try {
            const refresh = localStorage.getItem(REFRESH_KEY);
            if (!refresh) throw new Error('no refresh');
            const { data } = await api.post('/auth/refresh', { refreshToken: refresh });
            localStorage.setItem(ACCESS_KEY, data.accessToken);
            original.headers.Authorization = `Bearer ${data.accessToken}`;
            isRefreshing = false;
            return api(original);
          } catch {
            isRefreshing = false;
            persistir(null);
            setUsuario(null);
            setEmpresaSel(null);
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
    const padrao = u.empresas[0] ?? null;
    setEmpresaSel(padrao);
    if (padrao) localStorage.setItem(EMPRESA_KEY, padrao.id);
    return {};
  };

  const signOut = async () => {
    const refresh = localStorage.getItem(REFRESH_KEY);
    try {
      if (refresh) await api.post('/auth/logout', { refreshToken: refresh });
    } catch {
      /* ignora */
    }
    localStorage.removeItem(ACCESS_KEY);
    localStorage.removeItem(REFRESH_KEY);
    localStorage.removeItem(USUARIO_KEY);
    localStorage.removeItem(EMPRESA_KEY);
    setUsuario(null);
    setEmpresaSel(null);
  };

  const setEmpresa = (id: string) => {
    const e = usuario?.empresas.find((x) => x.id === id) ?? null;
    setEmpresaSel(e);
    if (e) localStorage.setItem(EMPRESA_KEY, e.id);
  };

  return (
    <AuthContext.Provider
      value={{ usuario, empresaSelecionada, carregando, signIn, signOut, setEmpresa }}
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
