import { createContext, useContext, useEffect, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

export interface TipoEstoqueResumo {
  id: string;
  slug: string;
  nome: string;
  plural: string | null;
  icone: string | null;
  corHex: string | null;
  exibirLocal: boolean;
  destacarZero: boolean;
  exigirValidade: boolean;
  layout: 'tabela' | 'grid';
  ordem: number;
  ativo: boolean;
  empresaId: string | null;
}

export interface GrupoConfig {
  id: string;
  nome: string;
  corAccent: string | null;
  slogan: string | null;
  logoUrl: string | null;
  modulosAtivos: string[];
  empresas: { id: string; nome: string; cnpj: string | null }[];
  tiposEstoque: TipoEstoqueResumo[];
}

interface GrupoState {
  grupo: GrupoConfig | null;
  carregando: boolean;
  refetch: () => void;
}

const GrupoContext = createContext<GrupoState | null>(null);

/**
 * Converte hex (#RRGGBB) para HSL — usado pra calcular variantes do accent.
 * Mantemos as variáveis CSS originais como fallback se hex for inválido.
 */
function aplicarAccent(hex: string | null | undefined) {
  if (!hex || !/^#[0-9a-fA-F]{6}$/.test(hex)) {
    // limpa overrides — volta ao default do tokens.css
    document.documentElement.style.removeProperty('--accent');
    document.documentElement.style.removeProperty('--accent-hover');
    document.documentElement.style.removeProperty('--accent-soft');
    document.documentElement.style.removeProperty('--accent-fg');
    return;
  }
  document.documentElement.style.setProperty('--accent', hex);
  document.documentElement.style.setProperty('--accent-hover', hex);
  document.documentElement.style.setProperty('--accent-soft', `${hex}26`); // ~15% alpha
  // texto sobre accent: branco simples (funciona para a maioria dos hex saturados)
  document.documentElement.style.setProperty('--accent-fg', '#ffffff');
}

export function GrupoProvider({ children }: { children: ReactNode }) {
  const { usuario, empresaSelecionada } = useAuth();
  const podeBuscar = !!usuario;
  // Empresa ativa influencia os tipos visíveis e os módulos ativos efetivos.
  const empresaAtivaId = empresaSelecionada?.id;

  const { data, isLoading, refetch } = useQuery({
    queryKey: ['grupo', 'config', empresaAtivaId],
    queryFn: async () =>
      (await api.get<GrupoConfig>('/admin/grupo', { params: { empresaId: empresaAtivaId } })).data,
    enabled: podeBuscar,
    staleTime: 60_000,
  });

  // Aplica accent customizado no documento
  useEffect(() => {
    aplicarAccent(data?.corAccent);
    return () => aplicarAccent(null); // restaura no logout
  }, [data?.corAccent]);

  return (
    <GrupoContext.Provider
      value={{
        grupo: data ?? null,
        carregando: isLoading,
        refetch: () => void refetch(),
      }}
    >
      {children}
    </GrupoContext.Provider>
  );
}

export function useGrupo() {
  const ctx = useContext(GrupoContext);
  if (!ctx) throw new Error('useGrupo deve ser usado dentro de <GrupoProvider>');
  return ctx;
}
