import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'

// Registra o resultado do envio de um alerta de retorno (chamado pelo n8n depois do WhatsApp).
//   { alertId, success: true }   → conta o aviso, grava no histórico e agenda o próximo
//   { alertId, success: false }  → tenta de novo amanhã e avisa a recepção
// Próximo envio: depois do 1º aviso, +7 dias (2º aviso); depois do 2º, todo mês — sempre às 09:00
// (Recife), até a paciente agendar.
//
// POST   Header: x-api-key = N8N_WEBHOOK_SECRET

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

const BRT = '-03:00'
const todayBRT = () => new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString().slice(0, 10)
const at9 = (ymd: string) => new Date(`${ymd}T09:00:00${BRT}`).toISOString()

const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// +1 mês de calendário (31/01 → 28/02), sem estourar para o mês seguinte
const addMonth = (ymd: string) => {
  const [y, m, d] = ymd.split('-').map(Number)
  const lastDayNextMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate()
  return new Date(Date.UTC(y, m, Math.min(d, lastDayNextMonth))).toISOString().slice(0, 10)
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  try {
    const expectedKey = Deno.env.get('N8N_WEBHOOK_SECRET')
    if (!expectedKey) return json({ success: false, error: 'Serviço não configurado' }, 503)
    if (req.headers.get('x-api-key') !== expectedKey) {
      return json({ success: false, error: 'Não autorizado' }, 401)
    }

    const { alertId, success, error: sendError } = await req.json()
    if (!alertId) return json({ success: false, error: 'alertId é obrigatório' }, 400)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const { data: alert, error } = await supabase
      .from('return_alerts')
      .select('id, patient_id, status, attempts_sent, whatsapp_sent_at, patients ( full_name, phone )')
      .eq('id', alertId)
      .maybeSingle()
    if (error) throw error
    if (!alert) return json({ success: false, error: 'Alerta não encontrado' }, 404)

    const now = new Date()

    if (success === false || success === 'false') {
      await supabase
        .from('return_alerts')
        .update({ next_send_at: at9(addDays(todayBRT(), 1)) })
        .eq('id', alertId)
      // deno-lint-ignore no-explicit-any
      const p = alert.patients as any
      await supabase.from('notifications').insert({
        type: 'erro_whatsapp',
        title: 'Falha no lembrete de retorno',
        message: `Não foi possível enviar o lembrete de retorno para ${p?.full_name ?? 'paciente'}${p?.phone ? ` (${p.phone})` : ''}. Nova tentativa amanhã às 9h${sendError ? `. Erro: ${String(sendError).slice(0, 160)}` : ''}.`,
        date: now.toISOString(),
        read: false,
        patient_id: alert.patient_id,
      })
      return json({ success: true, retry: true })
    }

    // Se a paciente já saiu do ciclo (agendou / pediu para sair) entre a busca e o envio,
    // não reagenda nada.
    if (alert.status !== 'ativo') return json({ success: true, ignored: alert.status })

    const attempts: number = alert.attempts_sent ?? 0
    const newAttempts = attempts + 1
    const nextYmd = newAttempts === 1 ? addDays(todayBRT(), 7) : addMonth(todayBRT())

    // Só avança se ninguém avançou antes (evita contar duas vezes uma chamada repetida)
    const { data: updated, error: updError } = await supabase
      .from('return_alerts')
      .update({
        attempts_sent: newAttempts,
        last_sent_at: now.toISOString(),
        next_send_at: at9(nextYmd),
        whatsapp_sent: true,
        whatsapp_sent_at: alert.whatsapp_sent_at ?? now.toISOString(),
      })
      .eq('id', alertId)
      .eq('attempts_sent', attempts)
      .select('id')
    if (updError) throw updError
    if ((updated?.length ?? 0) === 0) return json({ success: true, ignored: 'já registrado' })

    await supabase.from('return_alert_sends').insert({
      alert_id: alertId,
      stage: newAttempts,
      sent_at: now.toISOString(),
    })

    return json({ success: true, attempts: newAttempts, nextSendAt: at9(nextYmd) })
  } catch (error) {
    console.error('Erro em mark-return-alert-sent:', error)
    return json({ success: false, error: error instanceof Error ? error.message : 'Erro desconhecido' }, 500)
  }
})
