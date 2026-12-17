-- Etiquetas da agenda: cada etiqueta tem nome e cor, e a cor aparece no fundo da consulta.
-- O agendamento guarda o NOME da etiqueta (appointments.category); a cor vem desta tabela.
-- color: "H S L" (matiz, saturação %, luminosidade %) da cor forte; o fundo e o texto são derivados dela no sistema.
-- Começa vazia: as etiquetas são criadas em Configurações → Preferências.
ALTER TABLE public.appointments ADD COLUMN IF NOT EXISTS category text;

CREATE TABLE IF NOT EXISTS public.appointment_categories (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text NOT NULL UNIQUE,
  color      text NOT NULL,
  position   integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.appointment_categories ENABLE ROW LEVEL SECURITY;

CREATE POLICY "auth select appointment_categories" ON public.appointment_categories
  FOR SELECT TO authenticated USING (true);

-- Administradora e recepção (secretaria) podem criar, editar e excluir etiquetas.
CREATE POLICY "equipe insert appointment_categories" ON public.appointment_categories
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role));
CREATE POLICY "equipe update appointment_categories" ON public.appointment_categories
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role));
CREATE POLICY "equipe delete appointment_categories" ON public.appointment_categories
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role) OR public.has_role(auth.uid(), 'secretaria'::app_role));
