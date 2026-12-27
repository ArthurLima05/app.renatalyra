import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

/** Conjunto de lançamentos (sessões) que já têm nota emitida. */
export function useNotasEmitidas() {
  const [comNota, setComNota] = useState<Set<string>>(new Set());

  const recarregar = useCallback(async () => {
    const { data } = await (supabase as any).from("nfse_notas").select("session_id").eq("status", "emitida");
    setComNota(new Set(((data as { session_id: string | null }[]) ?? []).map((n) => n.session_id).filter(Boolean) as string[]));
  }, []);

  useEffect(() => { recarregar(); }, [recarregar]);

  return { comNota, recarregar };
}
