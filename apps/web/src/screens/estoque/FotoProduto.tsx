/**
 * Foto do produto: envio manual, busca automática e remoção.
 *
 * TRÊS CAMINHOS, DE CONFIABILIDADE DIFERENTE — e a interface diz qual é qual,
 * porque num caixa a foto errada faz o operador registrar o item errado:
 *
 * 1. **Enviar foto** — sempre funciona, inclusive offline, sem questão de
 *    licença. É o caminho principal, e por isso vem primeiro.
 * 2. **Buscar pelo código de barras** — casa o produto EXATO em catálogos
 *    abertos. Só aparece quando o item tem GTIN cadastrado; sem ele a busca
 *    exata é impossível e prometer o botão seria mentira.
 * 3. **Buscar pelo nome** — aproximada, exige chave do próprio cliente e SEMPRE
 *    passa por confirmação visual. Nunca aplica sozinha.
 *
 * Em nenhum caso guardamos link externo: a escolhida é baixada e passa a ser
 * servida por nós. Link de terceiro muda, morre, e não existe quando o caixa
 * está sem internet.
 */
import { useRef, useState } from 'react';
import { Button } from '../../ui/primitives';
import { Icons } from '../../ui/icons';
import { api } from '../../lib/api';

interface Sugestao {
  url: string;
  titulo: string;
  fonte: 'open-food-facts' | 'google';
  precisao: 'exata' | 'aproximada';
}

export function FotoProduto({ itemId, imagemUrl, temGtin, automatica, onMudou }: {
  itemId: string;
  imagemUrl: string | null;
  temGtin: boolean;
  /** A foto foi escolhida pelo robô? Merece revisão do lojista. */
  automatica?: boolean;
  onMudou: (url: string | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [sugestoes, setSugestoes] = useState<Sugestao[] | null>(null);

  const base = (api.defaults.baseURL ?? '').replace(/\/$/, '');

  function falha(e: unknown, padrao: string) {
    const msg = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
    setErro(msg ?? padrao);
  }

  async function enviar(arquivo: File) {
    setErro(null); setOcupado('envio');
    try {
      const fd = new FormData();
      fd.append('file', arquivo);
      const { data } = await api.post<{ imagemUrl: string }>(`/estoque/itens/${itemId}/imagem`, fd);
      onMudou(data.imagemUrl);
      setSugestoes(null);
    } catch (e) { falha(e, 'Não foi possível enviar a foto.'); }
    finally { setOcupado(null); }
  }

  async function buscar(fonte: 'gtin' | 'nome') {
    setErro(null); setSugestoes(null); setOcupado(fonte);
    try {
      const { data } = await api.get<{ sugestoes: Sugestao[] }>(`/estoque/itens/${itemId}/imagem/sugestoes`, { params: { fonte } });
      setSugestoes(data.sugestoes);
    } catch (e) { falha(e, 'A busca falhou.'); }
    finally { setOcupado(null); }
  }

  async function aplicar(url: string) {
    setErro(null); setOcupado('aplicar');
    try {
      const { data } = await api.post<{ imagemUrl: string }>(`/estoque/itens/${itemId}/imagem/aplicar`, { url });
      onMudou(data.imagemUrl);
      setSugestoes(null);
    } catch (e) { falha(e, 'Não foi possível usar essa imagem.'); }
    finally { setOcupado(null); }
  }

  async function remover() {
    setErro(null); setOcupado('remover');
    try {
      await api.delete(`/estoque/itens/${itemId}/imagem`);
      onMudou(null);
    } catch (e) { falha(e, 'Não foi possível remover a foto.'); }
    finally { setOcupado(null); }
  }

  return (
    <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
      <div style={{
        width: 104, height: 104, flexShrink: 0, borderRadius: 10, overflow: 'hidden',
        background: 'var(--bg-0)', border: '1px solid var(--bd-1)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'var(--fg-3)',
      }}>
        {imagemUrl
          ? <img src={base + imagemUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
          : <Icons.package size={26} />}
      </div>

      <div style={{ flex: 1, minWidth: 220, display: 'flex', flexDirection: 'column', gap: 8 }}>
        {/* Os catálogos são comunitários e podem ter entrada errada. Dizer que a
            foto veio da máquina é o que permite ao lojista corrigir ANTES de o
            operador ver a imagem errada no caixa. */}
        {imagemUrl && automatica && (
          <div style={{ fontSize: 12.5, color: 'var(--fg-3)' }}>
            Foto obtida automaticamente pelo código de barras — confira se é o produto certo.
          </div>
        )}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Button type="button" variant="primary" icon={<Icons.plus size={13} />}
                  disabled={!!ocupado} onClick={() => inputRef.current?.click()}>
            {ocupado === 'envio' ? 'Enviando…' : 'Enviar foto'}
          </Button>

          {/* Só oferece a busca exata quando ela é possível. Um botão que sempre
              responde "este item não tem código de barras" é ruído. */}
          {temGtin && (
            <Button type="button" variant="ghost" disabled={!!ocupado} onClick={() => buscar('gtin')}>
              {ocupado === 'gtin' ? 'Buscando…' : 'Buscar pelo código de barras'}
            </Button>
          )}

          <Button type="button" variant="ghost" disabled={!!ocupado} onClick={() => buscar('nome')}>
            {ocupado === 'nome' ? 'Buscando…' : 'Buscar pelo nome'}
          </Button>

          {imagemUrl && (
            <Button type="button" variant="ghost" disabled={!!ocupado} onClick={remover}>Remover</Button>
          )}
        </div>

        <input ref={inputRef} type="file" accept="image/png,image/jpeg,image/webp" style={{ display: 'none' }}
               onChange={(e) => { const f = e.target.files?.[0]; if (f) void enviar(f); e.target.value = ''; }} />

        {erro && (
          <div style={{ fontSize: 13, color: 'var(--danger)', background: 'var(--danger-soft)', padding: '8px 10px', borderRadius: 7 }}>
            {erro}
          </div>
        )}

        {sugestoes && sugestoes.length === 0 && (
          <div style={{ fontSize: 13, color: 'var(--fg-3)' }}>Nada encontrado.</div>
        )}

        {sugestoes && sugestoes.length > 0 && (
          <div>
            <div style={{ fontSize: 12.5, color: 'var(--fg-3)', marginBottom: 6 }}>
              {sugestoes[0]!.precisao === 'exata'
                ? 'Casado pelo código de barras — confira antes de usar.'
                : 'Resultado APROXIMADO por nome: confira se é mesmo este produto.'}
            </div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {sugestoes.map((s) => (
                <button key={s.url} type="button" title={s.titulo} disabled={!!ocupado}
                        onClick={() => aplicar(s.url)}
                        style={{
                          width: 76, height: 76, padding: 0, borderRadius: 8, overflow: 'hidden',
                          border: `1px solid ${s.precisao === 'exata' ? 'var(--success)' : 'var(--bd-1)'}`,
                          background: 'var(--bg-0)', cursor: 'pointer',
                        }}>
                  <img src={s.url} alt={s.titulo} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
