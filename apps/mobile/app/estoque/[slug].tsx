import { useState, useMemo } from 'react';
import { ScrollView, View, Text } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { C } from '../../src/theme';
import { Icons } from '../../src/icons';
import { TopBar, IconBtn, Card, Chips, Badge, Hint } from '../../src/ui';
import { Pressable } from 'react-native';
import { useAuth } from '../../src/auth';
import { useItensEstoque, useEstoqueResumo, type ItemEstoque } from '../../src/data';
import { ItemSheet } from '../../src/sheets';
import { ItemAcoes } from '../../src/estoque-acoes';
import { tonsPorCategoria, tomDe } from '@churrascaria/shared';

function statusCor(it: ItemEstoque): string {
  const s = it.status?.toLowerCase() ?? '';
  if (it.quantidadeAtual === 0 || s.includes('zer')) return C.danger;
  if (it.quantidadeAtual < it.quantidadeMinima || s.includes('baix')) return C.warning;
  return C.success;
}



export default function EstoqueSlug() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const router = useRouter();
  const { empresaSelecionada } = useAuth();
  const empresaId = empresaSelecionada?.id;

  const itensQ = useItensEstoque(empresaId, slug);
  const resumoQ = useEstoqueResumo(empresaId);
  const meta = resumoQ.data?.find((t) => t.tipo === slug);
  const itens = itensQ.data?.data ?? [];

  const categorias = useMemo(
    () => Array.from(new Set(itens.map((i) => i.categoria).filter((c): c is string => !!c))),
    [itens],
  );
  // Cor da categoria pelo conjunto presente, não por palavra-chave: a versão
  // anterior testava 'bov'/'frango'/'suín' e pintava de cinza tudo que não fosse
  // carne — ou seja, o estoque inteiro de qualquer cliente que não seja açougue.
  const tons = useMemo(() => tonsPorCategoria(categorias), [categorias]);
  const [filtro, setFiltro] = useState('Todos');
  const [addOpen, setAddOpen] = useState(false);
  const filtrados = itens.filter((i) => filtro === 'Todos' || (filtro === 'Baixo' ? i.quantidadeAtual < i.quantidadeMinima : i.categoria === filtro));
  const baixo = itens.filter((i) => i.quantidadeAtual < i.quantidadeMinima).length;
  const [sel, setSel] = useState<ItemEstoque | null>(null);

  return (
    <View style={{ flex: 1, backgroundColor: C.bg0 }}>
      <TopBar
        title={meta?.label ?? slug}
        subtitle={`${itens.length} itens · ${baixo} em baixa`}
        leading={<IconBtn onPress={() => router.back()}><Icons.chevLeft size={16} color={C.fg1} /></IconBtn>}
        trailing={<IconBtn active onPress={() => setAddOpen(true)}><Icons.plus size={16} color={C.accent} /></IconBtn>}
        padBottom={8}
      />
      <ItemSheet open={addOpen} onClose={() => setAddOpen(false)} empresaId={empresaId} tipoFixo={{ slug: slug as string, label: meta?.label ?? (slug as string) }} />
      <Chips options={['Todos', 'Baixo', ...categorias]} value={filtro} onChange={setFiltro} />

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 8 }}>
        {itensQ.isLoading && <Hint text="Carregando…" />}
        {itensQ.data && filtrados.length === 0 && <Hint text="Nenhum item encontrado." />}

        {filtrados.map((it) => {
          const cor = statusCor(it);
          return (
            <Pressable key={it.id} onPress={() => setSel(it)} style={({ pressed }) => pressed && { opacity: 0.7 }}>
              <Card style={{ padding: 12, borderLeftWidth: 3, borderLeftColor: cor }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ fontSize: 15, fontWeight: '600', color: C.fg0, marginBottom: 4 }}>{it.nome}</Text>
                    <View style={{ flexDirection: 'row', gap: 4, flexWrap: 'wrap' }}>
                      {!!it.categoria && <Badge tone={tomDe(tons, it.categoria)}>{it.categoria}</Badge>}
                    </View>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <Text style={{ fontFamily: 'monospace', fontSize: 22, fontWeight: '700', color: cor }}>{it.quantidadeAtual}</Text>
                    <Text style={{ fontSize: 12, color: C.fg3, marginTop: 2 }}>min {it.quantidadeMinima}</Text>
                  </View>
                  <Icons.chevRight size={15} color={C.fg3} />
                </View>
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>

      <ItemAcoes item={sel} onClose={() => setSel(null)} />
    </View>
  );
}
