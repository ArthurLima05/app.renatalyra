-- Cancelamento de nota: guarda quando e por quê, e só permite marcar como cancelada
-- uma nota que está emitida, por administradora ou recepção (nunca edição livre da tabela).
ALTER TABLE public.nfse_notas
  ADD COLUMN IF NOT EXISTS cancelada_em timestamptz,
  ADD COLUMN IF NOT EXISTS motivo_cancelamento text,
  ADD COLUMN IF NOT EXISTS cancelada_por uuid REFERENCES auth.users(id);

CREATE OR REPLACE FUNCTION public.nfse_marcar_cancelada(p_id uuid, p_motivo text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role)) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  UPDATE public.nfse_notas
     SET status = 'cancelada', cancelada_em = now(), motivo_cancelamento = left(p_motivo, 255), cancelada_por = auth.uid()
   WHERE id = p_id AND status = 'emitida';
  IF NOT FOUND THEN
    RAISE EXCEPTION 'nota não encontrada ou já cancelada';
  END IF;
END;
$$;
REVOKE ALL ON FUNCTION public.nfse_marcar_cancelada(uuid, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_marcar_cancelada(uuid, text) TO authenticated;
