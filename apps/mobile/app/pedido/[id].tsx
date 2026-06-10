import { ScrollView, View, Text, Pressable, Alert, ActivityIndicator } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { C, type Tone } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, IconBtn, Card, Badge, Hint, Section } from '../../src/ui';
import { usePedido, usePedidoHistorico } from '../../src/data';
import { api } from '../../src/api';
import { fmtMoeda, fmtDiaMes } from '../../src/format';

const statusTone: Record<string, Tone> = {
  Cancelado: 'danger', Aprovado: 'success', Entregue: 'success',
  Processando: 'info', Enviado: 'accent', Pendente: 'warning', Rascunho: 'neutral',
};
const tipoTone: Record<string, Tone> = { Compra: 'info', Venda: 'success', Transferência: 'accent' };
const eventoCor = (ev: string) =>
  ev === 'cancelado' ? C.danger : ev === 'criado' ? C.success : ev === 'editado' ? C.info : C.accent;

export default function PedidoDetalhe() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const qc = useQueryClient();
  const q = usePedido(id);
  const histQ = usePedidoHistorico(id);
  const p = q.data;

  const cancelar = useMutation({
    mutationFn: async () => (await api.post(`/pedidos/${id}/cancelar`, {})).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pedido', id] });
      qc.invalidateQueries({ queryKey: ['pedidos'] });
      qc.invalidateQueries({ queryKey: ['estoque'] });
    },
    onError: (e: unknown) => {
      const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error ?? 'Erro ao cancelar';
      Alert.alert('Não foi possível cancelar', msg);
    },
  });

  const confirmarCancelar = () => {
    const aviso = p?.status === 'Entregue'
      ? 'Pedido entregue: o estoque será ESTORNADO automaticamente.'
      : 'O pedido será cancelado.';
    Alert.alert('Cancelar pedido', aviso, [
      { text: 'Voltar', style: 'cancel' },
      { text: 'Cancelar pedido', style: 'destructive', onPress: () => cancelar.mutate() },
    ]);
  };

  const podeCancelar = p && p.status !== 'Cancelado';

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title={p?.numero ?? 'Pedido'}
        subtitle={p ? p.tipo : ''}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
      />
      {q.isLoading && <Hint text="Carregando…" />}
      {q.isError && <Hint text="Não foi possível carregar o pedido." />}

      {p && (
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 14 }}>
          <Card style={{ padding: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <Badge tone={statusTone[p.status] ?? 'neutral'} dot>{p.status}</Badge>
              <Badge tone={tipoTone[p.tipo] ?? 'neutral'}>{p.tipo}</Badge>
            </View>
            <Row label="Parte" value={p.cliente?.nome ?? p.fornecedor?.nome ?? '—'} />
            <Row label="Data" value={fmtDiaMes(p.data)} />
            {p.pagamento ? <Row label="Pagamento" value={p.pagamento} /> : null}
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 12, marginTop: 4, borderTopWidth: 1, borderTopColor: C.bd1 }}>
              <Text style={{ fontSize: 13, color: C.fg2 }}>Total</Text>
              <Text style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: '700', color: C.fg0 }}>{fmtMoeda(Number(p.valorTotal))}</Text>
            </View>
          </Card>

          {p.itens && p.itens.length > 0 && (
            <Section title={`Itens (${p.itens.length})`}>
              <Card style={{ padding: 0 }}>
                {p.itens.map((it, i, arr) => (
                  <View key={it.id} style={{ flexDirection: 'row', alignItems: 'center', padding: 12, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: C.bd1 }}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text numberOfLines={1} style={{ fontSize: 13, color: C.fg0 }}>{it.produtoNome}</Text>
                      <Text style={{ fontSize: 11, color: C.fg3, marginTop: 1 }}>{Number(it.quantidade)}× {fmtMoeda(Number(it.precoUnitario))}</Text>
                    </View>
                    <Text style={{ fontFamily: 'monospace', fontSize: 13, fontWeight: '600', color: C.fg0 }}>{fmtMoeda(Number(it.subtotal))}</Text>
                  </View>
                ))}
              </Card>
            </Section>
          )}

          {p.observacoes ? (
            <Card style={{ padding: 14 }}>
              <Text style={{ fontSize: 11, color: C.fg3, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 4 }}>Observações</Text>
              <Text style={{ fontSize: 13, color: C.fg1 }}>{p.observacoes}</Text>
            </Card>
          ) : null}

          {/* Histórico */}
          {(histQ.data?.length ?? 0) > 0 && (
            <Section title="Histórico">
              <Card style={{ padding: 14, gap: 10 }}>
                {(histQ.data ?? []).map((h) => (
                  <View key={h.id} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                    <View style={{ width: 8, height: 8, borderRadius: 8, backgroundColor: eventoCor(h.evento), marginTop: 5 }} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 12.5, color: C.fg1 }}>{h.descricao}</Text>
                      <Text style={{ fontSize: 11, color: C.fg3, marginTop: 1 }}>
                        {h.usuarioEmail ?? 'sistema'} · {new Date(h.createdAt).toLocaleString('pt-BR')}
                      </Text>
                    </View>
                  </View>
                ))}
              </Card>
            </Section>
          )}

          {/* Cancelar */}
          {podeCancelar && (
            <Pressable
              onPress={confirmarCancelar}
              disabled={cancelar.isPending}
              style={({ pressed }) => [{
                flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
                paddingVertical: 13, borderRadius: 10, borderWidth: 1, borderColor: C.danger,
                backgroundColor: C.dangerSoft,
              }, pressed && { opacity: 0.7 }]}
            >
              {cancelar.isPending && <ActivityIndicator size="small" color={C.danger} />}
              <Icons.x size={15} color={C.danger} />
              <Text style={{ color: C.danger, fontSize: 14, fontWeight: '600' }}>Cancelar pedido</Text>
            </Pressable>
          )}
        </ScrollView>
      )}
    </View>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 5 }}>
      <Text style={{ fontSize: 12.5, color: C.fg3 }}>{label}</Text>
      <Text style={{ fontSize: 13, color: C.fg0, fontWeight: '500' }}>{value}</Text>
    </View>
  );
}
