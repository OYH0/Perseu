import { useState } from 'react';
import { View, Text, FlatList, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useReceitas, useReceitasKpis, type Receita } from '../src/data';
import { ReceitaSheet } from '../src/sheets';
import { ReceitaAcoes } from '../src/financeiro-acoes';
import { fmtCompact, fmtMoeda, fmtDiaMes } from '../src/format';

const FILTROS = ['Todas', 'Recebida', 'Pendente', 'Inadimplente'];
const statusTone: Record<string, Tone> = { Recebida: 'success', Pendente: 'warning', Inadimplente: 'danger', Cancelada: 'neutral' };

export default function Receitas() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const [filtro, setFiltro] = useState('Todas');
  const [addOpen, setAddOpen] = useState(false);
  const [sel, setSel] = useState<Receita | null>(null);

  const status = filtro === 'Todas' ? undefined : filtro;
  const receitasQ = useReceitas(empresaId, status);
  const kpisQ = useReceitasKpis(empresaId);
  const itens = receitasQ.data?.data ?? [];
  const k = kpisQ.data;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Receitas"
        subtitle={`${receitasQ.data?.total ?? 0} lançamentos`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
        padBottom={8}
      />
      <ReceitaSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />

      <FlatList
        data={itens}
        keyExtractor={(r) => r.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ gap: 10, paddingBottom: 4 }}>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI label="Total" value={k ? fmtCompact(k.total) : '—'} sub="no ano" tone="success" icon={<Icons.trending size={11} color={C.success} />} />
              <KPI label="Recebido" value={k ? fmtCompact(k.recebidas) : '—'} sub="quitadas" tone="accent" icon={<Icons.dollar size={11} color={C.accent} />} />
            </View>
            <Chips options={FILTROS} value={filtro} onChange={setFiltro} />
          </View>
        }
        renderItem={({ item: r }) => {
          const tone = statusTone[r.status] ?? 'neutral';
          const cor = tone === 'danger' ? C.danger : tone === 'success' ? C.success : tone === 'warning' ? C.warning : C.fg2;
          return (
            <Pressable onPress={() => setSel(r)} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text numberOfLines={1} style={{ fontSize: 13.5, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>{r.descricao}</Text>
                    <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                      <Badge tone="neutral">{r.categoria}{r.subcategoria ? ` › ${r.subcategoria}` : ''}</Badge>
                      {r.cliente?.nome ? <Text style={{ fontSize: 11, color: C.fg3 }}>{r.cliente.nome}</Text> : null}
                      <Text style={{ fontSize: 11, color: C.fg3 }}>{fmtDiaMes(r.data)}</Text>
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color: C.fg0 }}>{fmtMoeda(Number(r.valor))}</Text>
                    <Text style={{ fontSize: 10.5, color: cor, marginTop: 2 }}>{r.status}</Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          );
        }}
        ListEmptyComponent={receitasQ.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhuma receita com esse filtro." />}
      />

      <ReceitaAcoes receita={sel} onClose={() => setSel(null)} />
    </View>
  );
}
