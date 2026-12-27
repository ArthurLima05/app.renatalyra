-- A contadora (perfil financeiro, sem papel admin/secretaria) pode LER as notas emitidas.
-- Continua sem poder emitir: inserir e gerar número seguem restritos a admin/secretaria.
CREATE POLICY "financeiro select nfse_notas" ON public.nfse_notas
  FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.user_permissions up
      WHERE up.user_id = auth.uid() AND up.module = 'financeiro' AND up.can_view = true
    )
  );
