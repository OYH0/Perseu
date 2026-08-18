import { useState } from 'react';
import { View, Text, ScrollView, Pressable, Alert } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { C, type Tone } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, IconBtn, KPI, Card, Badge, Hint, Section } from '../../src/ui';
import { useAuth } from '../../src/auth';
import { useDocumentoCompra } from '../../src/data';
import { api } from '../../src/api';
import { fmtMoeda, fmtDiaMes } from '../../src/format';

const vinculoTone: Record<string, Tone> = {
  vinculado: 'success',
  sugerido: 'warning',
  pendente: 'danger',
  novo: 'info',
  ignorado: 'neutral',
};

export default function CompraDetalhe() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;
  const qc = useQueryClient();
  const [erro, setErro] = useState<string | null>(null);

  const q = useDocumentoCompra(id, empresaId);
  const d = q.data;

  const aprovar = useMutation({
    mutationFn: async () =>
      (await api.post(`/compras/documentos/${id}/aprovar`, { empresaId })).data,
    onSuccess: () => {
      setErro(null);
      qc.invalidateQueries({ queryKey: ['compras'] });
      qc.invalidateQueries({ queryKey: ['estoque'] });
      qc.invalidateQueries({ queryKey: ['despesas'] });
      Alert.alert('Aprovado', 'A cascata foi lançada: estoque, custo médio e conta a pagar.');
    },
    onError: (e: { response?: { data?: { error?: string } } }) =>
      setErro(e.response?.data?.error ?? 'Não foi possível aprovar.'),
  });

  const itens = d?.itens ?? [];
  const pendentes = itens.filter((i) => i.statusVinculo !== 'vinculado' && i.statusVinculo !== 'ignorado');
  const podeAprovar = d?.status === 'conferencia' && pendentes.length === 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title={d?.fornecedorNome ?? 'Documento'}
        subtitle={d?.numeroNota ? 'NF ' + d.numeroNota : 'compra'}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        padBottom={8}
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 12 }} showsVerticalScrollIndicator={false}>
        {q.isLoading && <Hint text="Carregando documento…" />}

        {d && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <KPI
                label="Valor"
                value={d.valorTotal != null ? fmtMoeda(Number(d.valorTotal)) : '—'}
                sub={d.dataEmissao ? 'emitida ' + fmtDiaMes(d.dataEmissao) : undefined}
                tone="neutral"
                icon={<Icons.dollar size={11} color={C.fg2} />}
              />
              <KPI
                label="Itens"
                value={String(itens.length)}
                sub={pendentes.length > 0 ? pendentes.length + ' pendente(s)' : 'todos vinculados'}
                tone={pendentes.length > 0 ? 'warning' : 'success'}
                icon={<Icons.box size={11} color={pendentes.length > 0 ? C.warning : C.success} />}
              />
            </View>

            {!!d.parcelas?.length && (
              <Section title={'Parcelas (' + d.parcelas.length + ')'}>
                <Card style={{ padding: 0 }}>
                  {d.parcelas.map((p, i, arr) => (
                    <View
                      key={p.numero + i}
                      style={{
                        flexDirection: 'row',
                        paddingVertical: 10,
                        paddingHorizontal: 12,
                        borderBottomWidth: i < arr.length - 1 ? 1 : 0,
                        borderBottomColor: C.bd1,
                      }}
                    >
                      <Text style={{ flex: 1, fontSize: 12.5, color: C.fg1 }}>
                        Parcela {p.numero} · vence {fmtDiaMes(p.vencimento)}
                      </Text>
                      <Text style={{ fontFamily: 'monospace', fontSize: 12.5, color: C.fg0, fontWeight: '600' }}>
                        {fmtMoeda(Number(p.valor))}
                      </Text>
                    </View>
                  ))}
                </Card>
              </Section>
            )}

            <Section title={'Itens (' + itens.length + ')'}>
              <View style={{ gap: 6 }}>
                {itens.map((it) => {
                  const tone = vinculoTone[it.statusVinculo] ?? 'neutral';
                  return (
                    <Card key={it.id} style={{ padding: 11 }}>
                      <Text numberOfLines={2} style={{ fontSize: 12.5, color: C.fg0, fontWeight: '500', marginBottom: 5 }}>
                        {it.descricaoNota}
                      </Text>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Badge tone={tone}>{it.statusVinculo}</Badge>
                        <Text style={{ fontSize: 11, color: C.fg3 }}>
                          {Number(it.quantidade)} {it.unidade ?? ''} × {fmtMoeda(Number(it.valorUnitario))}
                        </Text>
                        <View style={{ flex: 1 }} />
                        <Text style={{ fontFamily: 'monospace', fontSize: 12.5, color: C.fg0, fontWeight: '600' }}>
                          {fmtMoeda(Number(it.valorLiquido ?? it.valorTotal))}
                        </Text>
                      </View>
                      {(it.produto?.nome ?? it.produtoNomeSnapshot) && (
                        <Text style={{ fontSize: 10.5, color: C.fg4, marginTop: 4 }}>
                          → {it.produto?.nome ?? it.produtoNomeSnapshot}
                          {it.confianca != null ? ' · ' + Number(it.confianca).toFixed(0) + '%' : ''}
                        </Text>
                      )}
                    </Card>
                  );
                })}
              </View>
            </Section>

            {erro && (
              <Card style={{ padding: 11, borderLeftWidth: 3, borderLeftColor: C.danger }}>
                <Text style={{ fontSize: 12, color: C.danger }}>{erro}</Text>
              </Card>
            )}

            {d.status === 'lancado' ? (
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: C.success }}>
                <Text style={{ fontSize: 12.5, color: C.success, fontWeight: '600' }}>Documento já lançado</Text>
                <Text style={{ fontSize: 11.5, color: C.fg3, marginTop: 3 }}>
                  Estoque, custo médio e conta a pagar já foram gerados.
                </Text>
              </Card>
            ) : (
              <Pressable
                onPress={() => aprovar.mutate()}
                disabled={!podeAprovar || aprovar.isPending}
                style={{
                  backgroundColor: podeAprovar ? C.accent : C.bg2,
                  borderRadius: 10,
                  paddingVertical: 14,
                  alignItems: 'center',
                  opacity: aprovar.isPending ? 0.6 : 1,
                }}
              >
                <Text style={{ color: podeAprovar ? '#fff' : C.fg3, fontSize: 13.5, fontWeight: '700' }}>
                  {aprovar.isPending ? 'Aprovando…' : 'Aprovar e lançar'}
                </Text>
              </Pressable>
            )}

            {!podeAprovar && d.status === 'conferencia' && (
              <Text style={{ fontSize: 11.5, color: C.fg3, textAlign: 'center' }}>
                Resolva os {pendentes.length} item(ns) pendente(s) no CRM web antes de aprovar.
              </Text>
            )}
          </>
        )}
      </ScrollView>
    </View>
  );
}
