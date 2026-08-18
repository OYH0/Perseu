import { useState } from 'react';
import { View, Text, FlatList, Pressable, Alert } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useConciliacao, type TransacaoBanco } from '../src/data';
import { api } from '../src/api';
import { fmtMoeda, fmtDiaMes } from '../src/format';

const FILTROS = ['Pendentes', 'Conciliadas', 'Todas'];
const paraStatus: Record<string, string | undefined> = {
  Pendentes: 'pendente',
  Conciliadas: 'conciliada',
  Todas: undefined,
};
const statusTone: Record<string, Tone> = { pendente: 'warning', conciliada: 'success', ignorada: 'neutral' };

export default function Conciliacao() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const qc = useQueryClient();
  const [filtro, setFiltro] = useState('Pendentes');
  const [msg, setMsg] = useState<string | null>(null);

  const q = useConciliacao(empresaId, paraStatus[filtro]);
  const transacoes = q.data?.transacoes ?? [];
  const resumo = q.data?.resumo;

  const invalidar = () => qc.invalidateQueries({ queryKey: ['conciliacao'] });

  /** Auto-conciliação: mostra a prévia e só executa após confirmação (igual à web). */
  const auto = useMutation({
    mutationFn: async () => {
      const prev = (await api.post('/financeiro/conciliacao/auto/preview', { empresaId })).data as {
        conciliaveis: number; ambiguas: number; semMatch: number;
      };
      return prev;
    },
    onSuccess: (prev) => {
      if (prev.conciliaveis === 0) {
        setMsg('Nenhuma transação com correspondência única e segura.');
        return;
      }
      Alert.alert(
        'Conciliação automática',
        prev.conciliaveis + ' conciliáveis\n' + prev.ambiguas + ' ambíguas\n' + prev.semMatch + ' sem correspondência\n\n' +
          'Só as de correspondência única e segura serão conciliadas.',
        [
          { text: 'Cancelar', style: 'cancel' },
          { text: 'Executar', onPress: () => executar.mutate() },
        ],
      );
    },
    onError: () => setMsg('Não foi possível gerar a prévia.'),
  });

  const executar = useMutation({
    mutationFn: async () => (await api.post('/financeiro/conciliacao/auto', { empresaId })).data as {
      previstas: number; executadas: number; ignoradas: number;
    },
    onSuccess: (r) => {
      invalidar();
      setMsg(
        r.ignoradas > 0
          ? r.executadas + ' de ' + r.previstas + ' conciliadas — ' + r.ignoradas + ' mudaram de estado durante a execução.'
          : r.executadas + ' transação(ões) conciliada(s).',
      );
    },
    onError: () => setMsg('Falha ao executar a conciliação.'),
  });

  const conciliar = useMutation({
    mutationFn: async ({ id, tipo, vinculoId }: { id: string; tipo: string; vinculoId: string }) =>
      (await api.post('/financeiro/conciliacao/transacoes/' + id + '/conciliar', { vinculoTipo: tipo, vinculoId })).data,
    onSuccess: () => { invalidar(); setMsg('Transação conciliada.'); },
    onError: (e: { response?: { data?: { error?: string } } }) =>
      setMsg(e.response?.data?.error ?? 'Não foi possível conciliar.'),
  });

  const renderItem = ({ item: t }: { item: TransacaoBanco }) => {
    const credito = t.valor >= 0;
    const cor = credito ? C.success : C.danger;
    const melhor = t.sugestoes?.[0];
    return (
      <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>
              {t.descricao}
            </Text>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <Badge tone={statusTone[t.status] ?? 'neutral'}>{t.status}</Badge>
              <Text style={{ fontSize: 11, color: C.fg3 }}>{fmtDiaMes(t.data)}</Text>
            </View>
          </View>
          <Text style={{ fontFamily: 'monospace', fontSize: 14.5, fontWeight: '700', color: cor }}>
            {fmtMoeda(t.valor)}
          </Text>
        </View>

        {t.status === 'pendente' && melhor && (
          <View style={{ marginTop: 10, borderTopWidth: 1, borderTopColor: C.bd1, paddingTop: 9 }}>
            <Text style={{ fontSize: 11, color: C.fg3, marginBottom: 2 }}>
              Sugestão · {melhor.label} · {melhor.valorExato ? 'valor exato' : 'valor aprox.'}
              {melhor.diffDias > 0 ? ' · ' + melhor.diffDias + 'd' : ''}
            </Text>
            <Text numberOfLines={1} style={{ fontSize: 12, color: C.fg1, marginBottom: 8 }}>
              {melhor.descricao} — {fmtMoeda(melhor.valor)}
            </Text>
            <Pressable
              onPress={() => conciliar.mutate({ id: t.id, tipo: melhor.vinculoTipo, vinculoId: melhor.vinculoId })}
              disabled={conciliar.isPending}
              style={{ backgroundColor: C.bg2, borderRadius: 8, paddingVertical: 9, alignItems: 'center' }}
            >
              <Text style={{ color: C.accent, fontSize: 12.5, fontWeight: '600' }}>Conciliar com esta sugestão</Text>
            </Pressable>
          </View>
        )}

        {t.status === 'pendente' && !melhor && (
          <Text style={{ fontSize: 11, color: C.fg4, marginTop: 8 }}>Sem sugestão automática.</Text>
        )}
      </Card>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Conciliação"
        subtitle={resumo ? resumo.pendentes + ' pendente(s)' : 'bancária'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={
          <IconBtn active onPress={() => auto.mutate()}>
            <Icons.zap size={16} color={C.accent} />
          </IconBtn>
        }
        padBottom={8}
      />

      <FlatList
        data={transacoes}
        keyExtractor={(t) => t.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 4 }}>
            {resumo && (
              <View style={{ flexDirection: 'row', gap: 10 }}>
                <KPI label="Pendentes" value={String(resumo.pendentes)} tone={resumo.pendentes > 0 ? 'warning' : 'neutral'} icon={<Icons.clock size={11} color={resumo.pendentes > 0 ? C.warning : C.fg2} />} />
                <KPI label="Conciliadas" value={String(resumo.conciliadas)} sub={'de ' + resumo.total} tone="success" icon={<Icons.check size={11} color={C.success} />} />
              </View>
            )}
            <Chips options={FILTROS} value={filtro} onChange={setFiltro} />
            {msg && (
              <Card style={{ padding: 10, borderLeftWidth: 3, borderLeftColor: C.info }}>
                <Text style={{ fontSize: 12, color: C.fg1 }}>{msg}</Text>
              </Card>
            )}
            <Text style={{ fontSize: 11, color: C.fg4 }}>
              O raio ⚡ roda a conciliação automática. Importar OFX/CSV fica no CRM web.
            </Text>
          </View>
        }
        renderItem={renderItem}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhuma transação com esse filtro." />}
      />
    </View>
  );
}
