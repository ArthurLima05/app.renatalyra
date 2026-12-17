import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

/** Rolagem horizontal sem a barra do navegador: mostra uma setinha no lado que ainda tem conteúdo escondido. */
export function ScrollComSetas({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [temEsquerda, setTemEsquerda] = useState(false);
  const [temDireita, setTemDireita] = useState(false);

  const atualizar = () => {
    const el = ref.current;
    if (!el) return;
    setTemEsquerda(el.scrollLeft > 1);
    setTemDireita(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
  };

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    atualizar();
    const observer = new ResizeObserver(atualizar);
    observer.observe(el);
    if (el.firstElementChild) observer.observe(el.firstElementChild);
    return () => observer.disconnect();
  }, []);

  const rolar = (direcao: 1 | -1) => {
    const el = ref.current;
    el?.scrollBy({ left: direcao * el.clientWidth * 0.6, behavior: 'smooth' });
  };

  const seta = 'flex w-8 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-primary';

  return (
    <div className={`flex items-stretch ${className}`}>
      {temEsquerda && (
        <button type="button" aria-label="Ver abas anteriores" className={seta} onClick={() => rolar(-1)}>
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      <div
        ref={ref}
        onScroll={atualizar}
        className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {children}
      </div>
      {temDireita && (
        <button type="button" aria-label="Ver próximas abas" className={seta} onClick={() => rolar(1)}>
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
