/**
 * Largura real do elemento, em pixels, acompanhando o redimensionamento.
 *
 * POR QUE ISSO EXISTE
 * Os gráficos usavam `width="100%"` com `preserveAspectRatio="none"` e um
 * viewBox cuja largura dependia da QUANTIDADE de barras. O SVG então era
 * esticado até caber na tela: com 12 barras o fator era ~2×, com 2 barras
 * passava de 12× — barras gigantescas, texto deformado e traços de espessura
 * diferente em cada eixo. Ficou visível quando o gráfico anual passou a começar
 * no mês de abertura da empresa e o número de barras despencou.
 *
 * Esticar SVG nunca foi a solução certa: ela troca "desenhar do tamanho da tela"
 * por "desenhar pequeno e ampliar", e a ampliação não é uniforme. Medindo a
 * largura, o gráfico é desenhado em coordenadas REAIS — texto com o tamanho que
 * foi pedido, barras com largura própria, sem deformação em nenhuma tela.
 *
 * Devolve 0 antes da primeira medição; quem usa deve tratar (não renderizar o
 * gráfico ainda) em vez de desenhar com largura inventada.
 */
import { useEffect, useRef, useState } from 'react';

export function useLargura<T extends HTMLElement = HTMLDivElement>(): [React.RefObject<T>, number] {
  const ref = useRef<T>(null as unknown as T);
  const [largura, setLargura] = useState(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // ResizeObserver e não `window.resize`: o elemento muda de tamanho também
    // quando a sidebar recolhe ou um painel vizinho aparece, sem a janela mudar.
    const obs = new ResizeObserver(([entrada]) => {
      const w = entrada?.contentRect.width ?? 0;
      // Arredonda para evitar re-render a cada fração de pixel em animações.
      setLargura((atual) => (Math.abs(atual - w) > 1 ? Math.round(w) : atual));
    });
    obs.observe(el);
    setLargura(Math.round(el.getBoundingClientRect().width));
    return () => obs.disconnect();
  }, []);

  return [ref, largura];
}
