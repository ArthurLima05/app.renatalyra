-- A nota passa a nascer do lançamento financeiro (sessão) do paciente, e não do plano de tratamento.
ALTER TABLE public.nfse_notas
  ADD COLUMN IF NOT EXISTS session_id uuid REFERENCES public.sessions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_nfse_notas_session ON public.nfse_notas(session_id);
