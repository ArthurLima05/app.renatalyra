import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { DEMO_MODE } from '@/lib/demoMode';

/** Pessoas (além dos administradores) que também podem ver a Retrospectiva. */
const EXTRA_USER_IDS = [
  '5b8e3879-eadf-4426-97e2-bc3d0b44621c', // Francyelle Tenorio
];

/**
 * Diz se a pessoa logada pode ver a Retrospectiva.
 * Só responde "não" depois de ter certeza (evita mandar o admin embora enquanto o login ainda carrega).
 */
export const useRetrospectivaAccess = () => {
  const { user, loading: authLoading } = useAuth();
  const [state, setState] = useState<{ done: boolean; allowed: boolean }>({ done: false, allowed: false });

  useEffect(() => {
    if (authLoading) return;
    if (DEMO_MODE) {
      setState({ done: true, allowed: !!user });
      return;
    }
    if (!user) {
      setState({ done: true, allowed: false });
      return;
    }
    if (EXTRA_USER_IDS.includes(user.id)) {
      setState({ done: true, allowed: true });
      return;
    }
    let cancelled = false;
    supabase
      .from('user_roles')
      .select('role')
      .eq('user_id', user.id)
      .limit(1)
      .then(({ data }) => {
        if (!cancelled) setState({ done: true, allowed: data?.[0]?.role === 'admin' });
      });
    return () => {
      cancelled = true;
    };
  }, [user, authLoading]);

  return { allowed: state.allowed, loading: !state.done };
};
