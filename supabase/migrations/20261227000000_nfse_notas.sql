-- Notas fiscais de serviço (NFS-e Nacional) emitidas pelo sistema.
-- Cada nota nasce de um plano de tratamento (nota do tratamento inteiro).
-- A emissão é feita pela função /api/nfse (Vercel), usando o login de quem clicou.

-- Número sequencial da DPS (série 1). Nunca repete, mesmo com dois cliques ao mesmo tempo.
CREATE SEQUENCE IF NOT EXISTS public.nfse_dps_seq START 1;

CREATE TABLE IF NOT EXISTS public.nfse_notas (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  patient_id    uuid NOT NULL REFERENCES public.patients(id) ON DELETE RESTRICT,
  plan_id       uuid REFERENCES public.treatment_plans(id) ON DELETE SET NULL,
  ambiente      text NOT NULL CHECK (ambiente IN ('teste', 'producao')),
  serie         text NOT NULL DEFAULT '1',
  n_dps         bigint NOT NULL,
  valor         numeric(10,2) NOT NULL CHECK (valor > 0),
  descricao     text NOT NULL,
  tomador_cpf   text NOT NULL,
  tomador_nome  text NOT NULL,
  status        text NOT NULL DEFAULT 'emitida' CHECK (status IN ('emitida', 'erro', 'cancelada')),
  chave_acesso  text,
  xml_nfse      text,
  erro          text,
  emitida_por   uuid REFERENCES auth.users(id),
  created_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (ambiente, serie, n_dps)
);

CREATE INDEX IF NOT EXISTS idx_nfse_notas_patient ON public.nfse_notas(patient_id);
CREATE INDEX IF NOT EXISTS idx_nfse_notas_plan ON public.nfse_notas(plan_id);

ALTER TABLE public.nfse_notas ENABLE ROW LEVEL SECURITY;

-- Só administradora e recepção veem e registram notas.
CREATE POLICY "equipe select nfse_notas" ON public.nfse_notas
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role));
CREATE POLICY "equipe insert nfse_notas" ON public.nfse_notas
  FOR INSERT TO authenticated
  WITH CHECK (
    emitida_por = auth.uid()
    AND (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role))
  );
-- Sem UPDATE/DELETE direto: nota emitida não se apaga nem se altera pelo sistema.

-- Gera o próximo número de DPS. Só equipe autorizada pode chamar.
CREATE OR REPLACE FUNCTION public.nfse_proximo_numero()
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role)) THEN
    RAISE EXCEPTION 'sem permissão';
  END IF;
  RETURN nextval('public.nfse_dps_seq');
END;
$$;
REVOKE ALL ON FUNCTION public.nfse_proximo_numero() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.nfse_proximo_numero() TO authenticated;
