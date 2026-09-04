import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, setToken, getToken, type ApiError, type CaixaResumo, type ClienteHistorico, type ClientePdv, type CupomResultado, type Impressora, type LogCaixa, type LoginResp, type Produto, type UltimaVenda, urlFotoProduto } from './api';
import { executarImpressao, imprimirComprovanteCaixa } from './print';
import type { ComprovanteCaixa } from './api';
import { protegerVenda } from './venda-aberta';

const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

interface LojaSel { id: string; nome: string; operador: string }
interface Empresa { id: string; nome: string }
interface Sessao { operador: { id: string; nome: string }; empresas: Empresa[] }

function ler<T>(k: string): T | null { try { return JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { return null; } }
function gravar(k: string, v: unknown) { if (v == null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); }

export function App() {
  const [sessao, setSessao] = useState<Sessao | null>(() => ler<Sessao>('pdv.session'));
  const [loja, setLojaState] = useState<Empresa | null>(() => ler<Empresa>('pdv.loja'));
  const [caixa, setCaixa] = useState<CaixaResumo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [locked, setLocked] = useState(false);

  // Logout forçado quando a API responde 401 (token expirado).
  useEffect(() => {
    const h = () => { setSessao(null); setLojaState(null); setCaixa(null); gravar('pdv.session', null); gravar('pdv.loja', null); };
    window.addEventListener('pdv-logout', h);
    return () => window.removeEventListener('pdv-logout', h);
  }, []);

  const recarregarCaixa = useCallback(async () => {
    if (!loja) return;
    setCarregando(true);
    try { setCaixa(await api.caixaAberto(loja.id)); } catch { setCaixa({ aberto: false }); }
    setCarregando(false);
  }, [loja]);
  useEffect(() => { void recarregarCaixa(); }, [recarregarCaixa]);

  // Bloqueio automático por inatividade (5/10/15 min, configurável na tela de bloqueio).
  useEffect(() => {
    if (locked || !caixa?.aberto) return;
    const mins = Number(ler<number>('pdv.autolock') ?? 10);
    if (!mins) return;
    let t: ReturnType<typeof setTimeout>;
    const lock = async () => { try { if (caixa.caixaId) await api.bloquearCaixa(caixa.caixaId); } catch { /* best-effort */ } setLocked(true); };
    const reset = () => { clearTimeout(t); t = setTimeout(lock, mins * 60000); };
    const evs = ['mousemove', 'keydown', 'click', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, reset));
    reset();
    return () => { clearTimeout(t); evs.forEach((e) => window.removeEventListener(e, reset)); };
  }, [locked, caixa?.aberto, caixa?.caixaId]);

  async function bloquear() { try { if (caixa?.caixaId) await api.bloquearCaixa(caixa.caixaId); } catch { /* best-effort */ } setLocked(true); }
  function onUnlock(r: LoginResp) {
    const s: Sessao = { operador: r.operador, empresas: r.empresas };
    setSessao(s); gravar('pdv.session', s); // troca de operador troca a sessão (Caixa remonta via key)
    setLocked(false);
  }

  function setLoja(l: Empresa | null) { setLojaState(l); gravar('pdv.loja', l); setCaixa(null); }
  function onLogin(r: LoginResp) {
    const s: Sessao = { operador: r.operador, empresas: r.empresas };
    setSessao(s); gravar('pdv.session', s);
    if (r.empresas.length === 1) setLoja(r.empresas[0]!); // loja única → abre direto
  }
  function sair() { setToken(null); setSessao(null); setLojaState(null); setCaixa(null); gravar('pdv.session', null); gravar('pdv.loja', null); }
  // Operador com várias lojas volta ao seletor; com uma só, sai.
  const trocar = () => { if (sessao && sessao.empresas.length > 1) setLoja(null); else sair(); };

  if (!getToken() || !sessao) return <Login onLogin={onLogin} />;
  if (!loja) return <EscolherLoja operador={sessao.operador.nome} empresas={sessao.empresas} onEscolher={setLoja} onSair={sair} />;

  const lojaSel: LojaSel = { id: loja.id, nome: loja.nome, operador: sessao.operador.nome };
  if (carregando && !caixa) return <Centro>Carregando…</Centro>;
  if (!caixa?.aberto) return <AbrirCaixa loja={lojaSel} onAberto={recarregarCaixa} onTrocarLoja={trocar} />;
  return (
    <>
      <Caixa key={sessao.operador.id} loja={lojaSel} caixa={caixa} onMudou={recarregarCaixa} onTrocarLoja={trocar} onBloquear={bloquear} />
      {locked && <LockScreen loja={lojaSel} caixaId={caixa.caixaId!} onUnlock={onUnlock} onSair={sair} />}
    </>
  );
}

/* ───────── Login do operador (código + PIN) ───────── */
function Login({ onLogin }: { onLogin: (r: LoginResp) => void }) {
  const [codigo, setCodigo] = useState('');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function entrar() {
    if (!codigo.trim() || !pin.trim()) return setErro('Informe código e PIN.');
    setBusy(true); setErro(null);
    try { onLogin(await api.login(codigo.trim(), pin.trim())); } catch (e) { setErro((e as Error).message); setBusy(false); }
  }
  return (
    <Centro>
      <div style={card}>
        <Logo />
        <h1 style={{ fontSize: 22, fontWeight: 800, marginTop: 14 }}>PerseuPDV</h1>
        <p style={{ color: 'var(--fg2)', fontSize: 14, marginBottom: 20 }}>Entre com seu código de operador e PIN.</p>
        {erro && <Erro>{erro}</Erro>}
        <label style={lbl}>Código</label>
        <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Ex: 1001" style={input} autoFocus onKeyDown={(e) => e.key === 'Enter' && entrar()} />
        <label style={{ ...lbl, marginTop: 14 }}>PIN</label>
        <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" placeholder="••••" style={input} onKeyDown={(e) => e.key === 'Enter' && entrar()} />
        <button onClick={entrar} disabled={busy} style={{ ...btnPrimary, marginTop: 22 }}>{busy ? 'Entrando…' : 'Entrar'}</button>
      </div>
    </Centro>
  );
}

/* ───────── Seleção de loja (só as autorizadas) ───────── */
function EscolherLoja({ operador, empresas, onEscolher, onSair }: { operador: string; empresas: Empresa[]; onEscolher: (e: Empresa) => void; onSair: () => void }) {
  return (
    <Centro>
      <div style={card}>
        <Logo />
        <h1 style={{ fontSize: 20, fontWeight: 800, marginTop: 14 }}>Bem-vindo, {operador}</h1>
        <p style={{ color: 'var(--fg2)', fontSize: 14, marginBottom: 16 }}>Escolha a loja para operar:</p>
        {empresas.map((e) => (
          <button key={e.id} onClick={() => onEscolher(e)} style={rowBtn}>{e.nome}</button>
        ))}
        <button onClick={onSair} style={btnGhost}>Sair</button>
      </div>
    </Centro>
  );
}

/* ───────── Indicador offline (poll do /sync/status) ───────── */
type SyncEstado = 'sincronizado' | 'sincronizando' | 'offline';
function useSync(): { estado: SyncEstado; pendentes: number } {
  const [estado, setEstado] = useState<SyncEstado>('sincronizado');
  const [pendentes, setPendentes] = useState(0);
  useEffect(() => {
    let vivo = true;
    const tick = async () => {
      try {
        const s = await api.syncStatus();
        if (!vivo) return;
        setPendentes(s.pendentes);
        setEstado(s.pendentes > 0 ? 'sincronizando' : 'sincronizado');
      } catch { if (vivo) setEstado('offline'); }
    };
    void tick();
    const t = setInterval(tick, 4000);
    return () => { vivo = false; clearInterval(t); };
  }, []);
  return { estado, pendentes };
}
function OfflineBadge() {
  const { estado, pendentes } = useSync();
  const cfg = {
    sincronizado: { c: 'var(--accent)', t: 'Sincronizado' },
    sincronizando: { c: 'var(--warning)', t: `Sincronizando${pendentes ? ` (${pendentes})` : ''}` },
    offline: { c: 'var(--danger)', t: 'Offline' },
  }[estado];
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 12.5, color: cfg.c, fontWeight: 600 }}>
      <span style={{ width: 9, height: 9, borderRadius: 9, background: cfg.c, boxShadow: `0 0 8px ${cfg.c}` }} />{cfg.t}
    </span>
  );
}

/* ───────── Abrir caixa ───────── */
function AbrirCaixa({ loja, onAberto, onTrocarLoja }: { loja: LojaSel; onAberto: () => void; onTrocarLoja: () => void }) {
  const [valor, setValor] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [fechado, setFechado] = useState<{ caixaId: string; fechadoEm: string } | null>(null);
  const [reabrir, setReabrir] = useState(false);
  const [supCod, setSupCod] = useState('');
  const [supPin, setSupPin] = useState('');

  useEffect(() => { api.ultimoCaixaFechado(loja.id).then((r) => setFechado(r.caixa)).catch(() => undefined); }, [loja.id]);

  async function abrir() {
    setErro(null); setBusy(true);
    try { await api.abrirCaixa({ empresaId: loja.id, operador: loja.operador, valorAbertura: Number(valor.replace(',', '.')) || 0 }); onAberto(); }
    catch (e) { setErro((e as Error).message); setBusy(false); }
  }

  async function tentarReabrir() {
    if (!fechado) return;
    setErro(null); setBusy(true);
    try { await api.reabrirCaixa(fechado.caixaId); onAberto(); } // papel próprio dispensa supervisor
    catch (e) {
      const err = e as ApiError;
      if (err.code === 'supervisor_requerido') { setReabrir(true); setBusy(false); return; } // pede supervisor
      setErro(err.message); setBusy(false);
    }
  }
  async function confirmarReabrir() {
    if (!fechado) return;
    if (!supCod.trim() || !supPin.trim()) return setErro('Informe código e PIN do supervisor.');
    setErro(null); setBusy(true);
    try {
      const r = await api.verificarSupervisor(supCod.trim(), supPin.trim(), loja.id, 'reabrir_caixa');
      await api.reabrirCaixa(fechado.caixaId, r.token);
      onAberto();
    } catch (e) { setErro((e as Error).message); setBusy(false); }
  }

  return (
    <Centro>
      <div style={card}>
        <Logo />
        <h1 style={{ fontSize: 22, fontWeight: 800, marginTop: 14 }}>Abrir caixa</h1>
        <p style={{ color: 'var(--fg2)', fontSize: 14, marginBottom: 20 }}>{loja.nome} · {loja.operador}</p>
        {erro && <Erro>{erro}</Erro>}
        {!reabrir ? (
          <>
            <label style={lbl}>Fundo de troco (abertura)</label>
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" style={input} autoFocus />
            <button onClick={abrir} disabled={busy} style={{ ...btnPrimary, marginTop: 22 }}>{busy ? 'Abrindo…' : 'Abrir caixa'}</button>
            {fechado && (
              <button onClick={tentarReabrir} disabled={busy} style={{ ...btnSec, width: '100%', padding: 12, marginTop: 8 }}>
                Reabrir caixa fechado às {new Date(fechado.fechadoEm).toLocaleString('pt-BR')}
              </button>
            )}
            <button onClick={onTrocarLoja} style={btnGhost}>Trocar loja</button>
          </>
        ) : (
          <>
            <p style={{ color: 'var(--fg3)', fontSize: 12.5, marginBottom: 10 }}>Reabertura exige autorização de supervisor.</p>
            <label style={lbl}>Código do supervisor</label>
            <input value={supCod} onChange={(e) => setSupCod(e.target.value)} style={input} autoFocus />
            <label style={{ ...lbl, marginTop: 10 }}>PIN do supervisor</label>
            <input value={supPin} onChange={(e) => setSupPin(e.target.value)} type="password" inputMode="numeric" style={input} onKeyDown={(e) => e.key === 'Enter' && confirmarReabrir()} />
            <button onClick={confirmarReabrir} disabled={busy} style={{ ...btnPrimary, marginTop: 16 }}>{busy ? 'Reabrindo…' : 'Reabrir caixa'}</button>
            <button onClick={() => setReabrir(false)} style={btnGhost}>Voltar</button>
          </>
        )}
      </div>
    </Centro>
  );
}

/* ───────── Caixa (PDV principal) ───────── */
interface CartItem { produtoId: string; nome: string; preco: number; qtd: number; estoque: number }
const PAGAMENTOS = [
  { v: 'dinheiro', label: 'Dinheiro', atalho: 'F5' }, { v: 'pix', label: 'Pix', atalho: 'F4' },
  { v: 'cartao_credito', label: 'Crédito', atalho: 'F6' }, { v: 'cartao_debito', label: 'Débito', atalho: '' }, { v: 'fiado', label: 'Fiado', atalho: '' },
];

function Caixa({ loja, caixa, onMudou, onTrocarLoja, onBloquear }: { loja: LojaSel; caixa: CaixaResumo; onMudou: () => void; onTrocarLoja: () => void; onBloquear: () => void }) {
  const [produtos, setProdutos] = useState<Produto[]>([]);
  const [busca, setBusca] = useState('');
  const [categoria, setCategoria] = useState('Todas');
  const [cart, setCart] = useState<CartItem[]>([]);

  // O carrinho não persiste: fechar a janela no meio de uma venda perde os itens
  // já bipados. Avisa o ambiente para que ele confirme antes (ver venda-aberta.ts).
  useEffect(() => protegerVenda(cart.length > 0), [cart.length]);
  const [pagamento, setPagamento] = useState('dinheiro');
  const [valorPago, setValorPago] = useState('');
  const [desconto, setDesconto] = useState('');
  const [cliente, setCliente] = useState<ClientePdv | null>(null);
  const [recibo, setRecibo] = useState<{ vendaId: string; total: number; troco: number; pago: boolean; cupom: CupomResultado | null; impressao: string } | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [modal, setModal] = useState<null | 'fechar' | 'mov' | 'cliente' | 'ultima' | 'impressao'>(null);
  const [supervisorPedido, setSupervisorPedido] = useState<null | { acao: string; motivo: string; onAprovar: (token: string) => void }>(null);
  const descontoRef = useRef<HTMLInputElement>(null);
  const codigoRef = useRef<HTMLInputElement>(null);

  const carregarProdutos = useCallback(() => {
    api.produtos(loja.id, busca || undefined).then((r) => setProdutos(r.data)).catch(() => undefined);
  }, [loja.id, busca]);
  useEffect(() => { carregarProdutos(); }, [carregarProdutos]);

  const categorias = useMemo(() => ['Todas', ...Array.from(new Set(produtos.map((p) => p.categoria).filter(Boolean)))], [produtos]);
  const filtrados = produtos.filter((p) => categoria === 'Todas' || p.categoria === categoria);

  const subtotal = useMemo(() => cart.reduce((s, c) => s + c.preco * c.qtd, 0), [cart]);
  const descNum = Math.max(0, Number((desconto || '0').replace(',', '.')) || 0);
  const total = Math.max(0, subtotal - descNum);
  const pagoNum = Number((valorPago || '0').replace(',', '.')) || 0;
  const troco = pagamento === 'dinheiro' && pagoNum > 0 ? Math.max(0, pagoNum - total) : 0;

  const add = useCallback((p: Produto) => {
    if (p.estoqueDisponivel <= 0) return;
    setCart((prev) => {
      const ex = prev.find((c) => c.produtoId === p.id);
      if (ex) return ex.qtd >= p.estoqueDisponivel ? prev : prev.map((c) => c.produtoId === p.id ? { ...c, qtd: c.qtd + 1 } : c);
      return [...prev, { produtoId: p.id, nome: p.nome, preco: p.precoVenda, qtd: 1, estoque: p.estoqueDisponivel }];
    });
  }, []);
  function setQtd(id: string, qtd: number) {
    setCart((prev) => prev.flatMap((c) => c.produtoId !== id ? [c] : (Math.min(qtd, c.estoque) <= 0 ? [] : [{ ...c, qtd: Math.min(qtd, c.estoque) }])));
  }
  function limpar() { setCart([]); setValorPago(''); setDesconto(''); setPagamento('dinheiro'); setCliente(null); setErro(null); }

  // Leitor de código de barras: Enter → casa por código ou nome e adiciona.
  function lerCodigo(valor: string) {
    const v = valor.trim().toLowerCase();
    if (!v) return;
    const achado = produtos.find((p) => (p.codigo ?? '').toLowerCase() === v) ?? produtos.find((p) => p.nome.toLowerCase().includes(v));
    if (achado) { add(achado); if (codigoRef.current) codigoRef.current.value = ''; setErro(null); }
    else setErro(`Nada encontrado para "${valor}".`);
  }

  const finalizar = useCallback(async (aprovacao?: string) => {
    setErro(null);
    if (cart.length === 0) return setErro('Carrinho vazio.');
    if (pagamento === 'fiado' && !cliente) return setErro('Fiado exige cliente identificado (F2).');
    try {
      const v = await api.vender({
        empresaId: loja.id, operador: loja.operador, caixaId: caixa.caixaId, clienteId: cliente?.id,
        itens: cart.map((c) => ({ produtoId: c.produtoId, quantidade: c.qtd, precoUnitario: c.preco })),
        formaPagamento: pagamento, desconto: descNum,
        valorPago: pagamento === 'dinheiro' && pagoNum > 0 ? pagoNum : undefined,
        aprovacaoSupervisor: aprovacao,
      });
      // Pós-venda: impressão automática conforme a config da loja + forma de pagamento.
      const impressao = await executarImpressao(v.cupom, v.vendaId);
      setRecibo({ vendaId: v.vendaId, total: v.total, troco: v.troco, pago: v.pago, cupom: v.cupom, impressao });
      limpar();
      setTimeout(() => { carregarProdutos(); onMudou(); }, 1500);
    } catch (e) {
      const err = e as ApiError;
      // Desconto acima do limite → pede PIN de supervisor e refaz a venda com a autorização.
      if (err.code === 'supervisor_requerido') {
        setSupervisorPedido({ acao: 'desconto', motivo: err.message, onAprovar: (token) => { setSupervisorPedido(null); void acoesRef.current.finalizar(token); } });
        return;
      }
      // Loja exige cliente/CPF → abre o cadastro/busca de cliente.
      if (err.code === 'cliente_requerido' || err.code === 'cpf_requerido') { setErro(err.message); setModal('cliente'); return; }
      setErro(err.message);
    }
  }, [cart, pagamento, cliente, descNum, pagoNum, loja, caixa, carregarProdutos, onMudou]);

  // Atalhos de teclado — o caixa não tira a mão do teclado.
  const acoes = { finalizar, setPagamento, setModal, foco: () => descontoRef.current?.focus(), limpar };
  const acoesRef = useRef(acoes); acoesRef.current = acoes;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const a = acoesRef.current;
      const map: Record<string, () => void> = {
        F2: () => a.setModal('cliente'), F3: () => a.foco(),
        F4: () => a.setPagamento('pix'), F5: () => a.setPagamento('dinheiro'), F6: () => a.setPagamento('cartao_credito'),
        F9: () => a.finalizar(), Escape: () => a.setModal(null),
      };
      if (map[e.key]) { e.preventDefault(); map[e.key](); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const codigoCaixa = `CX-${(caixa.caixaId ?? '').slice(0, 4).toUpperCase()}`;
  // Abre o modal de supervisor para uma ação específica; ao autorizar, dispara o callback.
  const pedirSupervisor = (acao: string, motivo: string, onAprovar: (t: string) => void) =>
    setSupervisorPedido({ acao, motivo, onAprovar: (t) => { setSupervisorPedido(null); onAprovar(t); } });

  return (
    <div className="pdv-layout">
      {/* ESQUERDA — produtos */}
      <div style={{ display: 'flex', flexDirection: 'column', minWidth: 0, minHeight: 0, borderRight: '1px solid var(--bd)' }}>
        <header className="pdv-header">
          <Logo small />
          <div className="pdv-header-loja">
            <div style={{ fontSize: 13.5 }} title={loja.nome}><b>{loja.nome}</b></div>
            <div style={{ color: 'var(--fg3)', fontSize: 11.5 }}>Operador: {loja.operador} · Caixa: <span className="mono">{codigoCaixa}</span></div>
          </div>
          <div className="pdv-header-acoes">
            <OfflineBadge />
            <button onClick={() => setModal('ultima')} style={btnSec} title="Reimprimir o cupom da última venda">🧾 Última venda</button>
            <button onClick={() => setModal('impressao')} style={btnSec} title="Configurar impressoras">🖨️ Impressão</button>
            <button onClick={() => setModal('mov')} style={btnSec}>Sangria / Suprimento</button>
            <button onClick={onBloquear} style={btnSec} title="Bloquear o caixa sem fechá-lo (troca de operador)">🔒 Bloquear</button>
            <button onClick={() => setModal('fechar')} style={btnSec}>Fechar caixa</button>
          </div>
        </header>
        {/* topo compacto: busca | categoria | leitor */}
        <div className="pdv-busca">
          <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="🔎 Buscar produto…" style={{ ...input, marginTop: 0 }} />
          <select value={categoria} onChange={(e) => setCategoria(e.target.value)} style={{ ...input, marginTop: 0 }}>
            {categorias.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <input ref={codigoRef} placeholder="📷 Código de barras (Enter)" onKeyDown={(e) => { if (e.key === 'Enter') lerCodigo((e.target as HTMLInputElement).value); }} style={{ ...input, marginTop: 0 }} />
        </div>
        <div style={{ flex: 1, overflow: 'auto', padding: '0 18px 18px', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 12, alignContent: 'start' }}>
          {filtrados.map((p) => {
            const out = p.estoqueDisponivel <= 0;
            const noCart = cart.find((c) => c.produtoId === p.id)?.qtd ?? 0;
            return (
              <button key={p.id} onClick={() => add(p)} disabled={out}
                style={{ position: 'relative', textAlign: 'left', padding: 14, borderRadius: 14, background: 'var(--bg1)', border: `1px solid ${noCart ? 'var(--accent)' : 'var(--bd)'}`, color: 'var(--fg0)', opacity: out ? 0.4 : 1, minHeight: 104, display: 'flex', flexDirection: 'column', gap: 6 }}>
                {noCart > 0 && <span style={{ position: 'absolute', top: 8, right: 8, minWidth: 22, height: 22, borderRadius: 11, background: 'var(--accent)', color: '#04210f', fontWeight: 800, fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>{noCart}</span>}
                <FotoProduto id={p.id} tem={p.temFoto} />
                <div style={{ fontSize: 13.5, fontWeight: 600, lineHeight: 1.25 }}>{p.nome}</div>
                <div style={{ fontSize: 11, color: 'var(--fg3)' }}>{p.categoria}</div>
                <div style={{ marginTop: 'auto', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span className="mono" style={{ fontSize: 15, fontWeight: 800, color: 'var(--accent)' }}>{fmt(p.precoVenda)}</span>
                  <span style={{ fontSize: 11, color: out ? 'var(--danger)' : 'var(--fg3)' }}>{out ? 'esgotado' : `${p.estoqueDisponivel}`}</span>
                </div>
              </button>
            );
          })}
          {filtrados.length === 0 && <div style={{ color: 'var(--fg3)', fontSize: 13 }}>Nenhum produto.</div>}
        </div>
      </div>

      {/* DIREITA — carrinho */}
      <div style={{ display: 'flex', flexDirection: 'column', minHeight: 0, background: 'var(--bg1)' }}>
        <button onClick={() => setModal('cliente')} style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '14px 18px', borderBottom: '1px solid var(--bd)', background: 'transparent', color: 'var(--fg0)', textAlign: 'left' }}>
          <span style={{ width: 30, height: 30, borderRadius: 30, background: 'var(--bg2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>👤</span>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{cliente ? cliente.nome : 'Consumidor'}</div>
            <div style={{ fontSize: 11, color: 'var(--fg3)' }}>{cliente?.documento ?? 'Identificar cliente (F2)'}</div>
          </div>
          <span style={{ fontSize: 11, color: 'var(--fg3)' }}>F2</span>
        </button>

        <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
          {cart.length === 0 && <div style={{ padding: 40, textAlign: 'center', color: 'var(--fg3)', fontSize: 13 }}>Toque nos produtos ou escaneie o código.</div>}
          {cart.map((c) => (
            <div key={c.produtoId} style={{ padding: '12px 18px', borderBottom: '1px solid var(--bd)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
                <span style={{ fontSize: 13.5, fontWeight: 500 }}><span className="mono" style={{ color: 'var(--accent)' }}>{c.qtd}×</span> {c.nome}</span>
                <span className="mono" style={{ fontWeight: 700 }}>{fmt(c.preco * c.qtd)}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Stepper qtd={c.qtd} max={c.estoque} onChange={(q) => setQtd(c.produtoId, q)} />
                <span style={{ color: 'var(--fg3)', fontSize: 12 }}>{fmt(c.preco)} un</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ flexShrink: 0, padding: 18, borderTop: '1px solid var(--bd)', display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div className="pdv-pagamentos">
            {PAGAMENTOS.map((p) => (
              <button key={p.v} onClick={() => setPagamento(p.v)} style={{ position: 'relative', padding: '12px 4px', borderRadius: 10, border: `1px solid ${pagamento === p.v ? 'var(--accent)' : 'var(--bd)'}`, background: pagamento === p.v ? 'rgba(34,197,94,0.14)' : 'var(--bg2)', color: pagamento === p.v ? 'var(--accent)' : 'var(--fg1)', fontWeight: 600, fontSize: 13 }}>
                {p.label}{p.atalho && <span style={{ position: 'absolute', top: 3, right: 5, fontSize: 8.5, color: 'var(--fg3)' }}>{p.atalho}</span>}
              </button>
            ))}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <input ref={descontoRef} value={desconto} onChange={(e) => setDesconto(e.target.value)} inputMode="decimal" placeholder="Desconto (F3)" style={{ ...input, marginTop: 0 }} />
            {pagamento === 'dinheiro' && <input value={valorPago} onChange={(e) => setValorPago(e.target.value)} inputMode="decimal" placeholder="Valor pago" style={{ ...input, marginTop: 0 }} />}
          </div>
          <div style={{ fontSize: 13, color: 'var(--fg2)' }}>
            <Linha k="Subtotal" v={fmt(subtotal)} />
            {descNum > 0 && <Linha k="Desconto" v={`− ${fmt(descNum)}`} cor="var(--danger)" />}
          </div>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', borderTop: '1px solid var(--bd)', paddingTop: 10 }}>
            <span style={{ fontSize: 14, color: 'var(--fg2)', textTransform: 'uppercase', letterSpacing: 1 }}>Total</span>
            <span className="mono" style={{ fontSize: 46, fontWeight: 800, lineHeight: 1 }}>{fmt(total)}</span>
          </div>
          {troco > 0 && <div style={{ textAlign: 'right', color: 'var(--accent)', fontSize: 18, fontWeight: 700 }}>Troco: {fmt(troco)}</div>}
          {erro && <Erro>{erro}</Erro>}
          <button onClick={() => finalizar()} disabled={cart.length === 0} style={{ ...btnPrimary, opacity: cart.length === 0 ? 0.5 : 1, padding: 18, fontSize: 17 }}>Finalizar venda · F9</button>
        </div>
      </div>

      {recibo && <Recibo recibo={recibo} onFechar={() => setRecibo(null)} />}
      {modal === 'cliente' && <ClienteModal loja={loja} atual={cliente} onClose={() => setModal(null)} onSelect={(c) => { setCliente(c); setModal(null); }} />}
      {modal === 'fechar' && <FecharCaixaModal loja={loja} caixa={caixa} onClose={() => setModal(null)} onFechado={() => { setModal(null); onTrocarLoja(); }} pedirSupervisor={(motivo, onAprovar) => pedirSupervisor('fechar_caixa', motivo, onAprovar)} />}
      {modal === 'mov' && <MovimentoModal loja={loja} caixa={caixa} onClose={() => setModal(null)} onOk={() => { setModal(null); onMudou(); }} />}
      {modal === 'ultima' && <UltimaVendaModal loja={loja} onClose={() => setModal(null)} pedirSupervisor={(motivo, onAprovar) => pedirSupervisor('cancelar_venda', motivo, onAprovar)} onCancelada={() => { carregarProdutos(); onMudou(); }} />}
      {modal === 'impressao' && <ImpressaoModal loja={loja} onClose={() => setModal(null)} />}
      {supervisorPedido && <SupervisorPinModal loja={loja} pedido={supervisorPedido} onClose={() => setSupervisorPedido(null)} />}
    </div>
  );
}

/* ───────── Cliente modal (busca na réplica + novo cadastro) ───────── */
function ClienteModal({ loja, atual, onClose, onSelect }: { loja: LojaSel; atual: ClientePdv | null; onClose: () => void; onSelect: (c: ClientePdv | null) => void }) {
  const [aba, setAba] = useState<'buscar' | 'novo'>('buscar');
  const [busca, setBusca] = useState('');
  const [lista, setLista] = useState<ClientePdv[]>([]);
  const [detalhe, setDetalhe] = useState<ClienteHistorico | null>(null);
  const [carregandoDet, setCarregandoDet] = useState(false);
  useEffect(() => {
    if (aba !== 'buscar') return;
    const t = setTimeout(() => { api.clientes(loja.id, busca || undefined).then((r) => setLista(r.data)).catch(() => undefined); }, 200);
    return () => clearTimeout(t);
  }, [loja.id, busca, aba]);

  async function abrirDetalhe(id: string) {
    setCarregandoDet(true);
    try { setDetalhe(await api.clienteHistorico(loja.id, id)); } catch { /* ignore */ }
    setCarregandoDet(false);
  }

  const tab = (a: 'buscar' | 'novo'): React.CSSProperties => ({ flex: 1, padding: 9, borderRadius: 9, border: `1px solid ${aba === a ? 'var(--accent)' : 'var(--bd)'}`, background: aba === a ? 'rgba(34,197,94,0.14)' : 'var(--bg2)', color: aba === a ? 'var(--accent)' : 'var(--fg1)', fontWeight: 600, fontSize: 13 });

  // Painel de histórico do cliente (atendimento).
  if (detalhe) {
    const d = detalhe;
    return (
      <Overlay onClick={onClose}>
        <div style={{ ...card, width: 460 }} onClick={(e) => e.stopPropagation()}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h2 style={{ fontSize: 18, fontWeight: 800, flex: 1 }}>{d.nome}</h2>
            {d.nivel !== 'bronze' && <span style={{ fontSize: 12, color: 'var(--warning)', fontWeight: 700 }}>★ {d.nivel}</span>}
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--fg3)', marginBottom: 12 }}>{d.documento ?? '—'}{d.telefone ? ` · ${d.telefone}` : ''}</div>
          <Linha k="Última compra" v={d.ultimaCompraEm ? new Date(d.ultimaCompraEm).toLocaleDateString('pt-BR') : '—'} />
          <Linha k="Total de compras" v={`${d.totalCompras}`} />
          <Linha k="Valor total" v={fmt(d.valorTotalComprado)} />
          <Linha k="Ticket médio" v={fmt(d.ticketMedio)} />
          <Linha k="Pontos" v={`${d.pontos}${d.progressoNivel ? ` (${d.progressoNivel} p/ próximo nível)` : ''}`} />
          {d.cashback > 0 && <Linha k="Cashback" v={fmt(d.cashback)} cor="var(--accent)" />}
          {d.ultimasCompras.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <div style={{ ...lbl, marginBottom: 6 }}>Últimas compras</div>
              {d.ultimasCompras.map((v) => (
                <div key={v.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, color: 'var(--fg2)', padding: '3px 0' }}>
                  <span>{new Date(v.ocorridaEm).toLocaleDateString('pt-BR')} · {v.formaPagamento}</span>
                  <span className="mono">{fmt(v.total)}</span>
                </div>
              ))}
            </div>
          )}
          <button onClick={() => onSelect({ id: d.id, nome: d.nome, telefone: d.telefone, documento: d.documento, email: d.email, pontos: d.pontos, nivel: d.nivel })} style={{ ...btnPrimary, marginTop: 16 }}>Usar na venda</button>
          <button onClick={() => setDetalhe(null)} style={btnGhost}>Voltar</button>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 460 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>Cliente</h2>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          <button onClick={() => setAba('buscar')} style={tab('buscar')}>Buscar</button>
          <button onClick={() => setAba('novo')} style={tab('novo')}>+ Novo cliente</button>
        </div>
        {aba === 'buscar' ? (
          <>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por nome, CPF ou telefone…" style={input} autoFocus />
            <button onClick={() => onSelect(null)} style={{ ...rowBtn, marginTop: 12, border: atual ? '1px solid var(--bd)' : '1px solid var(--accent)' }}>Consumidor (não identificado)</button>
            {carregandoDet && <div style={{ color: 'var(--fg3)', fontSize: 12.5, padding: 8 }}>Carregando histórico…</div>}
            <div style={{ maxHeight: 300, overflow: 'auto', marginTop: 8 }}>
              {lista.map((c) => (
                <button key={c.id} onClick={() => abrirDetalhe(c.id)} style={rowBtn}>
                  <div style={{ fontWeight: 600, fontSize: 14 }}>{c.nome}{c.nivel && c.nivel !== 'bronze' && <span style={{ fontSize: 10.5, color: 'var(--warning)', marginLeft: 6 }}>★ {c.nivel}</span>}</div>
                  <div style={{ fontSize: 12, color: 'var(--fg3)' }}>{c.documento ?? c.telefone ?? '—'}{c.pontos ? ` · ${c.pontos} pts` : ''}</div>
                </button>
              ))}
              {lista.length === 0 && <div style={{ color: 'var(--fg3)', fontSize: 12.5, padding: 12, textAlign: 'center' }}>Nenhum cliente. Use “+ Novo cliente”.</div>}
            </div>
          </>
        ) : (
          <NovoClienteForm loja={loja} onCriado={onSelect} />
        )}
        <button onClick={onClose} style={btnGhost}>Fechar</button>
      </div>
    </Overlay>
  );
}

function NovoClienteForm({ loja, onCriado }: { loja: LojaSel; onCriado: (c: ClientePdv) => void }) {
  const [nome, setNome] = useState('');
  const [documento, setDocumento] = useState('');
  const [telefone, setTelefone] = useState('');
  const [email, setEmail] = useState('');
  const [nascimento, setNascimento] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  async function salvar() {
    if (nome.trim().length < 2) return setErro('Informe o nome.');
    setBusy(true); setErro(null); setMsg('');
    try {
      const r = await api.criarCliente({
        empresaId: loja.id, nome: nome.trim(),
        documento: documento.trim() || undefined, telefone: telefone.trim() || undefined,
        email: email.trim() || undefined, nascimento: nascimento || undefined, observacoes: observacoes.trim() || undefined,
      });
      if (!r.criado) setMsg('Cliente já existia (associado pelo CPF).');
      onCriado(r.cliente);
    } catch (e) { setErro((e as Error).message); setBusy(false); }
  }

  return (
    <div>
      {erro && <Erro>{erro}</Erro>}
      {msg && <div style={{ fontSize: 12.5, color: 'var(--fg2)', marginBottom: 8 }}>{msg}</div>}
      <label style={lbl}>Nome *</label>
      <input value={nome} onChange={(e) => setNome(e.target.value)} style={input} autoFocus />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <div style={{ flex: 1 }}><label style={lbl}>CPF / CNPJ</label><input value={documento} onChange={(e) => setDocumento(e.target.value)} inputMode="numeric" placeholder="Só números" style={input} /></div>
        <div style={{ flex: 1 }}><label style={lbl}>Telefone</label><input value={telefone} onChange={(e) => setTelefone(e.target.value)} inputMode="tel" style={input} /></div>
      </div>
      <label style={{ ...lbl, marginTop: 10 }}>E-mail</label>
      <input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" style={input} />
      <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
        <div style={{ flex: 1 }}><label style={lbl}>Nascimento</label><input value={nascimento} onChange={(e) => setNascimento(e.target.value)} type="date" style={input} /></div>
        <div style={{ flex: 1 }}><label style={lbl}>Observações</label><input value={observacoes} onChange={(e) => setObservacoes(e.target.value)} style={input} /></div>
      </div>
      <button onClick={salvar} disabled={busy} style={{ ...btnPrimary, marginTop: 16 }}>{busy ? 'Salvando…' : 'Cadastrar e usar na venda'}</button>
    </div>
  );
}

/* ───────── auxiliares ───────── */
function Stepper({ qtd, max, onChange }: { qtd: number; max: number; onChange: (q: number) => void }) {
  const b = { width: 38, height: 38, borderRadius: 10, background: 'var(--bg2)', border: '1px solid var(--bd)', color: 'var(--fg0)', fontSize: 20, fontWeight: 700 } as const;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <button style={b} onClick={() => onChange(qtd - 1)}>−</button>
      <span className="mono" style={{ minWidth: 28, textAlign: 'center', fontSize: 17, fontWeight: 700 }}>{qtd}</span>
      <button style={{ ...b, opacity: qtd >= max ? 0.4 : 1 }} disabled={qtd >= max} onClick={() => onChange(qtd + 1)}>+</button>
    </div>
  );
}
function Recibo({ recibo, onFechar }: { recibo: { vendaId: string; total: number; troco: number; pago: boolean; cupom: CupomResultado | null; impressao: string }; onFechar: () => void }) {
  const [msg, setMsg] = useState(recibo.impressao);
  const [busy, setBusy] = useState(false);
  // Pré-impresso quando já saiu (auto). Caso contrário, oferece imprimir manualmente.
  const jaImpresso = recibo.cupom?.status === 'impresso' || recibo.cupom?.imprimirNavegador;
  async function reimprimir() {
    setBusy(true);
    try { const res = await api.reimprimir(recibo.vendaId); setMsg(await executarImpressao(res, recibo.vendaId)); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }
  return (
    <Overlay onClick={onFechar}>
      <div style={{ ...card, textAlign: 'center' }} onClick={(e) => e.stopPropagation()}>
        <div style={{ width: 64, height: 64, borderRadius: 64, background: 'rgba(34,197,94,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 16px', fontSize: 32 }}>✓</div>
        <h2 style={{ fontSize: 20, fontWeight: 800 }}>Venda registrada!</h2>
        <div className="mono" style={{ fontSize: 34, fontWeight: 800, margin: '12px 0' }}>{fmt(recibo.total)}</div>
        {recibo.troco > 0 && <div style={{ color: 'var(--accent)', fontSize: 18 }}>Troco: {fmt(recibo.troco)}</div>}
        {msg && <div style={{ marginTop: 12, fontSize: 13, color: 'var(--fg2)' }}>🖨️ {msg}</div>}
        <button onClick={reimprimir} disabled={busy} style={{ ...btnSec, width: '100%', padding: 12, marginTop: 14 }}>{busy ? 'Imprimindo…' : (jaImpresso ? 'Reimprimir cupom' : 'Imprimir cupom')}</button>
        <button onClick={onFechar} style={{ ...btnPrimary, marginTop: 10 }}>Nova venda</button>
      </div>
    </Overlay>
  );
}

/* ───────── Última venda (reimpressão — papel acabou / impressão falhou) ───────── */
function UltimaVendaModal({ loja, onClose, pedirSupervisor, onCancelada }: { loja: LojaSel; onClose: () => void; pedirSupervisor: (motivo: string, onAprovar: (t: string) => void) => void; onCancelada: () => void }) {
  const [venda, setVenda] = useState<UltimaVenda | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [cancelMode, setCancelMode] = useState(false);
  const [motivo, setMotivo] = useState('');
  const recarregar = () => api.ultimaVenda(loja.id).then(setVenda).catch((e) => setErro((e as Error).message));
  useEffect(() => { void recarregar(); }, [loja.id]);

  async function reimprimir() {
    if (!venda) return;
    setBusy(true); setMsg('');
    try { const res = await api.reimprimir(venda.vendaId); setMsg(await executarImpressao(res, venda.vendaId)); }
    catch (e) { setMsg((e as Error).message); }
    setBusy(false);
  }

  async function fazerCancelamento(token?: string) {
    if (!venda) return;
    setBusy(true);
    try {
      await api.cancelarVenda(venda.vendaId, motivo.trim(), token);
      setMsg('Venda cancelada. Estoque e financeiro estornados.');
      setCancelMode(false);
      onCancelada();
      await recarregar();
    } catch (e) {
      const err = e as ApiError;
      // Operador sem permissão → pede supervisor e refaz com o token.
      if (err.code === 'supervisor_requerido') { setBusy(false); pedirSupervisor('Cancelamento de venda exige autorização de supervisor.', (t) => fazerCancelamento(t)); return; }
      setErro(err.message);
    }
    setBusy(false);
  }
  function cancelar() {
    if (!venda) return;
    if (motivo.trim().length < 3) return setErro('Informe o motivo do cancelamento (mín. 3 letras).');
    setErro(null);
    void fazerCancelamento(); // tenta direto; RBAC decide se precisa de supervisor
  }

  const cancelada = venda?.status === 'cancelada';
  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 440 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 12 }}>Última venda</h2>
        {erro && <Erro>{erro}</Erro>}
        {!venda && !erro && <div style={{ color: 'var(--fg3)', fontSize: 13 }}>Carregando…</div>}
        {venda && (
          <>
            <Linha k="Total" v={fmt(venda.total)} forte />
            <Linha k="Pagamento" v={venda.formaPagamento} />
            <Linha k="Operador" v={venda.operador} />
            <Linha k="Itens" v={`${venda.itens}`} />
            <Linha k="Quando" v={new Date(venda.ocorridaEm).toLocaleString('pt-BR')} />
            <Linha k="Status" v={cancelada ? 'CANCELADA' : 'Concluída'} cor={cancelada ? 'var(--danger)' : 'var(--accent)'} />
            {venda.cupom?.texto && (
              <pre style={{ marginTop: 12, maxHeight: 180, overflow: 'auto', background: 'var(--bg0)', border: '1px solid var(--bd)', borderRadius: 10, padding: 12, fontSize: 11.5, lineHeight: 1.35, whiteSpace: 'pre-wrap' }}>{venda.cupom.texto}</pre>
            )}
            {msg && <div style={{ marginTop: 10, fontSize: 13, color: 'var(--fg2)' }}>{msg}</div>}
            <button onClick={reimprimir} disabled={busy} style={{ ...btnPrimary, marginTop: 14 }}>{busy ? 'Processando…' : '🖨️ Reimprimir cupom'}</button>
            {!cancelada && !cancelMode && (
              <button onClick={() => { setCancelMode(true); setMsg(''); }} style={{ ...btnSec, width: '100%', padding: 12, marginTop: 8, color: 'var(--danger)' }}>Cancelar venda</button>
            )}
            {!cancelada && cancelMode && (
              <div style={{ marginTop: 10 }}>
                <label style={lbl}>Motivo do cancelamento (obrigatório)</label>
                <input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: erro de lançamento" style={input} autoFocus />
                <button onClick={cancelar} disabled={busy} style={{ ...btnPrimary, marginTop: 10, background: 'var(--danger)' }}>Cancelar venda (supervisor)</button>
                <button onClick={() => setCancelMode(false)} style={btnGhost}>Voltar</button>
              </div>
            )}
          </>
        )}
        <button onClick={onClose} style={btnGhost}>Fechar</button>
      </div>
    </Overlay>
  );
}

/* ───────── Bloqueio do caixa / troca de operador ───────── */
function LockScreen({ loja, caixaId, onUnlock, onSair }: { loja: LojaSel; caixaId: string; onUnlock: (r: LoginResp) => void; onSair: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [logs, setLogs] = useState<LogCaixa[]>([]);
  const [autolock, setAutolock] = useState<number>(() => Number(ler<number>('pdv.autolock') ?? 10));

  useEffect(() => { api.caixaLog(caixaId).then((r) => setLogs(r.data)).catch(() => undefined); }, [caixaId]);
  function setLock(n: number) { setAutolock(n); gravar('pdv.autolock', n); }

  async function desbloquear() {
    if (!codigo.trim() || !pin.trim()) return setErro('Informe código e PIN.');
    setBusy(true); setErro(null);
    const anterior = getToken();
    try {
      const r = await api.login(codigo.trim(), pin.trim()); // troca o token p/ quem está assumindo
      if (!r.empresas.some((e) => e.id === loja.id)) { setToken(anterior); setBusy(false); return setErro('Operador não autorizado nesta loja.'); }
      await api.assumirCaixa(caixaId).catch(() => undefined); // registra troca/retomada (auditoria)
      onUnlock(r);
    } catch (e) { setToken(anterior); setErro((e as Error).message); setBusy(false); }
  }

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 100, background: 'var(--bg0)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <div style={{ ...card, width: 430, textAlign: 'center' }}>
        <div style={{ fontSize: 40 }}>🔒</div>
        <h1 style={{ fontSize: 22, fontWeight: 800, marginTop: 6 }}>Caixa bloqueado</h1>
        <p style={{ color: 'var(--fg3)', fontSize: 13, marginBottom: 14 }}>{loja.nome} · Caixa CX-{caixaId.slice(0, 4).toUpperCase()}</p>
        {erro && <Erro>{erro}</Erro>}
        <input value={codigo} onChange={(e) => setCodigo(e.target.value)} placeholder="Código do operador" style={{ ...input, marginTop: 8 }} autoFocus onKeyDown={(e) => e.key === 'Enter' && desbloquear()} />
        <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" placeholder="PIN" style={{ ...input, marginTop: 10 }} onKeyDown={(e) => e.key === 'Enter' && desbloquear()} />
        <button onClick={desbloquear} disabled={busy} style={{ ...btnPrimary, marginTop: 16 }}>{busy ? 'Entrando…' : 'Desbloquear / Assumir caixa'}</button>
        <p style={{ color: 'var(--fg3)', fontSize: 11.5, marginTop: 10 }}>Outro operador? Informe seu código e PIN para assumir o caixa sem fechá-lo. Um supervisor autorizado também pode desbloquear.</p>

        <div style={{ marginTop: 16, textAlign: 'left' }}>
          <div style={lbl}>Bloqueio automático por inatividade</div>
          <div style={{ display: 'flex', gap: 8, marginTop: 6 }}>
            {[5, 10, 15].map((n) => (
              <button key={n} onClick={() => setLock(n)} style={{ flex: 1, padding: 9, borderRadius: 9, border: `1px solid ${autolock === n ? 'var(--accent)' : 'var(--bd)'}`, background: autolock === n ? 'rgba(34,197,94,0.14)' : 'var(--bg2)', color: autolock === n ? 'var(--accent)' : 'var(--fg1)', fontWeight: 600, fontSize: 12.5 }}>{n} min</button>
            ))}
          </div>
        </div>

        {logs.length > 0 && (
          <div style={{ marginTop: 16, textAlign: 'left' }}>
            <div style={{ ...lbl, marginBottom: 6 }}>Atividade recente</div>
            <div style={{ maxHeight: 132, overflow: 'auto' }}>
              {logs.slice(0, 6).map((l) => (
                <div key={l.id} style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: 'var(--fg2)', padding: '3px 0' }}>
                  <span>{l.tipo === 'bloqueio' ? '🔒 saiu' : '🔓 entrou'} · {l.operadorNome}{l.detalhe === 'troca de operador' ? ' (troca)' : ''}</span>
                  <span className="mono" style={{ color: 'var(--fg3)' }}>{new Date(l.criadoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        <button onClick={onSair} style={btnGhost}>Sair (encerrar sessão)</button>
      </div>
    </div>
  );
}

/* ───────── Autorização de supervisor (PIN supervisor p/ ações críticas) ───────── */
function SupervisorPinModal({ loja, pedido, onClose }: { loja: LojaSel; pedido: { acao: string; motivo: string; onAprovar: (token: string) => void }; onClose: () => void }) {
  const [codigo, setCodigo] = useState('');
  const [pin, setPin] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function autorizar() {
    if (!codigo.trim() || !pin.trim()) return setErro('Informe código e PIN do supervisor.');
    setBusy(true); setErro(null);
    try { const r = await api.verificarSupervisor(codigo.trim(), pin.trim(), loja.id, pedido.acao); pedido.onAprovar(r.token); }
    catch (e) { setErro((e as Error).message); setBusy(false); }
  }
  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 400 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 6 }}>🔒 Autorização de supervisor</h2>
        <p style={{ color: 'var(--fg2)', fontSize: 13, marginBottom: 14 }}>{pedido.motivo}</p>
        {erro && <Erro>{erro}</Erro>}
        <label style={lbl}>Código do supervisor</label>
        <input value={codigo} onChange={(e) => setCodigo(e.target.value)} style={input} autoFocus onKeyDown={(e) => e.key === 'Enter' && autorizar()} />
        <label style={{ ...lbl, marginTop: 12 }}>PIN do supervisor</label>
        <input value={pin} onChange={(e) => setPin(e.target.value)} type="password" inputMode="numeric" placeholder="••••" style={input} onKeyDown={(e) => e.key === 'Enter' && autorizar()} />
        <button onClick={autorizar} disabled={busy} style={{ ...btnPrimary, marginTop: 18 }}>{busy ? 'Autorizando…' : 'Autorizar'}</button>
        <button onClick={onClose} style={btnGhost}>Cancelar</button>
      </div>
    </Overlay>
  );
}

/* ───────── Configurações de impressão (uma ou mais impressoras por loja) ───────── */
const DOCS = [
  { v: 'cupom_simples', t: 'Cupom simples' }, { v: 'nao_fiscal', t: 'Cupom não fiscal' },
  { v: 'pedido_interno', t: 'Pedido interno' }, { v: 'comprovante', t: 'Comprovante de pagamento' },
];
const MODOS = [
  { v: 'auto', t: 'Imprimir automaticamente' }, { v: 'perguntar', t: 'Perguntar antes' }, { v: 'nao', t: 'Não imprimir' },
];
const FORMAS_PG = [
  { v: 'dinheiro', t: 'Dinheiro' }, { v: 'pix', t: 'Pix' }, { v: 'cartao_credito', t: 'Crédito' },
  { v: 'cartao_debito', t: 'Débito' }, { v: 'fiado', t: 'Fiado' },
];

function ImpressaoModal({ loja, onClose }: { loja: LojaSel; onClose: () => void }) {
  const [lista, setLista] = useState<Impressora[]>([]);
  const [editando, setEditando] = useState<Impressora | 'nova' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const recarregar = useCallback(() => { api.impressoras(loja.id).then((r) => setLista(r.data)).catch((e) => setErro((e as Error).message)); }, [loja.id]);
  useEffect(() => { recarregar(); }, [recarregar]);

  async function remover(id: string) {
    try { await api.removerImpressora(id); recarregar(); } catch (e) { setErro((e as Error).message); }
  }

  if (editando) return <ImpressoraForm loja={loja} impressora={editando === 'nova' ? null : editando} onClose={() => setEditando(null)} onSalvo={() => { setEditando(null); recarregar(); }} />;

  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 520 }} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h2 style={{ fontSize: 18, fontWeight: 800 }}>Impressão · {loja.nome}</h2>
          <button onClick={() => setEditando('nova')} style={btnSec}>+ Nova impressora</button>
        </div>
        {erro && <Erro>{erro}</Erro>}
        {lista.length === 0 && <div style={{ color: 'var(--fg3)', fontSize: 13, padding: '16px 0' }}>Nenhuma impressora configurada. Sem impressora, o caixa imprime pelo navegador quando você clicar em “Imprimir cupom”.</div>}
        <div style={{ maxHeight: 360, overflow: 'auto' }}>
          {lista.map((i) => (
            <div key={i.id} style={{ ...rowBtn, cursor: 'default', display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{i.nome} {i.padrao && <span style={{ fontSize: 10.5, color: 'var(--accent)' }}>● padrão</span>}</div>
                <div style={{ fontSize: 11.5, color: 'var(--fg3)' }}>
                  {i.tipo === 'esc_pos_tcp' ? `Rede ${i.ip}:${i.porta}` : 'Navegador'} · {MODOS.find((m) => m.v === i.modoImpressao)?.t} · {i.vias} via(s){!i.ativa && ' · inativa'}
                </div>
              </div>
              <button onClick={() => setEditando(i)} style={{ ...btnSec, padding: '6px 10px' }}>Editar</button>
              <button onClick={() => remover(i.id)} style={{ ...btnSec, padding: '6px 10px', color: 'var(--danger)' }}>Excluir</button>
            </div>
          ))}
        </div>
        <button onClick={onClose} style={btnGhost}>Fechar</button>
      </div>
    </Overlay>
  );
}

function ImpressoraForm({ loja, impressora, onClose, onSalvo }: { loja: LojaSel; impressora: Impressora | null; onClose: () => void; onSalvo: () => void }) {
  const [nome, setNome] = useState(impressora?.nome ?? 'Caixa Principal');
  const [tipo, setTipo] = useState<'browser' | 'esc_pos_tcp'>(impressora?.tipo ?? 'browser');
  const [ip, setIp] = useState(impressora?.ip ?? '');
  const [porta, setPorta] = useState(String(impressora?.porta ?? 9100));
  const [modoImpressao, setModo] = useState(impressora?.modoImpressao ?? 'auto');
  const [vias, setVias] = useState(impressora?.vias ?? 1);
  const [tipoDocumento, setTipoDoc] = useState(impressora?.tipoDocumento ?? 'cupom_simples');
  const [formas, setFormas] = useState<string[]>(impressora?.formasAutoImprimir ?? FORMAS_PG.map((f) => f.v));
  const [padrao, setPadrao] = useState(impressora?.padrao ?? true);
  const [ativa, setAtiva] = useState(impressora?.ativa ?? true);
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  function toggleForma(v: string) { setFormas((p) => p.includes(v) ? p.filter((x) => x !== v) : [...p, v]); }

  async function salvar() {
    setBusy(true); setErro(null);
    const body = { nome, tipo, ip: tipo === 'esc_pos_tcp' ? ip : null, porta: Number(porta) || 9100, modoImpressao, vias, tipoDocumento, formasAutoImprimir: formas, padrao, ativa } as Partial<Impressora>;
    try {
      if (impressora) await api.atualizarImpressora(impressora.id, body);
      else await api.criarImpressora({ empresaId: loja.id, nome, ...body });
      onSalvo();
    } catch (e) { setErro((e as Error).message); setBusy(false); }
  }

  const chip = (ativo: boolean): React.CSSProperties => ({ padding: '8px 12px', borderRadius: 9, border: `1px solid ${ativo ? 'var(--accent)' : 'var(--bd)'}`, background: ativo ? 'rgba(34,197,94,0.14)' : 'var(--bg2)', color: ativo ? 'var(--accent)' : 'var(--fg1)', fontWeight: 600, fontSize: 12.5 });

  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 520, maxHeight: '90vh', overflow: 'auto' }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>{impressora ? 'Editar impressora' : 'Nova impressora'}</h2>
        {erro && <Erro>{erro}</Erro>}

        <label style={lbl}>Nome</label>
        <input value={nome} onChange={(e) => setNome(e.target.value)} style={input} autoFocus />

        <label style={{ ...lbl, marginTop: 14 }}>Tipo / conexão</label>
        <div style={{ display: 'flex', gap: 8 }}>
          {([['browser', 'Navegador (window.print)'], ['esc_pos_tcp', 'Rede TCP/IP (ESC/POS)']] as const).map(([v, t]) => (
            <button key={v} onClick={() => setTipo(v)} style={{ ...chip(tipo === v), flex: 1 }}>{t}</button>
          ))}
        </div>
        <div style={{ fontSize: 11, color: 'var(--fg3)', marginTop: 6 }}>Modelos térmicos (Elgin I9, Bematech MP4200, Epson TM-T20X) funcionam em rede TCP/IP ou via navegador. USB/Bluetooth chegam nos apps nativos.</div>

        {tipo === 'esc_pos_tcp' && (
          <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
            <div style={{ flex: 2 }}><label style={lbl}>IP da impressora</label><input value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.50" style={input} /></div>
            <div style={{ flex: 1 }}><label style={lbl}>Porta</label><input value={porta} onChange={(e) => setPorta(e.target.value)} inputMode="numeric" style={input} /></div>
          </div>
        )}

        <label style={{ ...lbl, marginTop: 14 }}>Impressão automática</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {MODOS.map((m) => <button key={m.v} onClick={() => setModo(m.v as Impressora['modoImpressao'])} style={chip(modoImpressao === m.v)}>{m.t}</button>)}
        </div>

        <label style={{ ...lbl, marginTop: 14 }}>Quantidade de vias</label>
        <div style={{ display: 'flex', gap: 8 }}>
          {[1, 2, 3].map((n) => <button key={n} onClick={() => setVias(n)} style={{ ...chip(vias === n), flex: 1 }}>{n} via{n > 1 ? 's' : ''}</button>)}
        </div>

        <label style={{ ...lbl, marginTop: 14 }}>Tipo de documento</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {DOCS.map((d) => <button key={d.v} onClick={() => setTipoDoc(d.v)} style={chip(tipoDocumento === d.v)}>{d.t}</button>)}
        </div>

        <label style={{ ...lbl, marginTop: 14 }}>Imprimir automaticamente por forma de pagamento</label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {FORMAS_PG.map((f) => <button key={f.v} onClick={() => toggleForma(f.v)} style={chip(formas.includes(f.v))}>{formas.includes(f.v) ? '☑' : '☐'} {f.t}</button>)}
        </div>
        <div style={{ fontSize: 11, color: 'var(--fg3)', marginTop: 6 }}>Ex.: deixe Pix desmarcado para não imprimir cupom em pagamentos por Pix.</div>

        <div style={{ display: 'flex', gap: 16, marginTop: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} /> Impressora padrão da loja</label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5 }}><input type="checkbox" checked={ativa} onChange={(e) => setAtiva(e.target.checked)} /> Ativa</label>
        </div>

        <button onClick={salvar} disabled={busy} style={{ ...btnPrimary, marginTop: 18 }}>{busy ? 'Salvando…' : 'Salvar impressora'}</button>
        <button onClick={onClose} style={btnGhost}>Cancelar</button>
      </div>
    </Overlay>
  );
}
const JUSTIFICATIVAS = ['Troco entregue incorretamente', 'Cliente saiu sem receber troco', 'Erro de lançamento', 'Falta de numerário', 'Sobra de caixa'];

function FecharCaixaModal({ loja, caixa, onClose, onFechado, pedirSupervisor }: { loja: LojaSel; caixa: CaixaResumo; onClose: () => void; onFechado: () => void; pedirSupervisor: (motivo: string, onAprovar: (token: string) => void) => void }) {
  const esperado = caixa.saldoEsperado ?? 0;
  const [contadoStr, setContadoStr] = useState('');
  const [justificativa, setJustificativa] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [comprovante, setComprovante] = useState<ComprovanteCaixa | null>(null);
  const [impMsg, setImpMsg] = useState('');

  const contado = Number(contadoStr.replace(',', '.'));
  const temContado = contadoStr.trim() !== '' && !Number.isNaN(contado);
  const diferenca = temContado ? Math.round((contado - esperado) * 100) / 100 : 0;
  const corDif = diferenca === 0 ? 'var(--fg2)' : diferenca > 0 ? 'var(--accent)' : 'var(--danger)';

  async function fechar(aprovacao?: string) {
    if (!temContado) return setErro('Informe o valor contado na gaveta.');
    if (diferenca !== 0 && !justificativa.trim()) return setErro('Há diferença — informe a justificativa.');
    setBusy(true); setErro(null);
    try {
      const r = await api.fecharCaixa(caixa.caixaId!, { valorContado: contado, justificativa: justificativa.trim() || undefined, aprovacaoSupervisor: aprovacao });
      setComprovante(r.comprovante); // mostra comprovante antes de encerrar o turno
    } catch (e) {
      const err = e as ApiError;
      if (err.code === 'supervisor_requerido') { setBusy(false); pedirSupervisor(err.message, (t) => fechar(t)); return; }
      setErro(err.message); setBusy(false);
    }
  }

  async function imprimir() {
    if (!comprovante) return;
    setImpMsg('Enviando para impressão…');
    try { await imprimirComprovanteCaixa(comprovante, loja.nome); setImpMsg('Comprovante enviado.'); }
    catch { setImpMsg('Falha ao imprimir.'); }
  }

  // Tela de comprovante (turno encerrado) — fica salvo no servidor p/ auditoria.
  if (comprovante) {
    const sinal = comprovante.diferenca > 0 ? '+' : '';
    return (
      <Overlay onClick={onFechado}>
        <div style={{ ...card, width: 420 }} onClick={(e) => e.stopPropagation()}>
          <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>✓ Caixa fechado</h2>
          <p style={{ color: 'var(--fg3)', fontSize: 12, marginBottom: 12 }}>Comprovante salvo para auditoria.</p>
          <Linha k="Abertura" v={fmt(comprovante.abertura)} />
          <Linha k="Vendas dinheiro" v={fmt(comprovante.vendas.dinheiro)} />
          <Linha k="Vendas Pix" v={fmt(comprovante.vendas.pix)} />
          <Linha k="Vendas cartão" v={fmt(comprovante.vendas.cartao)} />
          <Linha k="Suprimentos" v={fmt(comprovante.suprimentos)} />
          <Linha k="Sangrias" v={`− ${fmt(comprovante.sangrias)}`} />
          <div style={{ height: 1, background: 'var(--bd)', margin: '8px 0' }} />
          <Linha k="Esperado" v={fmt(comprovante.esperado)} />
          <Linha k="Contado" v={fmt(comprovante.contado)} forte />
          <Linha k="Diferença" v={`${sinal}${fmt(comprovante.diferenca)}`} cor={comprovante.diferenca === 0 ? undefined : comprovante.diferenca > 0 ? 'var(--accent)' : 'var(--danger)'} />
          {comprovante.justificativa && <div style={{ fontSize: 12.5, color: 'var(--fg2)', marginTop: 6 }}>Justificativa: {comprovante.justificativa}</div>}
          {comprovante.supervisor && <div style={{ fontSize: 12.5, color: 'var(--warning)', marginTop: 2 }}>Autorizado por: {comprovante.supervisor}</div>}
          {impMsg && <div style={{ fontSize: 12.5, color: 'var(--fg2)', marginTop: 8 }}>🖨️ {impMsg}</div>}
          <button onClick={imprimir} style={{ ...btnSec, width: '100%', padding: 12, marginTop: 14 }}>Imprimir comprovante</button>
          <button onClick={onFechado} style={{ ...btnPrimary, marginTop: 10 }}>Encerrar turno</button>
        </div>
      </Overlay>
    );
  }

  return (
    <Overlay onClick={onClose}>
      <div style={{ ...card, width: 420 }} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>Fechar caixa</h2>
        <Linha k="Abertura (fundo)" v={fmt(caixa.valorAbertura ?? 0)} />
        <Linha k={`Vendas (${caixa.quantidadeVendas ?? 0})`} v={fmt(caixa.totalVendas ?? 0)} />
        <Linha k="  Dinheiro" v={fmt(caixa.vendasDinheiro ?? 0)} />
        <Linha k="  Pix" v={fmt(caixa.vendasPix ?? 0)} />
        <Linha k="  Cartão" v={fmt(caixa.vendasCartao ?? 0)} />
        <Linha k="Suprimentos" v={fmt(caixa.suprimentos ?? 0)} />
        <Linha k="Sangrias" v={`− ${fmt(caixa.sangrias ?? 0)}`} />
        <div style={{ height: 1, background: 'var(--bd)', margin: '10px 0' }} />
        <Linha k="Saldo esperado (gaveta)" v={fmt(esperado)} forte />
        <label style={{ ...lbl, marginTop: 14 }}>Valor contado na gaveta</label>
        <input value={contadoStr} onChange={(e) => setContadoStr(e.target.value)} inputMode="decimal" placeholder="Conte o dinheiro e digite" style={input} autoFocus />
        {temContado && (
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginTop: 10 }}>
            <span style={{ fontSize: 13, color: 'var(--fg2)' }}>Diferença</span>
            <span className="mono" style={{ fontSize: 22, fontWeight: 800, color: corDif }}>{diferenca > 0 ? '+' : ''}{fmt(diferenca)}</span>
          </div>
        )}
        {temContado && diferenca !== 0 && (
          <>
            <label style={{ ...lbl, marginTop: 12 }}>Justificativa da diferença (obrigatória)</label>
            <input value={justificativa} onChange={(e) => setJustificativa(e.target.value)} placeholder="Motivo da diferença" style={input} />
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 8 }}>
              {JUSTIFICATIVAS.map((j) => (
                <button key={j} onClick={() => setJustificativa(j)} style={{ padding: '6px 10px', borderRadius: 8, border: `1px solid ${justificativa === j ? 'var(--accent)' : 'var(--bd)'}`, background: 'var(--bg2)', color: 'var(--fg1)', fontSize: 11.5 }}>{j}</button>
              ))}
            </div>
          </>
        )}
        {erro && <div style={{ marginTop: 10 }}><Erro>{erro}</Erro></div>}
        <button onClick={() => fechar()} disabled={busy} style={{ ...btnPrimary, marginTop: 18 }}>{busy ? 'Fechando…' : 'Confirmar fechamento'}</button>
        <button onClick={onClose} style={btnGhost}>Cancelar</button>
      </div>
    </Overlay>
  );
}
function MovimentoModal({ loja, caixa, onClose, onOk }: { loja: LojaSel; caixa: CaixaResumo; onClose: () => void; onOk: () => void }) {
  const [tipo, setTipo] = useState<'suprimento' | 'sangria'>('sangria');
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('');
  const [busy, setBusy] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  async function salvar() {
    const v = Number(valor.replace(',', '.')) || 0;
    if (v <= 0) return setErro('Informe um valor.');
    setBusy(true); setErro(null);
    try { await api.movimentoCaixa(caixa.caixaId!, { tipo, valor: v, motivo: motivo || undefined, operador: loja.operador }); onOk(); }
    catch (e) { setErro((e as Error).message); setBusy(false); }
  }
  return (
    <Overlay onClick={onClose}>
      <div style={card} onClick={(e) => e.stopPropagation()}>
        <h2 style={{ fontSize: 18, fontWeight: 800, marginBottom: 14 }}>Movimento de caixa</h2>
        <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
          {(['sangria', 'suprimento'] as const).map((t) => (
            <button key={t} onClick={() => setTipo(t)} style={{ flex: 1, padding: 12, borderRadius: 10, border: `1px solid ${tipo === t ? 'var(--accent)' : 'var(--bd)'}`, background: tipo === t ? 'rgba(34,197,94,0.14)' : 'var(--bg2)', color: tipo === t ? 'var(--accent)' : 'var(--fg1)', fontWeight: 600, textTransform: 'capitalize' }}>{t}</button>
          ))}
        </div>
        <label style={lbl}>Valor</label>
        <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="0,00" style={input} autoFocus />
        <label style={{ ...lbl, marginTop: 12 }}>Motivo (opcional)</label>
        <input value={motivo} onChange={(e) => setMotivo(e.target.value)} style={input} />
        {erro && <Erro>{erro}</Erro>}
        <button onClick={salvar} disabled={busy} style={{ ...btnPrimary, marginTop: 18 }}>{busy ? 'Salvando…' : 'Registrar'}</button>
        <button onClick={onClose} style={btnGhost}>Cancelar</button>
      </div>
    </Overlay>
  );
}
function Linha({ k, v, cor, forte }: { k: string; v: string; cor?: string; forte?: boolean }) {
  return <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: forte ? 16 : 13.5, fontWeight: forte ? 800 : 400, color: forte ? 'var(--fg0)' : (cor ?? 'var(--fg2)'), padding: '2px 0' }}><span>{k}</span><span className="mono">{v}</span></div>;
}
function Centro({ children }: { children: React.ReactNode }) {
  return <div style={{ height: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>{children}</div>;
}
function Overlay({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return <div onClick={onClick} style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 50, padding: 20 }}>{children}</div>;
}
function Erro({ children }: { children: React.ReactNode }) {
  return <div style={{ background: 'rgba(240,82,82,0.14)', color: 'var(--danger)', padding: '10px 12px', borderRadius: 9, fontSize: 13 }}>{children}</div>;
}
/**
 * Foto do produto no card do caixa.
 *
 * Some sozinha se não carregar, em vez de deixar o ícone de imagem quebrada.
 * Isso NÃO é detalhe estético: a foto vem do servidor do CRM, e no modo local
 * (ADR-020) o caixa pode estar sem alcançá-lo. O card volta a ser o de texto,
 * que sempre funciona — imagem é auxílio de reconhecimento, não requisito para
 * vender.
 *
 * Cachear a imagem no banco local do PDV, para ela sobreviver ao offline, é a
 * continuação natural — e ainda não está feito.
 */
function FotoProduto({ id, tem }: { id: string; tem?: boolean }) {
  const [falhou, setFalhou] = useState(false);
  // `tem` evita pedir imagem de produto que não tem nenhuma: sem isso seriam
  // centenas de 404 a cada carga do catálogo.
  if (!tem || falhou) return null;
  const src = urlFotoProduto(id);
  return (
    <div style={{ width: '100%', height: 68, borderRadius: 9, overflow: 'hidden', background: 'var(--bg2)', marginBottom: 2 }}>
      <img src={src} alt="" loading="lazy" onError={() => setFalhou(true)}
           style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
    </div>
  );
}

function Logo({ small }: { small?: boolean }) {
  const s = small ? 34 : 56;
  return <div style={{ width: s, height: s, borderRadius: s / 4, background: 'linear-gradient(135deg, var(--accent), var(--accent2))', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 900, color: '#04210f', fontSize: s / 2.4 }}>$</div>;
}

const card: React.CSSProperties = { background: 'var(--bg1)', border: '1px solid var(--bd)', borderRadius: 18, padding: 28, width: 380, maxWidth: '92vw' };
const lbl: React.CSSProperties = { display: 'block', fontSize: 11.5, color: 'var(--fg3)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 6 };
const input: React.CSSProperties = { width: '100%', padding: '13px 14px', borderRadius: 11, border: '1px solid var(--bd)', background: 'var(--bg0)', color: 'var(--fg0)', fontSize: 16 };
const btnPrimary: React.CSSProperties = { width: '100%', padding: 14, borderRadius: 12, background: 'var(--accent)', color: '#04210f', fontWeight: 800, fontSize: 16 };
const btnGhost: React.CSSProperties = { width: '100%', padding: 12, borderRadius: 12, background: 'transparent', color: 'var(--fg2)', fontSize: 14, marginTop: 8 };
const btnSec: React.CSSProperties = { padding: '9px 14px', borderRadius: 10, background: 'var(--bg2)', border: '1px solid var(--bd)', color: 'var(--fg1)', fontSize: 12.5, fontWeight: 600 };
const rowBtn: React.CSSProperties = { display: 'block', width: '100%', textAlign: 'left', padding: '11px 14px', borderRadius: 10, background: 'var(--bg2)', border: '1px solid var(--bd)', color: 'var(--fg0)', marginBottom: 6 };
