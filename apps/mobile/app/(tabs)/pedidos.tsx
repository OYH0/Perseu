import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, IconBtn, Card, Chips, Badge, Hint } from '../../src/ui';
import { useAuth } from '../../src/auth';
import { usePedidos } from '../../src/data';
import { PedidoSheet } from '../../src/PedidoSheet';
import { fmtMoeda, fmtDiaMes } from '../../src/format';
import type { Tone } from '../../src/theme';

const FILTROS: { label: string; status?: string }[] = [
  { label: 'Todos' },
  { label: 'Pendentes', status: 'Pendente' },
  { label: 'Aprovados', status: 'Aprovado' },
  { label: 'Enviados', status: 'Enviado' },
  { label: 'Entregues', status: 'Entregue' },
];

const statusTone: Record<string, Tone> = {
  Cancelado: 'danger', Aprovado: 'success', Entregue: 'success',
  Processando: 'info', Enviado: 'accent', Pendente: 'warning', Rascunho: 'neutral',
};
const tipoTone: Record<string, Tone> = { Compra: 'info', Venda: 'success', Transferência: 'accent' };

export default function Pedidos() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const [filtro, setFiltro] = useState('Todos');
  const [addOpen, setAddOpen] = useState(false);
  const status = FILTROS.find((f) => f.label === filtro)?.status;

  const pedidosQ = usePedidos(empresaId, status);
  const pedidos = pedidosQ.data?.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar title="Pedidos" subtitle={`${pedidosQ.data?.total ?? 0} no total`} padBottom={8}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>} />
      <PedidoSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
      <Chips options={FILTROS.map((f) => f.label)} value={filtro} onChange={setFiltro} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 110, gap: 10 }}>
        {pedidosQ.isLoading && <Hint text="Carregando…" />}
        {pedidosQ.isError && <Hint text="Não foi possível carregar pedidos." />}
        {pedidosQ.data && pedidos.length === 0 && <Hint text="Nenhum pedido com esse filtro." />}

        {pedidos.map((p) => {
          const parte = p.cliente?.nome ?? p.fornecedor?.nome ?? '—';
          return (
            <Card key={p.id} style={{ padding: 13 }} onPress={() => router.push({ pathname: '/pedido/[id]', params: { id: p.id } })}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontFamily: 'monospace', fontSize: 11, color: C.fg3, marginBottom: 2 }}>{p.numero}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 13, fontWeight: '600', color: C.fg0 }}>{parte}</Text>
                </View>
                <Badge tone={statusTone[p.status] ?? 'neutral'} dot>{p.status}</Badge>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: C.bd1 }}>
                <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
                  <Badge tone={tipoTone[p.tipo] ?? 'neutral'}>{p.tipo}</Badge>
                  <Text style={{ fontFamily: 'monospace', fontSize: 11, color: C.fg3 }}>{fmtDiaMes(p.data)}</Text>
                </View>
                <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: C.fg0 }}>{fmtMoeda(Number(p.valorTotal))}</Text>
              </View>
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
