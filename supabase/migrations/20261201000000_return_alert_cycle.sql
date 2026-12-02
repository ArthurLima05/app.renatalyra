-- Ciclo de alertas de retorno:
--   1º aviso (na data do retorno) → 2º aviso (+7 dias) → lembrete mensal, até a paciente agendar.
-- O estado do ciclo passa a ficar no banco (antes ficava numa execução do n8n esperando).
-- Aditiva: só acrescenta colunas/tabela/gatilhos e organiza os alertas existentes.

-- ── Colunas de estado ─────────────────────────────────────────────────────────
ALTER TABLE public.return_alerts
  ADD COLUMN IF NOT EXISTS status        text        NOT NULL DEFAULT 'ativo',
  ADD COLUMN IF NOT EXISTS attempts_sent integer     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_sent_at  timestamptz,
  ADD COLUMN IF NOT EXISTS next_send_at  timestamptz;

ALTER TABLE public.return_alerts
  DROP CONSTRAINT IF EXISTS return_alerts_status_check;
ALTER TABLE public.return_alerts
  ADD CONSTRAINT return_alerts_status_check CHECK (status IN ('ativo', 'agendado', 'optout'));

COMMENT ON COLUMN public.return_alerts.status IS
  'ativo = ciclo em andamento; agendado = paciente marcou/voltou (ciclo encerrado); optout = pediu para não receber mais';
COMMENT ON COLUMN public.return_alerts.attempts_sent IS
  '0 = nenhum aviso; 1 = 1º aviso enviado; 2 = 2º aviso enviado; 3+ = lembretes mensais';

CREATE INDEX IF NOT EXISTS return_alerts_due_idx
  ON public.return_alerts (next_send_at) WHERE status = 'ativo';

-- ── Histórico de envios (data exata de cada etapa) ────────────────────────────
CREATE TABLE IF NOT EXISTS public.return_alert_sends (
  id       uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_id uuid        NOT NULL REFERENCES public.return_alerts(id) ON DELETE CASCADE,
  stage    integer     NOT NULL,            -- 1 = 1º aviso, 2 = 2º aviso, 3+ = lembrete mensal
  sent_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS return_alert_sends_alert_idx ON public.return_alert_sends (alert_id, sent_at);

ALTER TABLE public.return_alert_sends ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Authenticated users can view return_alert_sends" ON public.return_alert_sends;
CREATE POLICY "Authenticated users can view return_alert_sends"
  ON public.return_alert_sends FOR SELECT TO authenticated USING (true);
-- Sem política de escrita: só as funções do servidor (service role) gravam aqui.

-- ── Próximo envio padrão ao criar um alerta: data do retorno, 09:00 (Recife) ──
CREATE OR REPLACE FUNCTION public.return_alerts_set_next_send()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.next_send_at IS NULL AND NEW.status = 'ativo' THEN
    NEW.next_send_at := GREATEST(
      (NEW.return_date::timestamp + time '09:00') AT TIME ZONE 'America/Recife',
      now()
    );
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS return_alerts_set_next_send ON public.return_alerts;
CREATE TRIGGER return_alerts_set_next_send
  BEFORE INSERT ON public.return_alerts
  FOR EACH ROW EXECUTE FUNCTION public.return_alerts_set_next_send();

-- ── Encerra o ciclo quando a paciente agenda ──────────────────────────────────
CREATE OR REPLACE FUNCTION public.return_alerts_close_on_appointment()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.patient_id IS NOT NULL
     AND NEW.deleted_at IS NULL
     AND NEW.status IN ('agendado', 'confirmado')
     AND (NEW.date AT TIME ZONE 'America/Recife')::date >= (now() AT TIME ZONE 'America/Recife')::date THEN
    UPDATE public.return_alerts r
       SET status = 'agendado'
     WHERE r.patient_id = NEW.patient_id
       AND r.status = 'ativo'
       -- só conta consulta perto/depois da data do retorno (uma consulta qualquer
       -- semanas antes de um retorno marcado para daqui a meses não encerra o alerta)
       AND (NEW.date AT TIME ZONE 'America/Recife')::date >= r.return_date - 30;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS return_alerts_close_on_appointment ON public.appointments;
CREATE TRIGGER return_alerts_close_on_appointment
  AFTER INSERT OR UPDATE OF status, date, deleted_at, patient_id ON public.appointments
  FOR EACH ROW EXECUTE FUNCTION public.return_alerts_close_on_appointment();

-- ── Organiza os alertas que já existem ────────────────────────────────────────

-- 1) Quem já tem consulta marcada ou realizada perto/depois do retorno: ciclo encerrado
UPDATE public.return_alerts r
   SET status = 'agendado'
 WHERE r.status = 'ativo'
   AND EXISTS (
     SELECT 1 FROM public.appointments a
      WHERE a.patient_id = r.patient_id
        AND a.deleted_at IS NULL
        AND (a.date AT TIME ZONE 'America/Recife')::date >= r.return_date - 30
        AND (
          (a.status = 'realizado' AND a.date >= r.created_at)
          OR (a.status IN ('agendado', 'confirmado')
              AND (a.date AT TIME ZONE 'America/Recife')::date >= (now() AT TIME ZONE 'America/Recife')::date)
        )
   );

-- 2) Ainda sem aviso: próximo envio = data do retorno às 09:00 (ou agora, se já passou)
UPDATE public.return_alerts
   SET next_send_at = GREATEST(
         (return_date::timestamp + time '09:00') AT TIME ZONE 'America/Recife',
         now()
       )
 WHERE status = 'ativo' AND NOT whatsapp_sent AND next_send_at IS NULL;

-- 3) Já avisados pelo fluxo antigo:
--    - avisado há mais de 10 dias → o fluxo antigo já fez os 3 avisos → entra no lembrete mensal
--    - avisado há pouco           → conta como 1º aviso; 2º aviso em +7 dias
--    Os que já estariam atrasados são espalhados pelos próximos 10 dias (evita
--    mandar todas as mensagens de uma vez).
WITH sent AS (
  SELECT id,
         COALESCE(whatsapp_sent_at, created_at) AS sent_at,
         CASE WHEN COALESCE(whatsapp_sent_at, created_at) < now() - interval '10 days' THEN 3 ELSE 1 END AS att,
         row_number() OVER (ORDER BY COALESCE(whatsapp_sent_at, created_at)) AS rn
    FROM public.return_alerts
   WHERE status = 'ativo' AND whatsapp_sent
)
UPDATE public.return_alerts r
   SET attempts_sent = s.att,
       last_sent_at  = s.sent_at,
       next_send_at  = CASE
         WHEN s.att = 1 AND s.sent_at + interval '7 days' > now() + interval '1 day'
           THEN s.sent_at + interval '7 days'
         ELSE (((now() AT TIME ZONE 'America/Recife')::date + 1 + (s.rn % 10)::int) + time '09:00')
              AT TIME ZONE 'America/Recife'
       END
  FROM sent s
 WHERE r.id = s.id;

-- 4) Registra o 1º aviso no histórico dos que já foram avisados
INSERT INTO public.return_alert_sends (alert_id, stage, sent_at)
SELECT id, 1, last_sent_at
  FROM public.return_alerts
 WHERE attempts_sent > 0 AND last_sent_at IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM public.return_alert_sends s WHERE s.alert_id = return_alerts.id);
