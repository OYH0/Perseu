import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Badge, Button, Card, KPI, PageHeader, Select } from '../ui/primitives';
import { Icons } from '../ui/icons';
import { formatarRelativo } from '@perseu/shared';
import { api, type Paginated } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

type Severidade = 'critico' | 'atencao' | 'info';
type Fonte = 'estoque' | 'financeiro' | 'integracao';

interface AlertaApi {
  id: string;
  empresaId: string;
  severidade: Severidade;
  fonte: Fonte;
  titulo: string;
  descricao: string;
  referenciaId: string | null;
  lido: boolean;
  geradoEm: string;
}

interface AlertasResp extends Paginated<AlertaApi> {
  naoLidos: number;
  criticosNaoLidos: number;
}

const SEV_TONE: Record<Severidade, 'danger' | 'warning' | 'info'> = {
  critico: 'danger',
  atencao: 'warning',
  info: 'info',
};
const SEV_LABEL: Record<Severidade, string> = {
  critico: 'Crítico',
  atencao: 'Atenção',
  info: 'Info',
};

export function Alertas() {
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id ?? '';
  const [filtroSev, setFiltroSev] = useState<'Todas' | Severidade>('Todas');
  // Abre em "não lidos" de propósito: "Marcar todos lidos" com a lista em "Todas"
  // apenas esmaecia os cartões e não tirava nada da tela — parecia que o botão não
  // fazia nada. Alerta lido continua existindo, a um clique de distância no filtro.
  const [filtroLido, setFiltroLido] = useState<'Todas' | 'lidos' | 'nao-lidos'>('nao-lidos');
  const qc = useQueryClient();

  const listQuery = useQuery({
    queryKey: ['alertas', 'list', empresaId, filtroSev, filtroLido],
    queryFn: async () =>
      (
        await api.get<AlertasResp>('/alertas', {
          params: {
            empresaId,
            severidade: filtroSev !== 'Todas' ? filtroSev : undefined,
            lido: filtroLido === 'lidos' ? 'true' : filtroLido === 'nao-lidos' ? 'false' : undefined,
            pageSize: 200,
          },
        })
      ).data,
    enabled: !!empresaId,
  });

  const marcarLido = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/alertas/${id}/lido`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alertas'] }),
  });
  const marcarTodos = useMutation({
    mutationFn: async () =>
      (await api.patch('/alertas/marcar-todos-lidos', null, { params: { empresaId } })).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alertas'] }),
  });

  const data = listQuery.data?.data ?? [];
  const counts = {
    critico: data.filter((a) => a.severidade === 'critico').length,
    atencao: data.filter((a) => a.severidade === 'atencao').length,
    info: data.filter((a) => a.severidade === 'info').length,
    total: data.length,
  };

  return (
    <div className="fade-in">
      <PageHeader
        icon={<Icons.bell size={19} />}
        title="Alertas de Vencimento"
        subtitle="Produtos próximos da validade e faturas em atraso"
        accent="var(--warning)"
        actions={
          <>
            {/* Configuração de regras não existe no backend. Fica visivelmente
                desabilitado com o motivo, como o "Entrar" de Grupos — botão que
                parece clicável e não faz nada é pior que botão desligado. */}
            <Button icon={<Icons.settings size={13} />} variant="ghost" disabled title="Configuração de regras de alerta ainda não disponível">
              Regras de alerta
            </Button>
            <Button
              icon={<Icons.check size={13} />}
              variant="primary"
              onClick={() => marcarTodos.mutate()}
              disabled={marcarTodos.isPending || (listQuery.data?.naoLidos ?? 0) === 0}
            >
              Marcar todos lidos
            </Button>
          </>
        }
      />

      <div className="grid-4" style={{ gap: 10, marginBottom: 12 }}>
        <KPI label="Críticos" value={counts.critico} sub="ação imediata" icon={<Icons.bell size={13} />} tone="danger" />
        <KPI label="Atenção" value={counts.atencao} sub="próximos dias" icon={<Icons.calendar size={13} />} tone="warning" />
        <KPI label="Informativos" value={counts.info} sub="acompanhar" icon={<Icons.bell size={13} />} tone="info" />
        <KPI label="Total" value={counts.total} sub={`${listQuery.data?.naoLidos ?? 0} não lidos`} icon={<Icons.bell size={13} />} tone="neutral" />
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 12 }}>
        <Select
          value={filtroSev}
          options={['Todas', 'critico', 'atencao', 'info']}
          onChange={(v) => setFiltroSev(v as 'Todas' | Severidade)}
          style={{ width: 140 }}
        />
        <Select
          value={filtroLido}
          options={['Todas', 'lidos', 'nao-lidos']}
          onChange={(v) => setFiltroLido(v as 'Todas' | 'lidos' | 'nao-lidos')}
          style={{ width: 160 }}
        />
      </div>

      {listQuery.isLoading && <Empty texto="Carregando…" />}
      {listQuery.isError && <Empty texto="Não foi possível carregar alertas" />}
      {listQuery.data && data.length === 0 && (
        <Empty texto={filtroLido === 'nao-lidos' ? 'Nenhum alerta pendente. Tudo em dia.' : 'Nenhum alerta no momento.'} />
      )}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {data.map((a) => (
          <Card key={a.id} padding={0} style={{ opacity: a.lido ? 0.6 : 1 }}>
            <div
              style={{
                padding: '12px 16px',
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                borderLeft: `3px solid var(--${SEV_TONE[a.severidade]})`,
              }}
            >
              <span
                style={{
                  width: 36,
                  height: 36,
                  borderRadius: 8,
                  background: `var(--${SEV_TONE[a.severidade]}-soft)`,
                  color: `var(--${SEV_TONE[a.severidade]})`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {a.fonte === 'financeiro' ? <Icons.dollar size={17} /> : a.fonte === 'integracao' ? <Icons.globe size={17} /> : <Icons.snowflake size={17} />}
              </span>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 2 }}>
                  <span className="truncar" title={a.titulo} style={{ fontSize: 15, fontWeight: 600 }}>{a.titulo}</span>
                  <Badge tone={SEV_TONE[a.severidade]} dot>
                    {SEV_LABEL[a.severidade]}
                  </Badge>
                  <Badge tone="neutral">{a.fonte === 'financeiro' ? 'Despesa' : a.fonte === 'integracao' ? 'Integração PDV' : 'Estoque'}</Badge>
                </div>
                <div className="truncar" title={a.descricao} style={{ fontSize: 13, color: 'var(--fg-3)' }}>{a.descricao}</div>
              </div>
              <span style={{ fontSize: 13, color: 'var(--fg-3)', minWidth: 36, textAlign: 'right' }}>
                {formatarRelativo(a.geradoEm)}
              </span>
              {!a.lido && (
                <Button variant="ghost" size="sm" onClick={() => marcarLido.mutate(a.id)}>
                  Marcar lido
                </Button>
              )}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function Empty({ texto }: { texto: string }) {
  return (
    <Card padding={48}>
      <div style={{ textAlign: 'center', color: 'var(--fg-3)', fontSize: 14 }}>{texto}</div>
    </Card>
  );
}
