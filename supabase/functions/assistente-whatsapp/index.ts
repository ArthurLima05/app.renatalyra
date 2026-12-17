// Assistente interno da Dra. Renata pelo número oficial (WhatsApp Cloud API, direto com a Meta).
// Consulta agenda, pacientes, odontograma e financeiro (ver ia.ts) e registra procedimentos no
// odontograma por texto ou áudio, sempre com confirmação (ver ficha.ts). Não fala com paciente.
//
// Quem recebe resposta: a profissional cujo login é administrador (campo Telefone em Profissionais) e os
// números de ASSISTANT_PHONES ("5581999990000:Renata Lyra:financeiro:odontograma,5581888880000:Francyelle").
// Financeiro só para a administradora e para quem tiver ":financeiro"; registrar no odontograma só para ela
// e para quem tiver ":odontograma" (consultar o odontograma e o prontuário todos podem). Se o nome for o de um profissional cadastrado, a pessoa é reconhecida como esse dentista.
//
// Secrets: WHATSAPP_TOKEN, WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN, WHATSAPP_PHONE_ID, ANTHROPIC_API_KEY,
// OPENAI_API_KEY (para áudio) e ASSISTANT_PHONES.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.74.0'
import { norm, phoneKey } from './comum.ts'
import { ficha, type Pessoa } from './ficha.ts'
import { reply, type Turn } from './ia.ts'

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined

// Conversa lembrada: as últimas trocas das duas horas anteriores.
const HISTORY_HOURS = 2
const HISTORY_TURNS = 6

const GRAPH = 'https://graph.facebook.com/v24.0'

function allowed(from: string): { name: string; financeiro: boolean; odontograma: boolean } | undefined {
  for (const entry of (Deno.env.get('ASSISTANT_PHONES') ?? '').split(',')) {
    const [phone, name, ...flags] = entry.split(':')
    if (phone?.trim() && phoneKey(phone) === phoneKey(from)) {
      const has = (flag: string) => flags.some((f) => norm(f) === flag)
      return { name: name?.trim() || 'equipe', financeiro: has('financeiro'), odontograma: has('odontograma') }
    }
  }
  return undefined
}

// A Meta assina o corpo com a chave secreta do app: sem a assinatura certa, nada é processado.
async function signedByMeta(body: Uint8Array, header: string | null): Promise<boolean> {
  const secret = Deno.env.get('WHATSAPP_APP_SECRET')
  const hex = header?.match(/^sha256=([0-9a-f]{64})$/)?.[1]
  if (!secret || !hex) return false
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify'])
  const signature = new Uint8Array(hex.match(/../g)!.map((b) => parseInt(b, 16)))
  return crypto.subtle.verify('HMAC', key, signature, body)
}

async function send(to: string, text: string) {
  const res = await fetch(`${GRAPH}/${Deno.env.get('WHATSAPP_PHONE_ID')}/messages`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'text', text: { body: text } }),
  })
  if (!res.ok) console.error('Falha ao enviar:', res.status, (await res.text()).slice(0, 500))
}

// Marca como lida e mostra "digitando..." enquanto a resposta é preparada.
async function typing(messageId: string) {
  try {
    const res = await fetch(`${GRAPH}/${Deno.env.get('WHATSAPP_PHONE_ID')}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', status: 'read', message_id: messageId, typing_indicator: { type: 'text' } }),
    })
    if (!res.ok) console.error('Falha no "digitando":', res.status, (await res.text()).slice(0, 300))
  } catch (e) {
    console.error('Falha no "digitando":', e)
  }
}

interface Incoming { id: string; from: string; type: string; text?: { body: string }; audio?: { id: string } }

async function transcribe(mediaId: string): Promise<string> {
  const auth = { Authorization: `Bearer ${Deno.env.get('WHATSAPP_TOKEN')}` }
  const media = await (await fetch(`${GRAPH}/${mediaId}`, { headers: auth })).json()
  const file = await fetch(media.url, { headers: auth })
  if (!file.ok) throw new Error(`Download do áudio: ${file.status}`)
  const form = new FormData()
  form.append('file', await file.blob(), 'audio.ogg')
  form.append('model', 'whisper-1')
  form.append('language', 'pt')
  const res = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST', headers: { Authorization: `Bearer ${Deno.env.get('OPENAI_API_KEY')}` }, body: form,
  })
  if (!res.ok) throw new Error(`Transcrição: ${res.status}`)
  return String((await res.json()).text ?? '').trim()
}

// A ficha esperando resposta (o rascunho vale 30 minutos).
const DRAFT_TTL_MIN = 30

// deno-lint-ignore no-explicit-any
async function whoIs(db: any, from: string): Promise<Pessoa | null> {
  const [professionals, admins] = await Promise.all([
    db.from('professionals').select('id, name, phone, user_id'),
    db.from('user_roles').select('user_id').eq('role', 'admin'),
  ])
  if (professionals.error) throw professionals.error
  if (admins.error) throw admins.error
  const adminIds = new Set((admins.data as { user_id: string }[]).map((r) => r.user_id))
  // Só a profissional administradora entra pelo cadastro: os outros dentistas não usam o assistente.
  const doctor = (professionals.data as { id: string; name: string; phone: string | null; user_id: string | null }[])
    .find((p) => p.user_id && adminIds.has(p.user_id) && p.phone && phoneKey(p.phone) === phoneKey(from))
  if (doctor) return { phone: phoneKey(from), name: doctor.name, professionalId: doctor.id, financeiro: true, odontograma: true }
  const listed = allowed(from)
  if (!listed) return null
  const own = (professionals.data as { id: string; name: string }[]).find((p) => norm(p.name) === norm(listed.name))
  return { phone: phoneKey(from), name: listed.name, professionalId: own?.id ?? null, financeiro: listed.financeiro, odontograma: listed.odontograma }
}

async function handle(message: Incoming) {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const person = await whoIs(db, message.from)
  if (!person) return

  // A Meta reenvia quando demora: o id da mensagem só entra uma vez.
  const { error: repeated } = await db.from('assistant_messages').insert({ id: message.id, phone: message.from })
  if (repeated) {
    if (repeated.code === '23505') return
    console.error('Histórico indisponível:', repeated)
  }

  const shown = typing(message.id)

  try {
    let question = message.type === 'text' ? message.text?.body?.trim() ?? '' : ''
    if (message.type === 'audio' && message.audio) {
      if (!Deno.env.get('OPENAI_API_KEY')) return await send(message.from, 'Ainda não consigo ouvir áudio. Pode escrever?')
      question = await transcribe(message.audio.id)
    }
    if (!question) return await send(message.from, 'Por enquanto só entendo texto e áudio.')

    const since = new Date(Date.now() - HISTORY_HOURS * 3600 * 1000).toISOString()
    const { data: past } = await db.from('assistant_messages')
      .select('question, answer, created_at').eq('phone', message.from).neq('id', message.id)
      .not('answer', 'is', null).gte('created_at', since)
      .order('created_at', { ascending: false }).limit(HISTORY_TURNS)
    const turns = (past ?? []) as (Turn & { created_at: string })[]

    const { data: draft, error: draftError } = await db.from('whatsapp_drafts')
      .select('state, payload, updated_at').eq('phone', person.phone)
      .gte('updated_at', new Date(Date.now() - DRAFT_TTL_MIN * 60000).toISOString())
      .maybeSingle()
    if (draftError) throw draftError

    // "sim", "não" ou um número logo depois da ficha: nem precisa passar pela IA.
    const shortAnswer = /^(sim|s|n[aã]o|ok|pode salvar|\d)[.!]?$/i.test(question)
    const rightAfter = !!draft && (!turns[0] || Date.parse(draft.updated_at) >= Date.parse(turns[0].created_at))

    const pending = draft
      ? `paciente ${draft.payload.patientName || 'ainda não informado'}, ${draft.state === 'confirmacao' ? 'esperando "sim" para salvar' : 'esperando um dado que falta'}`
      : null
    const text = shortAnswer && rightAfter
      ? null
      : await reply(db, person, [...turns].reverse(), question, pending)
    const answer = text ?? await ficha(db, person, question)
    await shown
    await send(message.from, answer.slice(0, 4000))
    await db.from('assistant_messages').update({ question, answer }).eq('id', message.id)
  } catch (error) {
    console.error('Erro ao responder:', error)
    await send(message.from, 'Tive um problema para responder agora. Tente de novo em instantes.')
  }
}

Deno.serve(async (req) => {
  // Verificação do endereço, feita pela Meta ao salvar o webhook.
  if (req.method === 'GET') {
    const q = new URL(req.url).searchParams
    const expected = Deno.env.get('WHATSAPP_VERIFY_TOKEN')
    if (expected && q.get('hub.mode') === 'subscribe' && q.get('hub.verify_token') === expected) {
      return new Response(q.get('hub.challenge') ?? '', { status: 200 })
    }
    return new Response('Não autorizado', { status: 403 })
  }

  const raw = new Uint8Array(await req.arrayBuffer())
  if (!(await signedByMeta(raw, req.headers.get('x-hub-signature-256')))) {
    return new Response('Não autorizado', { status: 401 })
  }

  try {
    const payload = JSON.parse(new TextDecoder().decode(raw))
    const work: Promise<unknown>[] = []
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        // Só o número do assistente. Avisos de entrega (statuses) não têm "messages".
        if (change.value?.metadata?.phone_number_id !== Deno.env.get('WHATSAPP_PHONE_ID')) continue
        for (const message of (change.value.messages ?? []) as Incoming[]) {
          if (message.type !== 'reaction') work.push(handle(message))
        }
      }
    }
    // Responde a Meta na hora e termina o trabalho em segundo plano.
    const all = Promise.all(work).catch((e) => console.error('Erro em assistente-whatsapp:', e))
    if (typeof EdgeRuntime !== 'undefined') EdgeRuntime.waitUntil(all)
    else await all
  } catch (error) {
    console.error('Erro em assistente-whatsapp:', error)
  }
  // Sempre 200 depois de assinado: erro repetido faria a Meta reenviar sem parar.
  return new Response('ok', { status: 200 })
})
