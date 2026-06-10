/**
 * Fila de aprovação de ajustes de estoque (paridade com a web Aprovacoes.tsx).
 * Admin/master vê os ajustes solicitados (perda/quebra/consumo/etc) com status
 * "pendente" e aprova (debita/credita o saldo) ou recusa (auditável, não mexe no saldo).
 */
import { View, Text, FlatList, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, Card, Badge, Hint } from '../src/ui';
import { api } from '../src/api';
import { useAuth } from '../src/auth';
import { useAjustesPendentes } from '../src/data';
import { MOTIVO_LABEL } from '../src/estoque-acoes';

function msgErro(e: unknown): string {
  const resp = (e as { response?: { data?: { error?: string }; status?: number } })?.response;
  if (resp?.data?.error) return resp.data.error;
  return 'Não foi possível concluir. Tente novamente.';
}

export default function Aprovacoes() {
  const router = useRouter();
  const qc = useQueryClient();
  const { empresaSelecionada, usuario } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const podeAprovar = usuario?.papel === 'admin' || usuario?.papel === 'master';

  const q = useAjustesPendentes(empresaId);
  const itens = q.data ?? [];

  const invalidar = () => {
    qc.invalidateQueries({ queryKey: ['estoque'] });
    qc.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const aprovar = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/estoque/ajustes/${id}/aprovar`)).data,
    onSuccess: invalidar,
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });
  const recusar = useMutation({
    mutationFn: async (id: string) => (await api.patch(`/estoque/ajustes/${id}/recusar`, {})).data,
    onSuccess: invalidar,
    onError: (e) => Alert.alert('Erro', msgErro(e)),
  });

  const confirmarRecusa = (id: string, nome: string) =>
    Alert.alert('Recusar ajuste', `Recusar a solicitação de "${nome}"? O saldo não será alterado.`, [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Recusar', style: 'destructive', onPress: () => recusar.mutate(id) },
    ]);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Aprovações"
        subtitle={`${itens.length} ajuste(s) pendente(s)`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
      />

      {!podeAprovar ? (
        <Hint text="Apenas Admin ou Master podem aprovar ajustes." />
      ) : (
        <FlatList
          data={itens}
          keyExtractor={(a) => a.id}
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8, paddingTop: 4 }}
          renderItem={({ item: a }) => {
            const entrada = a.tipo === 'entrada';
            const cor = entrada ? C.success : C.warning;
            const processando = (aprovar.isPending && aprovar.variables === a.id) || (recusar.isPending && recusar.variables === a.id);
            return (
              <Card style={{ padding: 13, borderLeftWidth: 3, borderLeftColor: cor, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 14, fontWeight: '600', color: C.fg0 }}>{a.item?.nome ?? 'Item'}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4, flexWrap: 'wrap' }}>
                      <Badge tone={entrada ? 'success' : 'warning'}>{a.motivo ? (MOTIVO_LABEL[a.motivo] ?? a.motivo) : 'ajuste'}</Badge>
                      <Text style={{ fontSize: 11, color: C.fg3 }}>por {a.createdBy?.nome ?? '—'}</Text>
                    </View>
                  </View>
                  <Text style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: '700', color: cor }}>{entrada ? '+' : '−'}{a.quantidade}</Text>
                </View>
                {!!a.observacao && <Text style={{ fontSize: 11.5, color: C.fg3, fontStyle: 'italic' }}>“{a.observacao}”</Text>}
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable
                    disabled={processando}
                    onPress={() => aprovar.mutate(a.id)}
                    style={({ pressed }) => [{ flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 11, borderRadius: 10, backgroundColor: C.successSoft, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }, processando && { opacity: 0.5 }]}
                  >
                    {processando ? <ActivityIndicator size="small" color={C.success} /> : <Icons.check size={15} color={C.success} />}
                    <Text style={{ color: C.success, fontWeight: '600', fontSize: 13 }}>Aprovar</Text>
                  </Pressable>
                  <Pressable
                    disabled={processando}
                    onPress={() => confirmarRecusa(a.id, a.item?.nome ?? 'item')}
                    style={({ pressed }) => [{ flex: 1, flexDirection: 'row', gap: 6, paddingVertical: 11, borderRadius: 10, backgroundColor: C.dangerSoft, alignItems: 'center', justifyContent: 'center' }, pressed && { opacity: 0.7 }, processando && { opacity: 0.5 }]}
                  >
                    <Icons.x size={15} color={C.danger} />
                    <Text style={{ color: C.danger, fontWeight: '600', fontSize: 13 }}>Recusar</Text>
                  </Pressable>
                </View>
              </Card>
            );
          }}
          ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum ajuste pendente 🎉" />}
        />
      )}
    </View>
  );
}
