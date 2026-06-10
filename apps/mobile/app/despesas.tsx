import { useState } from 'react';
import { View, Text, FlatList, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useDespesas, useDespesasKpis, type Despesa } from '../src/data';
import { DespesaSheet } from '../src/sheets';
import { DespesaAcoes } from '../src/financeiro-acoes';
import { fmtCompact, fmtMoeda, fmtDiaMes } from '../src/format';

const FILTROS = ['Todas', 'Pendente', 'Pago', 'Atrasado'];
const statusTone: Record<string, Tone> = { Atrasado: 'danger', Pago: 'success', Pendente: 'warning', Cancelado: 'neutral' };

export default function Despesas() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const [filtro, setFiltro] = useState('Todas');
  const [addOpen, setAddOpen] = useState(false);
  const [sel, setSel] = useState<Despesa | null>(null);

  const status = filtro === 'Todas' ? undefined : filtro;
  const despesasQ = useDespesas(empresaId, status);
  const kpisQ = useDespesasKpis(empresaId);
  const itens = despesasQ.data?.data ?? [];
  const k = kpisQ.data;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Despesas"
        subtitle={`${despesasQ.data?.total ?? 0} lançamentos`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
        padBottom={8}
      />
      <DespesaSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />

      <FlatList
        data={itens}
        keyExtractor={(d) => d.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Total" value={k ? fmtCompact(k.total) : '—'} sub="no ano" tone="neutral" icon={<Icons.dollar size={11} color={C.fg2} />} />
              <KPI label="Atrasadas" value={k ? fmtCompact(k.atrasadas) : '—'} sub={k ? `${k.quantidadeAtrasadas} itens` : ''} tone="danger" icon={<Icons.trendingDown size={11} color={C.danger} />} />
            </View>
            <Chips options={FILTROS} value={filtro} onChange={setFiltro} />
          </View>
        }
        renderItem={({ item: d }) => {
          const tone = statusTone[d.status] ?? 'neutral';
          const cor = tone === 'danger' ? C.danger : tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.fg2;
          return (
            <Pressable onPress={() => setSel(d)} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>{d.descricao}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Badge tone="neutral">{d.categoria}{d.subcategoria ? ` › ${d.subcategoria}` : ''}</Badge>
                      <Text style={{ fontSize: 11, color: C.fg3 }}>{fmtDiaMes(d.dataVencimento)}</Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: C.fg0 }}>{fmtMoeda(Number(d.valor))}</Text>
                    <Text style={{ fontSize: 10.5, color: cor, marginTop: 2 }}>{d.status}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
        ListEmptyComponent={despesasQ.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhuma despesa com esse filtro." />}
      />

      <DespesaAcoes despesa={sel} onClose={() => setSel(null)} />
    </View>
  );
}
