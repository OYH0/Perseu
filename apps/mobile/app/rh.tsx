import { useState } from 'react';
import { View, Text, FlatList } from 'react-native';
import { useRouter } from 'expo-router';
import { C, type Tone } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Badge, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { useFuncionarios, useRhKpis } from '../src/data';
import { FuncionarioSheet } from '../src/sheets';
import { fmtCompact } from '../src/format';

const statusTone: Record<string, Tone> = { Ativo: 'success', Afastado: 'warning', Desligado: 'danger', Férias: 'info' };

export default function RH() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const q = useFuncionarios(empresaId);
  const kpisQ = useRhKpis(empresaId);
  const itens = q.data?.data ?? [];
  const k = kpisQ.data;
  const [addOpen, setAddOpen] = useState(false);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="RH / Equipe"
        subtitle={`${q.data?.total ?? 0} colaboradores`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
      />
      <FuncionarioSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
      <FlatList
        data={itens}
        keyExtractor={(c) => c.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}
        ListHeaderComponent={
          <View style={{ flexDirection: 'row', gap: 10, paddingBottom: 8 }}>
            <KPI label="Ativos" value={k ? String(k.total) : '—'} sub={k && k.emFerias > 0 ? `${k.emFerias} em férias` : 'na equipe'} tone="success" icon={<Icons.users size={11} color={C.success} />} />
            <KPI label="Folha" value={k ? fmtCompact(k.folhaMensal) : '—'} sub="mensal" tone="accent" icon={<Icons.dollar size={11} color={C.accent} />} />
          </View>
        }
        renderItem={({ item: c }) => {
          const ini = c.nome.split(' ').map((p) => p[0]).slice(0, 2).join('').toUpperCase();
          const tone = statusTone[c.status] ?? 'neutral';
          return (
            <Card style={{ padding: 12, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={{ width: 40, height: 40, borderRadius: 40, backgroundColor: C.violetSoft, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ color: C.violet, fontWeight: '700', fontSize: 14 }}>{ini}</Text>
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: '600', color: C.fg0 }}>{c.nome}</Text>
                <Text numberOfLines={1} style={{ fontSize: 11.5, color: C.fg3, marginTop: 1 }}>{c.cargo}</Text>
              </View>
              <Badge tone={tone} dot>{c.status}</Badge>
            </Card>
          );
        }}
        ListEmptyComponent={q.isLoading ? <Hint text="Carregando…" /> : <Hint text="Nenhum colaborador cadastrado." />}
      />
    </View>
  );
}
