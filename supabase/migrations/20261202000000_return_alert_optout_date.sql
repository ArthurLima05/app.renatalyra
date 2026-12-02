-- Registra QUANDO a paciente respondeu SAIR (para aparecer no filtro "Pediram para sair"
-- da tela de Alertas de Retorno).
ALTER TABLE public.return_alerts
  ADD COLUMN IF NOT EXISTS opted_out_at timestamptz;

COMMENT ON COLUMN public.return_alerts.opted_out_at IS
  'Quando a paciente respondeu SAIR e saiu do ciclo de lembretes (status = optout)';
