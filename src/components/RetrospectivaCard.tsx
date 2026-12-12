import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { Play, X } from 'lucide-react';
import { useRetrospectivaAccess } from '@/hooks/useRetrospectivaAccess';
import foto from '@/assets/retrospectiva/vermelho.jpg';

const STORAGE_KEY = 'retrospectiva-2026-card';
const GOLD = '#E3C58A';

/** Cartãozinho que aparece depois do login convidando para a Retrospectiva (uma vez por acesso). */
export const RetrospectivaCard = () => {
  const { allowed } = useRetrospectivaAccess();
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!allowed || sessionStorage.getItem(STORAGE_KEY)) return;
    const t = setTimeout(() => setVisible(true), 1200);
    return () => clearTimeout(t);
  }, [allowed]);

  const dismiss = () => {
    sessionStorage.setItem(STORAGE_KEY, '1');
    setVisible(false);
  };

  const open = () => {
    dismiss();
    navigate('/retrospectiva');
  };

  if (pathname.startsWith('/retrospectiva')) return null;

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 30, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 20, scale: 0.96 }}
          transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
          className="fixed z-50 right-4 bottom-24 xl:bottom-6 w-[calc(100vw-2rem)] max-w-sm overflow-hidden rounded-2xl shadow-2xl border"
          style={{ background: '#17120b', borderColor: 'rgba(227,197,138,.35)' }}
        >
          <button
            onClick={dismiss}
            aria-label="Fechar"
            className="absolute top-2 right-2 z-10 p-1.5 rounded-full bg-black/40 text-white/80 hover:bg-black/60"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex items-stretch">
            <div className="relative w-28 shrink-0">
              <img src={foto} alt="" className="absolute inset-0 h-full w-full object-cover" style={{ objectPosition: 'center 25%' }} />
              <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(23,18,11,0) 50%, #17120b 100%)' }} />
            </div>
            <div className="flex-1 p-4 pr-9 text-white">
              <p className="text-[10px] uppercase tracking-[0.3em]" style={{ color: GOLD }}>Novidade</p>
              <p className="mt-1 text-xl leading-tight" style={{ fontFamily: "'Playfair Display', Georgia, serif", fontWeight: 600 }}>
                Retrospectiva 2026
              </p>
              <p className="mt-1 text-xs text-white/75 leading-snug">
                Acompanhe a retrospectiva 2026 da clínica Renata Lyra.
              </p>
              <button
                onClick={open}
                className="mt-3 inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold text-black transition hover:brightness-110"
                style={{ background: GOLD }}
              >
                <Play className="h-3 w-3 fill-current" /> Assistir
              </button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
