import { useAuth } from '@/hooks/useAuth';
import { useUserRole } from '@/hooks/useUserRole';

/** Pessoas (além dos administradores) que também podem ver a Retrospectiva. */
const EXTRA_USER_IDS = [
  '5b8e3879-eadf-4426-97e2-bc3d0b44621c', // Francyelle Tenorio
];

export const useRetrospectivaAccess = () => {
  const { user } = useAuth();
  const { isAdmin, loading } = useUserRole();
  const allowed = isAdmin || (!!user && EXTRA_USER_IDS.includes(user.id));
  return { allowed, loading };
};
