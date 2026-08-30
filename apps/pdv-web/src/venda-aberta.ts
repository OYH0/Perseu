/**
 * Avisa o ambiente quando há venda sendo montada.
 *
 * Por que existe: o carrinho do PDV vive só em memória (`useState`). Sessão,
 * loja e autolock persistem em localStorage; os itens bipados, não. Fechar a
 * janela no meio de um atendimento perde a venda, e o operador descobre isso com
 * o cliente na frente.
 *
 * Dois ambientes, dois mecanismos:
 * - DESKTOP (PerseuPDV): o shell Electron expõe `window.perseuPdv` e mostra um
 *   diálogo nativo com a pergunta em português. É o caminho bom.
 * - NAVEGADOR: sobra o `beforeunload`, que o navegador exibe com texto genérico
 *   próprio — não dá para personalizar, e é isso mesmo.
 *
 * Só um dos dois é armado por vez: os dois juntos dariam duas perguntas
 * seguidas para o mesmo fechamento.
 */

interface PontePdv {
  vendaEmAndamento?: (aberta: boolean) => void;
}

function ponte(): PontePdv | undefined {
  return (window as unknown as { perseuPdv?: PontePdv }).perseuPdv;
}

function aviso(e: BeforeUnloadEvent) {
  e.preventDefault();
  e.returnValue = ''; // exigido por navegadores antigos para exibir o diálogo
}

/** Registra (ou remove) a proteção. Devolve a função de limpeza para o `useEffect`. */
export function protegerVenda(aberta: boolean): () => void {
  const p = ponte();

  if (p?.vendaEmAndamento) {
    p.vendaEmAndamento(aberta);
    // Ao desmontar, avisa que não há mais venda: senão o shell perguntaria por
    // um carrinho que deixou de existir (troca de loja, logout, autolock).
    return () => p.vendaEmAndamento?.(false);
  }

  if (!aberta) return () => undefined;
  window.addEventListener('beforeunload', aviso);
  return () => window.removeEventListener('beforeunload', aviso);
}
