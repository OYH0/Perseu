import { useState } from 'react';
import { ScrollView, View, Text, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, IconBtn, Card, GradientCard, Section, ListRow, Bars, Hint } from '../../src/ui';
import { useAuth } from '../../src/auth';
import { useDashboardKpis, useGraficoFinanceiro, useDespesas, useDespesasKpis } from '../../src/data';
import { DespesaSheet } from '../../src/sheets';
import { fmtCompact, fmtMoeda, fmtDiaMes } from '../../src/format';
import type { Tone } from '../../src/theme';

const despStatusTone: Record<string, Tone> = { Atrasado: 'danger', Pago: 'success', Pendente: 'warning', Cancelado: 'neutral' };

export default function Financeiro() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const [addOpen, setAddOpen] = useState(false);

  const kpisQ = useDashboardKpis(empresaId, 'mes');
  const graficoQ = useGraficoFinanceiro(empresaId);
  const despesasQ = useDespesas(empresaId);
  const despKpisQ = useDespesasKpis(empresaId);

  const k = kpisQ.data;
  const saldo = k ? k.receitaHoje - k.despesasHoje : 0;
  const margem = k && k.receitaHoje > 0 ? ((k.lucroLiquido / k.receitaHoje) * 100).toFixed(1) : '0';
  const mesNome = new Date().toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });

  const barras = (graficoQ.data ?? []).filter((m) => !m.futuro).slice(-6).map((m) => ({ m: m.mes, rec: m.receitas ?? 0, desp: m.despesas ?? 0 }));
  const dk = despKpisQ.data;

  return (
    <>
    <ScrollView style={{ flex: 1, backgroundColor: C.bg0 }} contentContainerStyle={{ paddingBottom: 110 }}>
      <TopBar title="Financeiro" subtitle={mesNome.charAt(0).toUpperCase() + mesNome.slice(1)}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>} />

      <View style={{ paddingHorizontal: 16, gap: 14 }}>
        <GradientCard colors={[`${C.success}25`, C.bg1]} style={{ padding: 18 }}>
          <Text style={{ fontSize: 12, color: C.success, fontWeight: '600', textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }}>Saldo do período</Text>
          <Text style={{ fontFamily: 'monospace', fontSize: 28, fontWeight: '700', color: C.fg0, letterSpacing: -0.6 }}>{k ? fmtCompact(saldo) : '—'}</Text>
          <View style={{ flexDirection: 'row', gap: 16, marginTop: 12 }}>
            <Mini label="Recebido" value={k ? fmtCompact(k.receitaHoje) : '—'} color={C.success} />
            <Mini label="Pago" value={k ? fmtCompact(k.despesasHoje) : '—'} color={C.danger} />
            <Mini label="Margem" value={`${margem}%`} color={C.accent} />
          </View>
        </GradientCard>

        <Card style={{ padding: 14 }}>
          <View style={{ marginBottom: 10 }}>
            <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0 }}>Evolução</Text>
            <Text style={{ fontSize: 13, color: C.fg3 }}>Últimos 6 meses</Text>
          </View>
          {barras.length > 0 ? <Bars data={barras} /> : <Hint text="Sem dados" />}
        </Card>

        {/* Mesmos quatro grupos da web (Contas · Fluxo de Caixa · Relatórios ·
            Recorrências), com o mesmo vocabulário — quem aprende num lado acha no
            outro. Antes eram 9 links repartidos entre "Resumo" e "Gestão
            financeira", categorias que se sobrepunham: Relatórios ficava numa e
            DRE/Executivo, que também são relatórios, na outra.
            Aqui os recortes viram linhas de lista, não segmentos: no celular
            entrar na tela é o gesto natural, e o hub já é a lista. */}
        <Section title="Contas">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.trendingDown size={14} color={C.danger} />} title="Despesas" desc={dk ? `${fmtCompact(dk.total)} · ${dk.quantidadeAtrasadas} atrasadas` : 'Saídas, pagas ou não'} tone="danger" onPress={() => router.push('/despesas')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.trending size={14} color={C.success} />} title="Receitas" desc={k ? fmtCompact(k.receitaHoje) : 'Entradas, recebidas ou não'} tone="success" onPress={() => router.push('/receitas')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Section title="Fluxo de caixa">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.trending size={14} color={C.success} />} title="Projeção" desc="O saldo daqui para frente" tone="success" onPress={() => router.push('/fluxo-caixa')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.link size={14} color={C.info} />} title="Conciliação" desc="Extrato do banco × lançamentos" tone="info" onPress={() => router.push('/conciliacao')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Section title="Relatórios">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.chart size={14} color={C.accent} />} title="Visão executiva" desc="Indicadores do período, com comparativo" tone="accent" onPress={() => router.push('/executivo')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.barChart size={14} color={C.info} />} title="DRE" desc="Resultado do período" tone="info" onPress={() => router.push('/dre')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.building size={14} color={C.info} />} title="Consolidado" desc="O grupo inteiro, empresa por empresa" tone="info" onPress={() => router.push('/relatorios')} right={<Icons.chevRight size={14} color={C.fg3} />} />
            <ListRow icon={<Icons.layers size={14} color={C.violet} />} title="Centros de custo" desc="Para onde o dinheiro foi" tone="violet" onPress={() => router.push('/centros-custo')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Section title="Recorrências">
          <Card style={{ padding: 0 }}>
            <ListRow icon={<Icons.refresh size={14} color={C.fg2} />} title="Lançamentos fixos" desc="O que se repete todo mês" tone="neutral" onPress={() => router.push('/recorrencias')} right={<Icons.chevRight size={14} color={C.fg3} />} last />
          </Card>
        </Section>

        <Section title="Despesas recentes" action={<Pressable onPress={() => setAddOpen(true)}><Text style={{ color: C.accent, fontSize: 14, fontWeight: '500' }}>+ Nova</Text></Pressable>}>
          <Card style={{ padding: 0 }}>
            {despesasQ.isLoading && <Hint text="Carregando…" />}
            {(despesasQ.data?.data ?? []).slice(0, 6).map((d, i, arr) => (
              <ListRow key={d.id} icon={<Icons.dollar size={14} color={despStatusTone[d.status] === 'danger' ? C.danger : despStatusTone[d.status] === 'success' ? C.success : C.warning} />}
                title={d.descricao}
                desc={`${d.categoria}${d.subcategoria ? ' › ' + d.subcategoria : ''} · ${fmtDiaMes(d.dataVencimento)}`}
                tone={despStatusTone[d.status] ?? 'neutral'}
                right={
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 15, fontWeight: '600', color: C.fg0 }}>{fmtMoeda(Number(d.valor))}</Text>
                    <Text style={{ fontSize: 12, color: despStatusTone[d.status] === 'danger' ? C.danger : despStatusTone[d.status] === 'success' ? C.success : C.warning, marginTop: 1 }}>{d.status}</Text>
                  </View>
                }
                last={i === arr.length - 1}
              />
            ))}
            {despesasQ.data && despesasQ.data.data.length === 0 && <Hint text="Nenhuma despesa lançada." />}
          </Card>
        </Section>
      </View>
    </ScrollView>
    <DespesaSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} />
    </>
  );
}

function Mini({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <View>
      <Text style={{ color: C.fg3, marginBottom: 2, fontSize: 13 }}>{label}</Text>
      <Text style={{ fontFamily: 'monospace', color, fontWeight: '600', fontSize: 15 }}>{value}</Text>
    </View>
  );
}
