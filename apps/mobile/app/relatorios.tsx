import { useState } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, GradientCard, Section, Bars, Hint } from '../src/ui';
import { useAuth } from '../src/auth';
import { exportarPdf } from '../src/exportar';
import { useDashboardKpis, useGraficoFinanceiro, useDespesasKpis, useReceitasKpis, barrasDoSemestre } from '../src/data';
import { fmtCompact, variacao } from '../src/format';

export default function Relatorios() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;

  const kpisQ = useDashboardKpis(empresaId, 'mes');
  const graficoQ = useGraficoFinanceiro(empresaId);
  const despKpisQ = useDespesasKpis(empresaId);
  const recKpisQ = useReceitasKpis(empresaId);

  const k = kpisQ.data;
  const margem = k && k.receitaHoje > 0 ? ((k.lucroLiquido / k.receitaHoje) * 100).toFixed(1) : '0';
  // O gráfico mostra o semestre; os totais abaixo dele dizem "Ano corrente" e
  // continuam sendo do ano inteiro. Somar as barras daria um número de semestre
  // com rótulo de ano — errado em silêncio.
  const barras = barrasDoSemestre(graficoQ.data);
  const doAno = (graficoQ.data ?? []).filter((m) => !m.futuro);
  const totalRec = doAno.reduce((s, m) => s + (m.receitas ?? 0), 0);
  const totalDesp = doAno.reduce((s, m) => s + (m.despesas ?? 0), 0);

  // O ⬇ da barra não fazia nada. Agora baixa o PDF pela API autenticada e abre a
  // folha de compartilhamento — no celular, "exportar" é mandar para alguém.
  const [exportando, setExportando] = useState(false);
  const [erroExport, setErroExport] = useState<string | null>(null);

  async function baixar() {
    if (exportando) return;
    setExportando(true); setErroExport(null);
    const r = await exportarPdf('/export/relatorios.pdf', 'relatorio.pdf', { empresaId });
    if (!r.ok) setErroExport(r.erro ?? 'Falha ao exportar.');
    setExportando(false);
  }
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg0 }} contentContainerStyle={{ paddingBottom: 40 }}>
      <TopBar
        title="Relatórios"
        subtitle={empresaSelecionada?.nome}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={
          <IconBtn onPress={baixar} active={!exportando}>
            <Icons.download size={16} color={exportando ? C.fg3 : C.fg1} />
          </IconBtn>
        }
      />
      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <GradientCard colors={[`${C.accent}28`, C.bg1]} style={{ padding: 18 }}>
          <Text style={{ fontSize: 12, color: C.accent, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>Resultado do mês</Text>
          <Text style={{ fontFamily: 'monospace', fontSize: 28, fontWeight: '700', color: C.fg0, letterSpacing: -0.6 }}>{k ? fmtCompact(k.lucroLiquido) : '—'}</Text>
          <Text style={{ fontSize: 13, color: C.fg2, marginTop: 6 }}>Margem {margem}%</Text>
        </GradientCard>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <KPI label="Receitas" value={k ? fmtCompact(k.receitaHoje) : '—'} sub="no mês" trend={k ? variacao(k.receitaHoje, k.receitaAnterior) : undefined} tone="success" icon={<Icons.trending size={11} color={C.success} />} />
          <KPI label="Despesas" value={k ? fmtCompact(k.despesasHoje) : '—'} sub="no mês" trend={k ? variacao(k.despesasHoje, k.despesasAnterior) : undefined} tone="danger" icon={<Icons.trendingDown size={11} color={C.danger} />} />
        </View>

        <Card style={{ padding: 14 }}>
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0 }}>Receitas vs Despesas</Text>
            <Text style={{ fontSize: 13, color: C.fg3 }}>Ano corrente</Text>
          </View>
          {barras.length > 0 ? <Bars data={barras} height={120} /> : <Hint text="Sem dados no período" />}
          <View style={{ flexDirection: 'row', justifyContent: 'space-around', marginTop: 10, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.bd1 }}>
            <Tot label="Receitas" value={fmtCompact(totalRec)} color={C.success} />
            <Tot label="Despesas" value={fmtCompact(totalDesp)} color={C.danger} />
            <Tot label="Saldo" value={fmtCompact(totalRec - totalDesp)} color={C.accent} />
          </View>
        </Card>

        <Section title="Detalhamento">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <KPI label="Desp. atrasadas" value={despKpisQ.data ? String(despKpisQ.data.quantidadeAtrasadas) : '—'} sub="em aberto" tone="warning" icon={<Icons.alertTri size={11} color={C.warning} />} />
            <KPI label="Rec. recebidas" value={recKpisQ.data ? fmtCompact(recKpisQ.data.recebidas) : '—'} sub="no ano" tone="info" icon={<Icons.check size={11} color={C.info} />} />
          </View>
        </Section>
      </View>
    </ScrollView>
  );
}

function Tot({ label, value, color }: { label: string; value: string; color: string }) {

  return (
    <View style={{ alignItems: 'center' }}>
      <Text style={{ fontSize: 12, color: C.fg3, marginBottom: 2 }}>{label}</Text>
      <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '700', color }}>{value}</Text>
    </View>
  );
}
