/**
 * Leitor de QR de item de estoque.
 *
 * O botão QR existia na barra da aba Estoque sem handler — o ícone estava lá,
 * ninguém tinha ligado. E é justamente a função que faz mais sentido no celular:
 * apontar a câmera para a etiqueta na prateleira em vez de procurar pelo nome.
 *
 * A busca é `GET /estoque/itens/qr/:codigo`, que já existia. Item de outro tenant
 * responde 404 (ADR-019) — nem confirma que o código existe.
 */
import { useState } from 'react';
import { Modal, View, Text, Pressable, ActivityIndicator } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { C } from './theme';
import { Icons } from './icons';
import { Card } from './ui';
import { api } from './api';

interface ItemLido {
  id: string; nome: string; categoria: string | null; tipoEstoque: string;
  quantidadeAtual: string | number; quantidadeMinima: string | number; unidadeMedida: string | null;
}

export function QrSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [permissao, pedirPermissao] = useCameraPermissions();
  const [buscando, setBuscando] = useState(false);
  const [item, setItem] = useState<ItemLido | null>(null);
  const [erro, setErro] = useState<string | null>(null);

  async function lido(codigo: string) {
    if (buscando || item) return; // a câmera dispara em rajada — uma leitura basta
    setBuscando(true); setErro(null);
    try {
      const { data } = await api.get<ItemLido>(`/estoque/itens/qr/${encodeURIComponent(codigo)}`);
      setItem(data);
    } catch (e) {
      const s = (e as { response?: { status?: number } })?.response?.status;
      setErro(s === 404 ? 'Nenhum item desta empresa com esse código.' : 'Não foi possível consultar o código.');
    } finally {
      setBuscando(false);
    }
  }

  function fechar() { setItem(null); setErro(null); onClose(); }

  return (
    <Modal visible={open} animationType="slide" onRequestClose={fechar}>
      <View style={{ flex: 1, backgroundColor: C.bg0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 16, paddingTop: 52 }}>
          <Text style={{ fontSize: 17, fontWeight: '700', color: C.fg0 }}>Ler etiqueta</Text>
          <Pressable onPress={fechar} hitSlop={10}><Icons.x size={20} color={C.fg1} /></Pressable>
        </View>

        {/* Permissão é pedida na hora do uso, não no boot: o usuário entende por quê. */}
        {!permissao?.granted ? (
          <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 }}>
            <Icons.qr size={40} color={C.fg3} />
            <Text style={{ color: C.fg2, fontSize: 15, textAlign: 'center', lineHeight: 22 }}>
              Para ler a etiqueta do item, o app precisa acessar a câmera.
            </Text>
            <Pressable
              onPress={pedirPermissao}
              style={{ backgroundColor: C.accent, paddingHorizontal: 20, paddingVertical: 11, borderRadius: 10 }}
            >
              <Text style={{ color: '#fff', fontWeight: '600', fontSize: 15 }}>Permitir câmera</Text>
            </Pressable>
          </View>
        ) : item ? (
          <View style={{ padding: 16, gap: 12 }}>
            <Card style={{ padding: 16 }}>
              <Text style={{ fontSize: 12, color: C.fg3, textTransform: 'uppercase', letterSpacing: 0.5 }}>{item.tipoEstoque}</Text>
              <Text style={{ fontSize: 20, fontWeight: '700', color: C.fg0, marginTop: 4 }}>{item.nome}</Text>
              {item.categoria && <Text style={{ fontSize: 14, color: C.fg3, marginTop: 2 }}>{item.categoria}</Text>}
              <View style={{ flexDirection: 'row', gap: 22, marginTop: 14 }}>
                <View>
                  <Text style={{ fontSize: 13, color: C.fg3 }}>Saldo</Text>
                  <Text style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: '700', color: Number(item.quantidadeAtual) < Number(item.quantidadeMinima) ? C.danger : C.success }}>
                    {Number(item.quantidadeAtual)} {item.unidadeMedida ?? ''}
                  </Text>
                </View>
                <View>
                  <Text style={{ fontSize: 13, color: C.fg3 }}>Mínimo</Text>
                  <Text style={{ fontFamily: 'monospace', fontSize: 20, fontWeight: '700', color: C.fg1 }}>
                    {Number(item.quantidadeMinima)}
                  </Text>
                </View>
              </View>
            </Card>
            <Pressable
              onPress={() => { setItem(null); setErro(null); }}
              style={{ alignSelf: 'center', paddingVertical: 12, paddingHorizontal: 18 }}
            >
              <Text style={{ color: C.accent, fontWeight: '600', fontSize: 15 }}>Ler outra etiqueta</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={{ flex: 1, overflow: 'hidden' }}>
              <CameraView
                style={{ flex: 1 }}
                barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
                onBarcodeScanned={({ data }) => void lido(data)}
              />
            </View>
            <View style={{ padding: 16, gap: 10, alignItems: 'center' }}>
              {buscando && <ActivityIndicator color={C.accent} />}
              {erro && (
                <View style={{ padding: 10, borderRadius: 8, backgroundColor: C.dangerSoft, width: '100%' }}>
                  <Text style={{ color: C.danger, fontSize: 14, textAlign: 'center' }}>{erro}</Text>
                </View>
              )}
              {!buscando && !erro && (
                <Text style={{ color: C.fg3, fontSize: 14 }}>Aponte para o QR Code da etiqueta</Text>
              )}
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}
