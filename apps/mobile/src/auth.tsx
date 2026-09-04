/**
 * Contexto de autenticação do app mobile.
 * Login real contra a API, tokens em secure-store, empresa selecionada persistida.
 */
import React, { createContext, useContext, useEffect, useState, useCallback, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import * as SecureStore from 'expo-secure-store';
import { api, setTokens, clearTokens, loadTokens } from './api';
import { registrarPushToken, limparPushToken, prepararNotificacoes } from './notifications';

export type Papel = 'master' | 'admin' | 'staff';

export interface EmpresaRef {
  id: string;
  nome: string;
  papel: string;
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  papel: Papel;
  empresas: EmpresaRef[];
}

interface LoginResponse {
  accessToken: string;
  refreshToken: string;
  usuario: Usuario;
}

type Status = 'loading' | 'authed' | 'guest';

interface AuthValue {
  status: Status;
  usuario: Usuario | null;
  empresas: EmpresaRef[];
  empresaSelecionada: EmpresaRef | null;
  login: (email: string, senha: string) => Promise<void>;
  logout: () => Promise<void>;
  selecionarEmpresa: (id: string) => void;
}

const USER_KEY = 'usuario_json';
const EMPRESA_KEY = 'empresa_id';

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>('loading');
  const [usuario, setUsuario] = useState<Usuario | null>(null);
  const [empresaId, setEmpresaId] = useState<string | null>(null);

  // Restaura sessão ao abrir o app
  useEffect(() => {
    (async () => {
      try {
        const { accessToken } = await loadTokens();
        const userJson = await SecureStore.getItemAsync(USER_KEY);
        const savedEmpresa = await SecureStore.getItemAsync(EMPRESA_KEY);
        if (accessToken && userJson) {
          const u = JSON.parse(userJson) as Usuario;
          setUsuario(u);
          setEmpresaId(savedEmpresa ?? u.empresas[0]?.id ?? null);
          setStatus('authed');
          void prepararNotificacoes(); // permissão + banner local (vale em Expo Go)
          registrarPushToken().catch(() => undefined); // push remoto: só em build real
        } else {
          setStatus('guest');
        }
      } catch {
        setStatus('guest');
      }
    })();
  }, []);

  const login = useCallback(async (email: string, senha: string) => {
    const { data } = await api.post<LoginResponse>('/auth/login', { email, senha });
    await setTokens(data.accessToken, data.refreshToken);
    await SecureStore.setItemAsync(USER_KEY, JSON.stringify(data.usuario));
    const first = data.usuario.empresas[0]?.id ?? null;
    if (first) await SecureStore.setItemAsync(EMPRESA_KEY, first);
    setUsuario(data.usuario);
    setEmpresaId(first);
    setStatus('authed');
    void prepararNotificacoes(); // permissão + banner local (vale em Expo Go)
    registrarPushToken().catch(() => undefined); // push remoto: só em build real
  }, []);

  const logout = useCallback(async () => {
    await limparPushToken().catch(() => undefined); // antes de limpar o token de acesso
    await clearTokens();
    await SecureStore.deleteItemAsync(USER_KEY);
    await SecureStore.deleteItemAsync(EMPRESA_KEY);
    // O processo nativo não reinicia no logout: sem isto, o cache do TanStack (gcTime
    // padrão) seguia servindo dados do usuário anterior para o próximo que entrasse.
    qc.clear();
    setUsuario(null);
    setEmpresaId(null);
    setStatus('guest');
  }, [qc]);

  const selecionarEmpresa = useCallback((id: string) => {
    setEmpresaId(id);
    SecureStore.setItemAsync(EMPRESA_KEY, id).catch(() => undefined);
  }, []);

  const empresas = usuario?.empresas ?? [];
  const empresaSelecionada = empresas.find((e) => e.id === empresaId) ?? empresas[0] ?? null;

  return (
    <AuthContext.Provider value={{ status, usuario, empresas, empresaSelecionada, login, logout, selecionarEmpresa }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de <AuthProvider>');
  return ctx;
}
