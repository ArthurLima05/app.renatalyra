import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'

// A paciente respondeu SAIR: encerra o ciclo de lembretes de retorno dela.
// Chamado pelo n8n (fluxo que interpreta as respostas do WhatsApp).
//
// POST   Body: { phone }   Header: x-api-key = N8N_WEBHOOK_SECRET

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-api-key',
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    status,
  })

// Variações do telefone no cadastro: com/sem 55 e com/sem o 9º dígito do celular.
function phoneCandidates(phone: string): string[] {
  const c = new Set<string>([phone])
  const national = phone.startsWith('55') && phone.length > 11 ? phone.slice(2) : phone
  c.add(national)
  c.add('55' + national)
  if (national.length === 11 && national[2] === '9') {
    const semNono = national.slice(0, 2) + national.slice(3)
    c.add(semNono)
    c.add('55' + semNono)
  }
  if (national.length === 10) {
    const comNono = national.slice(0, 2) + '9' + national.slice(2)
    c.add(comNono)
    c.add('55' + comNono)
  }
  return [...c]
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders })

  try {
    const expectedKey = Deno.env.get('N8N_WEBHOOK_SECRET')
    if (!expectedKey) return json({ success: false, error: 'Serviço não configurado' }, 503)
    if (req.headers.get('x-api-key') !== expectedKey) {
      return json({ success: false, error: 'Não autorizado' }, 401)
    }

    const { phone } = await req.json()
    const digits = String(phone ?? '').replace(/\D/g, '')
    if (digits.length < 8) return json({ success: false, error: 'phone é obrigatório' }, 400)

    const supabase = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    )

    const { data: patients, error } = await supabase
      .from('patients')
      .select('id, full_name')
      .in('phone', phoneCandidates(digits))
    if (error) throw error

    const ids = (patients ?? []).map((p: { id: string }) => p.id)
    if (ids.length === 0) return json({ success: true, updated: 0, patientName: '' })

    const optOut = (fields: Record<string, unknown>) =>
      supabase.from('return_alerts').update(fields).in('patient_id', ids).eq('status', 'ativo').select('id')

    // Grava também a data do SAIR. Se a coluna opted_out_at ainda não existir no banco,
    // registra só o status (o ciclo é encerrado do mesmo jeito).
    let { data: updated, error: updError } = await optOut({ status: 'optout', opted_out_at: new Date().toISOString() })
    if (updError && /opted_out_at/.test(updError.message)) {
      ;({ data: updated, error: updError } = await optOut({ status: 'optout' }))
    }
    if (updError) throw updError

    const count = updated?.length ?? 0
    const names = (patients ?? []).map((p: { full_name: string }) => p.full_name).join(', ')

    if (count > 0) {
      await supabase.from('notifications').insert({
        type: 'lembrete_consulta',
        title: 'Paciente pediu para não receber lembretes de retorno',
        message: `${names} respondeu SAIR. Os lembretes automáticos de retorno foram encerrados para ela.`,
        date: new Date().toISOString(),
        read: false,
        patient_id: ids[0],
      })
    }

    return json({ success: true, updated: count, patientName: names })
  } catch (error) {
    console.error('Erro em return-alert-optout:', error)
    return json({ success: false, error: error instanceof Error ? error.message : 'Erro desconhecido' }, 500)
  }
})
