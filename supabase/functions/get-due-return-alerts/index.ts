import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'

// Alertas de retorno que estão na vez de receber WhatsApp (chamado pelo n8n a cada hora).
// Ciclo: 1º aviso (data do retorno) → 2º aviso (+7 dias) → lembrete mensal, até a paciente agendar.
// Somente leitura para o n8n: quem registra o envio é a função mark-return-alert-sent.
// Efeitos colaterais daqui: encerra o ciclo de quem já tem consulta marcada e adia quem está sem telefone.
//
// GET/POST   Header: x-api-key = N8N_WEBHOOK_SECRET

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

// Máximo de mensagens por rodada (a rodada roda de hora em hora): evita rajada de envios.
const MAX_PER_RUN = 10

const DEFAULT_MSG_1 =
  'Olá, {{nome_paciente}}! 😊\n\nA equipe da *Clínica Renata Lyra* entrando em contato.\n\nChegou a hora do seu *retorno odontológico*! 🦷\n\nPara agendar sua consulta de retorno, responda essa mensagem com:\n👇 *AGENDAR* e nossa equipe entrará em contato para marcar o melhor horário para você.\n\nCuide do seu sorriso! 😊'
const DEFAULT_MSG_2 =
  'Oi, {{nome_paciente}}! 😊\n\nPassando novamente para lembrar do seu *retorno* na Clínica Renata Lyra. 🦷\n\nAinda não conseguimos marcar sua consulta e queremos muito cuidar do seu sorriso!\n\nResponda *AGENDAR* que nossa equipe entra em contato rapidinho! 💙'
const DEFAULT_MSG_MONTHLY =
  'Olá, {{nome_paciente}}! 😊\n\nPassando para lembrar que está na hora do seu *retorno* na Clínica Renata Lyra. 🦷\n\nQuando for um bom momento, responda *AGENDAR* que nossa equipe entra em contato para marcar o melhor horário para você.\n\nCuide do seu sorriso! 💙'

const OPT_OUT_FOOTER = '\n\n_Se não quiser mais receber esses lembretes, responda *SAIR*._'

// O cadastro guarda o número já com DDI (55 81..., 1 571..., 351 ...). Só completa com 55
// números brasileiros antigos sem DDI (fixo com 10 dígitos ou celular DDD+9).
const toWhatsAppNumber = (raw: string | null | undefined) => {
  let d = String(raw ?? '').replace(/\D/g, '')
  if (d.length === 10 || (d.length === 11 && d[2] === '9')) d = '55' + d
  return d.length >= 11 ? d : ''
}

const todayBRT = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  try {
    const expectedKey = Deno.env.get('N8N_WEBHOOK_SECRET')
    if (!expectedKey) return json({ success: false, error: 'Serviço não configurado' }, 503)
    if (req.headers.get('x-api-key') !== expectedKey) {
      return json({ success: false, error: 'Não autorizado' }, 401)
    }

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const nowIso = new Date().toISOString()

    const { data: alerts, error } = await supabase
      .from('return_alerts')
      .select('id, patient_id, return_date, notes, attempts_sent, patients ( full_name, phone )')
      .eq('status', 'ativo')
      .lte('next_send_at', nowIso)
      .order('next_send_at', { ascending: true })
      .limit(50)
    if (error) throw error

    const { data: settingsRows } = await supabase
      .from('clinic_settings')
      .select('key, value')
      .in('key', ['msg_return_alert_1', 'msg_return_alert_2', 'msg_return_alert_monthly'])
    const settings: Record<string, string> = Object.fromEntries(
      (settingsRows ?? []).map((s: { key: string; value: string }) => [s.key, s.value]),
    )

    const items: unknown[] = []
    let closed = 0
    let postponed = 0

    // deno-lint-ignore no-explicit-any
    for (const a of (alerts ?? []) as any[]) {
      if (items.length >= MAX_PER_RUN) break

      // Já tem consulta marcada perto/depois do retorno? Encerra o ciclo.
      const minDate = new Date(`${a.return_date}T00:00:00-03:00`)
      minDate.setDate(minDate.getDate() - 30)
      const from = new Date(Math.max(minDate.getTime(), Date.now())).toISOString()
      const { data: appts } = await supabase
        .from('appointments')
        .select('id')
        .eq('patient_id', a.patient_id)
        .is('deleted_at', null)
        .in('status', ['agendado', 'confirmado'])
        .gte('date', from)
        .limit(1)
      if ((appts?.length ?? 0) > 0) {
        await supabase.from('return_alerts').update({ status: 'agendado' }).eq('id', a.id)
        closed++
        continue
      }

      // Sem telefone válido: adia 30 dias e avisa a recepção (uma vez por rodada de 30 dias)
      const phone = toWhatsAppNumber(a.patients?.phone)
      if (!phone) {
        const next = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
        await supabase.from('return_alerts').update({ next_send_at: next }).eq('id', a.id)
        await supabase.from('notifications').insert({
          type: 'erro_whatsapp',
          title: 'Retorno sem telefone válido',
          message: `Não foi possível enviar o lembrete de retorno para ${a.patients?.full_name ?? 'paciente'}: telefone não cadastrado ou inválido. Atualize o cadastro ou entre em contato.`,
          date: nowIso,
          read: false,
          patient_id: a.patient_id,
        })
        postponed++
        continue
      }

      const attempts: number = a.attempts_sent ?? 0
      const stage = attempts + 1 // 1 = 1º aviso, 2 = 2º aviso, 3+ = lembrete mensal
      const stageLabel = stage === 1 ? 'Primeiro aviso' : stage === 2 ? 'Segundo aviso' : 'Lembrete mensal'
      const template =
        stage === 1
          ? settings['msg_return_alert_1'] || DEFAULT_MSG_1
          : stage === 2
            ? settings['msg_return_alert_2'] || DEFAULT_MSG_2
            : settings['msg_return_alert_monthly'] || DEFAULT_MSG_MONTHLY

      const returnLine = new Date(`${a.return_date}T12:00:00`).toLocaleDateString('pt-BR')
      let message = template
        .replace(/\{\{nome_paciente\}\}/g, a.patients?.full_name ?? '')
        .replace(/\{\{data_retorno\}\}/g, returnLine)
        .replace(/\{\{observacoes\}\}/g, a.notes ?? '')
      if (!/\bSAIR\b/.test(message)) message += OPT_OUT_FOOTER

      items.push({
        alertId: a.id,
        stage,
        stageLabel,
        patientName: a.patients?.full_name ?? '',
        patientPhone: phone,
        message,
      })
    }

    console.log(`get-due-return-alerts ${todayBRT()}: ${items.length} para enviar, ${closed} encerrados, ${postponed} sem telefone`)

    return json({ success: true, count: items.length, closed, postponed, items })
  } catch (error) {
    console.error('Erro em get-due-return-alerts:', error)
    return json({ success: false, error: error instanceof Error ? error.message : 'Erro desconhecido' }, 500)
  }
})
