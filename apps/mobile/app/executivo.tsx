import { useState } from 'react';
import { View, Text, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { C } from '../src/theme';
import { Icons } from '../src/icons';
import { TopBar, IconBtn, KPI, Card, Chips, Hint, Section } from '../src/ui';
import { useAuth } from '../src/auth';
import { useDashboardExecutivo, useFluxoCaixa, type TopItem } from '../src/data';
import { fmtCompact, fmtDiaMes } from '../src/format';

const PERIODOS = ['Mes', 'Trimestre', 'Ano'];
const paraParam: Record<string, string> = { Mes: 'mes', Trimestre: 'trimestre', Ano: 'ano' };

export default function Executivo() {
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const [p, setP] = useState('Mes');

  const q = useDashboardExecutivo(empresaSelecionada?.id, paraParam[p]);
  const fluxoQ = useFluxoCaixa(empresaSelecionada?.id, '30');
  const d = q.data;
  const saldo30 = fluxoQ.data?.totais.saldoPrevisto ?? 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title="Visão executiva"
        subtitle="Onde o dinheiro está travado"
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        <Chips options={PERIODOS} value={p} onChange={setP} />

        {q.isLoading && <Hint text="Carregando indicadores…" />}
        {q.isError && <Hint text="Não foi possível carregar os indicadores." />}

        {d && (
          <>
            {/* O endpoint entrega RISCO e concentração — não receita/despesa do
                período (isso é o DRE). A tela mostra o que ele realmente manda. */}
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="A pagar vencido"
                value={fmtCompact(d.risco.valorVencido)}
                sub={`${d.risco.contasVencidas} conta(s)`}
                tone={d.risco.valorVencido > 0 ? 'danger' : 'neutral'}
                icon={<Icons.trendingDown size={11} color={d.risco.valorVencido > 0 ? C.danger : C.fg3} />}
              />
              <KPI
                label="A receber vencido"
                value={fmtCompact(d.risco.valorAReceberVencido)}
                sub={`${d.risco.recebimentosVencidos} título(s)`}
                tone={d.risco.valorAReceberVencido > 0 ? 'warning' : 'neutral'}
                icon={<Icons.dollar size={11} color={d.risco.valorAReceberVencido > 0 ? C.warning : C.fg3} />}
              />
            </View>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="Caixa 30d"
                value={fluxoQ.data ? fmtCompact(saldo30) : '—'}
                sub="saldo previsto"
                tone={saldo30 >= 0 ? 'info' : 'danger'}
                icon={<Icons.chart size={11} color={saldo30 >= 0 ? C.info : C.danger} />}
              />
              <KPI
                label="Vencendo"
                value={String(d.agenda.length)}
                sub="próximos lançamentos"
                tone="accent"
                icon={<Icons.calendar size={11} color={C.accent} />}
              />
            </View>

            <Concentracao titulo="Maiores despesas por categoria" itens={d.topCategorias} />
            <Concentracao titulo="Maiores fornecedores" itens={d.topFornecedores} />
            <Concentracao titulo="Maiores clientes" itens={d.topClientes} />

            {d.agenda.length > 0 && (
              <Section title="Agenda">
                <Card style={{ padding: 0 }}>
                  {d.agenda.slice(0, 8).map((a, i, arr) => (
                    <View
                      key={`${a.tipo}-${a.data}-${a.descricao}-${i}`}
                      style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: C.bd1 }}
                    >
                      <View style={{ flex: 1 }}>
                        <Text numberOfLines={1} style={{ fontSize: 14, color: C.fg1 }}>{a.descricao}</Text>
                        <Text numberOfLines={1} style={{ fontSize: 13, color: C.fg3, marginTop: 1 }}>
                          {a.parte ? `${a.parte} · ` : ''}{fmtDiaMes(a.data)}{a.dias < 0 ? ` · ${Math.abs(a.dias)}d em atraso` : ''}
                        </Text>
                      </View>
                      <Text style={{ fontFamily: 'monospace', fontSize: 14, fontWeight: '600', color: a.dias < 0 ? C.danger : C.fg0 }}>
                        {fmtCompact(a.valor)}
                      </Text>
                    </View>
                  ))}
                </Card>
              </Section>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}

/** Lista "quem concentra o valor" — mesma anatomia para categorias, fornecedores e clientes. */
function Concentracao({ titulo, itens }: { titulo: string; itens: TopItem[] }) {
  if (!itens?.length) return null;
  const maior = Math.max(...itens.map((i) => i.total), 1);
  return (
    <Section title={titulo}>
      <Card style={{ padding: 0 }}>
        {itens.slice(0, 6).map((c, i, arr) => (
          <View
            key={`${c.label}-${i}`}
            style={{ paddingVertical: 10, paddingHorizontal: 12, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: C.bd1 }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Text numberOfLines={1} style={{ flex: 1, fontSize: 14, color: C.fg1 }}>{c.label}</Text>
              <Text style={{ fontFamily: 'monospace', fontSize: 14, color: C.fg0, fontWeight: '600' }}>{fmtCompact(c.total)}</Text>
            </View>
            {/* Barra proporcional: mostra a concentração sem precisar ler os números. */}
            <View style={{ height: 3, borderRadius: 2, backgroundColor: C.bg3, marginTop: 6, overflow: 'hidden' }}>
              <View style={{ width: `${Math.round((c.total / maior) * 100)}%`, height: '100%', backgroundColor: C.accent }} />
            </View>
          </View>
        ))}
      </Card>
    </Section>
  );
}
