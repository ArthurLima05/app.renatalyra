-- Assistente da equipe no WhatsApp: histórico curto da conversa (também evita mensagem repetida) e
-- o rascunho que espera confirmação antes de entrar no odontograma.
-- Só a função (service role) lê e escreve: RLS ligado e nenhuma política.
CREATE TABLE IF NOT EXISTS public.assistant_messages (
  id         text PRIMARY KEY,          -- id da mensagem na Meta
  phone      text NOT NULL,
  question   text,
  answer     text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_assistant_messages_phone ON public.assistant_messages (phone, created_at DESC);
ALTER TABLE public.assistant_messages ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS public.whatsapp_drafts (
  phone      text PRIMARY KEY,          -- um rascunho por número
  state      text NOT NULL CHECK (state IN ('pendente', 'confirmacao')),
  payload    jsonb NOT NULL,
  candidates jsonb NOT NULL DEFAULT '[]'::jsonb,
  raw_input  text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.whatsapp_drafts ENABLE ROW LEVEL SECURITY;
