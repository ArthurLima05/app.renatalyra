// Registro no odontograma por texto ou áudio já transcrito.
// Fluxo: interpreta a mensagem (Claude) → acha o paciente → guarda um rascunho → a pessoa confirma → grava.
// Nada entra no odontograma sem o "sim".

// deno-lint-ignore-file no-explicit-any
import { br, isDay, norm, pages, todayRecife } from './comum.ts'

type Db = any

const MODEL = 'claude-haiku-5-5'

export interface Pessoa { phone: string; name: string; professionalId: string | null; financeiro: boolean; odontograma: boolean }

type Status = 'a_realizar' | 'executado' | 'existente'
interface Item { teeth: string[]; faces: string[]; description: string; status: Status }
interface Payload {
  patientId?: string
  patientName: string
  professionalId?: string
  professionalName: string
  date: string // YYYY-MM-DD
  items: Item[]
  notes: string
  nextDate?: string
}
interface Candidate { id: string; name: string; birth?: string }
interface Dentist { id: string; name: string }

const STATUS_LABEL: Record<Status, string> = { a_realizar: 'A realizar', executado: 'Executado', existente: 'Existente' }
const FACE_LABEL: Record<string, string> = { V: 'vestibular', L: 'lingual', P: 'palatina', M: 'mesial', D: 'distal', O: 'oclusal', I: 'incisal' }

// Numeração FDI: permanentes 11–48, decíduos 51–85.
const validTooth = (t: string) => /^([1-4][1-8]|[5-8][1-5])$/.test(t)
const isDeciduous = (t: string) => Number(t) >= 51

// ─── Interpretação com Claude ────────────────────────────────────────────────
async function extract(text: string, current: Payload | null, dentists: Dentist[]): Promise<{ payload: Payload; cancel: boolean; confirm: boolean }> {
  const apiKey = Deno.env.get('ANTHROPIC_API_KEY')
  if (!apiKey) throw new Error('ANTHROPIC_API_KEY não configurada')

  const system = [
    'Você transforma mensagens de uma clínica odontológica (muitas vezes transcritas de áudio, com erros de escuta) em um registro de odontograma.',
    'Regras:',
    '- patient_name: nome do paciente como dito, sem palavras como "paciente". Vazio se não houver.',
    '- items: um item para cada procedimento e situação. teeth: números FDI ditos ("dois seis" = "26", "trinta e seis" = "36"). Não adivinhe dente que não foi dito: deixe a lista vazia.',
    '- faces: só as ditas: V vestibular, L lingual, P palatina, M mesial, D distal, O oclusal, I incisal.',
    '- description: nome curto do procedimento, fiel ao que foi dito (ex.: "Restauração", "Canal", "Limpeza").',
    '- status: "executado" se foi feito; "a_realizar" se falta fazer, precisa ou foi planejado; "existente" se o paciente já chegou com aquilo.',
    `- professional: o dentista que atendeu, somente se for dito, usando EXATAMENTE um destes nomes: ${dentists.map((d) => d.name).join(' | ')}. Vazio se não for dito.`,
    `- date: data do atendimento em YYYY-MM-DD. Hoje é ${todayRecife()}. Vazio se não for dita.`,
    '- next_date: data da próxima consulta em YYYY-MM-DD, somente se for dita. Vazio se não.',
    '- notes: observações ditas que não cabem nos itens. Não invente nada.',
    current ? '- Há um rascunho atual e a mensagem é um complemento ou correção (pode trazer só uma parte): devolva o registro COMPLETO já atualizado, mantendo o que não foi mencionado.' : '',
  ].filter(Boolean).join('\n')

  const user = current
    ? `Rascunho atual (JSON):\n${JSON.stringify(current)}\n\nMensagem de correção:\n${text}`
    : `Mensagem:\n${text}`

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 2000,
      system,
      messages: [{ role: 'user', content: user }],
      tools: [{
        name: 'registrar_odontograma',
        description: 'Registra os dados estruturados do atendimento.',
        input_schema: {
          type: 'object',
          properties: {
            patient_name: { type: 'string' },
            professional: { type: 'string' },
            date: { type: 'string' },
            items: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  teeth: { type: 'array', items: { type: 'string' } },
                  faces: { type: 'array', items: { type: 'string', enum: Object.keys(FACE_LABEL) } },
                  description: { type: 'string' },
                  status: { type: 'string', enum: Object.keys(STATUS_LABEL) },
                },
                required: ['teeth', 'faces', 'description', 'status'],
              },
            },
            notes: { type: 'string' },
            next_date: { type: 'string' },
            cancel: { type: 'boolean', description: 'true SOMENTE se existe rascunho e a pessoa quer descartá-lo por completo, sem trazer correção.' },
            confirm: { type: 'boolean', description: 'true SOMENTE se existe rascunho e a mensagem só manda salvar, sem dado novo nem correção. Vale áudio mal transcrito ("si, pode salvá").' },
          },
          required: ['patient_name', 'professional', 'date', 'items', 'notes', 'next_date', 'cancel', 'confirm'],
        },
      }],
      tool_choice: { type: 'tool', name: 'registrar_odontograma' },
    }),
  })
  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${(await res.text()).slice(0, 300)}`)
  const data = await res.json()
  const input = data.content?.find((b: { type: string }) => b.type === 'tool_use')?.input
  if (!input) throw new Error('Resposta da IA sem dados')

  const dentist = dentists.find((d) => norm(d.name) === norm(String(input.professional ?? '')))
  const payload: Payload = {
    patientName: String(input.patient_name ?? '').trim(),
    professionalId: dentist?.id,
    professionalName: dentist?.name ?? '',
    date: isDay(input.date) ? input.date : todayRecife(),
    items: (Array.isArray(input.items) ? input.items : [])
      .map((x: any): Item => ({
        teeth: [...new Set<string>((x?.teeth ?? []).map((t: unknown) => String(t).trim()).filter(Boolean))],
        faces: (x?.faces ?? []).filter((f: string) => f in FACE_LABEL),
        description: String(x?.description ?? '').trim(),
        status: x?.status in STATUS_LABEL ? x.status : 'executado',
      }))
      .filter((x: Item) => x.description),
    notes: String(input.notes ?? '').trim(),
    nextDate: isDay(input.next_date) ? input.next_date : undefined,
  }
  return { payload, cancel: !!current && input.cancel === true, confirm: !!current && input.confirm === true && input.cancel !== true }
}

// ─── Textos ──────────────────────────────────────────────────────────────────
function itemLine(i: Item): string {
  const teeth = i.teeth.length ? `${i.teeth.length > 1 ? 'Dentes' : 'Dente'} ${i.teeth.join(', ')}` : 'Sem dente específico'
  const faces = i.faces.length ? ` (${i.faces.map((f) => FACE_LABEL[f]).join(', ')})` : ''
  return `• ${teeth}${faces}: ${i.description}, _${STATUS_LABEL[i.status].toLowerCase()}_`
}

function summary(p: Payload): string {
  return [
    '*Odontograma*',
    `Paciente: ${p.patientName}`,
    `Data: ${br(p.date)}`,
    `Dentista: ${p.professionalName}`,
    ...p.items.map(itemLine),
    p.notes ? `Observação: ${p.notes}` : '',
    p.nextDate ? `Próxima consulta: ${br(p.nextDate)} (não marca na agenda)` : '',
    '',
    'Responda *sim* para salvar, *não* para cancelar, ou mande a correção.',
  ].filter((l, i, a) => l !== '' || a[i - 1] !== '').join('\n')
}

// Confirmar/cancelar: aceita frases curtas ("sim, pode salvar", "pode confirmar sim", "não, cancela").
// Só vale se TODAS as palavras forem de confirmação/cancelamento. Se vier conteúdo a mais
// ("não, o retorno é em 4 meses"), é uma correção e segue para a interpretação.
const YES_CORE = new Set(['sim', 's', 'ok', 'confirmo', 'confirma', 'confirme', 'confirmar', 'confirmado', 'salvar', 'salva', 'salve', 'gravar', 'grava', 'grave', 'registrar', 'registra', 'registre', 'finalizar', 'finaliza', 'finalize', 'isso', 'certo', 'correto', 'perfeito', 'beleza', 'positivo', 'claro', 'pode'])
const NO_CORE = new Set(['nao', 'n', 'cancela', 'cancele', 'cancelar', 'cancelado', 'descarta', 'descarte', 'descartar', 'esquece', 'esqueca', 'esquecer', 'desisto', 'desiste', 'desistir', 'apaga', 'apague', 'apagar', 'exclui', 'exclua', 'excluir'])
const FILLER = new Set(['pode', 'isso', 'mesmo', 'tudo', 'por', 'favor', 'obrigada', 'obrigado', 'ta', 'esta', 'certinho', 'deixa', 'deixar', 'ai', 'a', 'o', 'e', 'pra', 'para', 'agora', 'entao', 'ok', 'gostei', 'gosto', 'quero', 'mais', 'isso', 'esse', 'essa', 'ficha', 'registro', 'melhor', 'vamos', 'vou', 'errei', 'errado', 'erro', 'de', 'novo', 'comeco', 'comecar', 'do', 'da', 'ta', 'tá'])

const matchesIntent = (t: string, core: Set<string>) => {
  const words = t.split(' ').filter(Boolean)
  return words.length > 0 && words.length <= 6 && words.some((w) => core.has(w)) && words.every((w) => core.has(w) || FILLER.has(w))
}
const isYes = (t: string) => matchesIntent(t, YES_CORE) && !t.split(' ').some((w) => NO_CORE.has(w))
const isNo = (t: string) => matchesIntent(t, NO_CORE)

// ─── Nomes parecidos ─────────────────────────────────────────────────────────
function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]
    prev[0] = i
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1))
      diag = tmp
    }
  }
  return prev[b.length]
}

// Devolve a menor diferença relativa (0 = igual) entre o nome dito e o nome cadastrado.
function nameDistance(query: string, fullName: string): { score: number } {
  const words = fullName.split(' ').filter(Boolean)
  const variants = new Set<string>([words.join('')])
  if (words.length >= 2) {
    variants.add(words.slice(0, 2).join(''))
    variants.add(words[0] + words[words.length - 1])
  }
  const q = query.replace(/ /g, '')
  if (q.length < 4) return { score: 1 }
  let best = 1
  for (const v of variants) best = Math.min(best, levenshtein(q, v) / Math.max(q.length, v.length))
  return { score: best }
}

// ─── Registro ────────────────────────────────────────────────────────────────
export async function ficha(db: Db, person: Pessoa, text: string): Promise<string> {
  if (!person.odontograma) return 'Você não tem permissão para registrar no odontograma por aqui.'
  const { data: dentistRows, error: dentistError } = await db.from('professionals').select('id, name').order('name')
  if (dentistError) throw dentistError
  const dentists = dentistRows as Dentist[]

  // Rascunho em andamento (um por número, expira em 30 min).
  const cutoff = new Date(Date.now() - 30 * 60000).toISOString()
  await db.from('whatsapp_drafts').delete().eq('phone', person.phone).lt('updated_at', cutoff)
  const { data: draft, error: draftError } = await db.from('whatsapp_drafts').select('*').eq('phone', person.phone).maybeSingle()
  if (draftError) throw draftError

  const t = norm(text)
  const discard = async () => {
    await db.from('whatsapp_drafts').delete().eq('phone', person.phone)
    return 'Cancelado. Nada foi salvo.'
  }
  if (draft && isNo(t)) return await discard()

  const save = async (): Promise<string> => {
    const p = draft.payload as Payload
    // Tira o rascunho antes de gravar: um "sim" repetido não pode salvar duas vezes.
    const { data: claimed, error: claimError } = await db.from('whatsapp_drafts').delete().eq('phone', person.phone).select('phone')
    if (claimError) throw claimError
    if (!claimed?.length) return 'Essa ficha já foi registrada.'

    // Permanentes e decíduos ficam em registros separados, como na tela.
    const rows = p.items.flatMap((i) => {
      const groups = [i.teeth.filter((x) => !isDeciduous(x)), i.teeth.filter(isDeciduous)].filter((g) => g.length)
      return (groups.length ? groups : [[] as string[]]).map((teeth) => ({
        patient_id: p.patientId,
        professional_id: p.professionalId,
        tooth_numbers: teeth,
        tooth_faces: i.faces.length ? teeth.map((x) => `${x}:${i.faces.join(',')}`) : [],
        dentition: teeth.some(isDeciduous) ? 'decidua' : 'permanente',
        procedure_description: i.description,
        status: i.status,
        execution_date: p.date,
        next_appointment_date: p.nextDate ?? null,
        notes: p.notes || null,
      }))
    })
    const { error } = await db.from('odontogram_procedures').insert(rows)
    if (error) {
      await db.from('whatsapp_drafts').insert(draft) // devolve o rascunho para tentar de novo
      throw error
    }
    return `✅ Salvo no odontograma de *${p.patientName}*.`
  }
  if (draft?.state === 'confirmacao' && isYes(t)) return await save()

  if (!draft && (isYes(t) || isNo(t))) {
    return 'Não há nenhuma ficha aguardando confirmação (ela expira em 30 minutos). Mande o paciente e o que foi feito.'
  }

  // Guarda o rascunho mesmo incompleto, para a pessoa só complementar.
  const saveDraft = async (payload: Payload, state: 'pendente' | 'confirmacao', candidates: Candidate[] = []) => {
    const { error } = await db.from('whatsapp_drafts').upsert({
      phone: person.phone,
      state,
      payload,
      candidates,
      raw_input: draft ? `${draft.raw_input}\n---\n${text}` : text,
      updated_at: new Date().toISOString(),
    })
    if (error) throw error
  }

  // Paciente definido: pede o que falta ou mostra o resumo para confirmar.
  const finish = async (p: Payload): Promise<string> => {
    const ask = async (question: string) => {
      await saveDraft(p, 'pendente')
      return question
    }
    if (p.items.length === 0) return await ask(`Certo, paciente *${p.patientName}*. O que foi feito, e em qual dente?`)
    const wrong = p.items.flatMap((i) => i.teeth).filter((x) => !validTooth(x))
    if (wrong.length) return await ask(`O dente ${wrong.join(', ')} não existe na numeração. Qual é o número certo?`)
    if (!p.professionalId) return await ask(`Qual dentista atendeu?\n${dentists.map((d) => `• ${d.name}`).join('\n')}`)
    await saveDraft(p, 'confirmacao')
    return summary(p)
  }

  // Escolha entre pacientes sugeridos: número, ou "sim" quando há só um.
  const options = (draft?.candidates ?? []) as Candidate[]
  if (options.length > 0) {
    let chosen: Candidate | undefined
    if (/^\d+$/.test(t)) {
      chosen = options[parseInt(t) - 1]
      if (!chosen) return `Responda com um número de 1 a ${options.length}, ou *não* para cancelar.`
    } else if (options.length === 1 && isYes(t)) {
      chosen = options[0]
    }
    if (chosen) return await finish({ ...(draft.payload as Payload), patientId: chosen.id, patientName: chosen.name })
  }

  const prev = draft?.payload as Payload | undefined
  const result = await extract(text, prev ?? null, dentists)
  if (result.cancel) return await discard()
  if (result.confirm && draft?.state === 'confirmacao') return await save()
  const next = result.payload

  // Sem dentista dito, vale o do rascunho ou quem está falando (se for dentista).
  if (!next.professionalId) {
    const own = dentists.find((d) => d.id === (prev?.professionalId ?? person.professionalId))
    next.professionalId = own?.id
    next.professionalName = own?.name ?? ''
  }

  if (!next.patientName) {
    if (!draft && next.items.length === 0) return 'Não entendi. Diga o nome do paciente, o dente e o que foi feito.'
    await saveDraft(next, 'pendente')
    return 'Anotei. Qual é o nome do paciente?'
  }
  if (prev?.patientId && norm(prev.patientName) === norm(next.patientName)) {
    return await finish({ ...next, patientId: prev.patientId, patientName: prev.patientName })
  }

  const all = await pages(() => db.from('patients').select('id, full_name, birth_date')) as { id: string; full_name: string; birth_date: string | null }[]
  const toCandidate = (pt: typeof all[number]): Candidate => ({ id: pt.id, name: pt.full_name, birth: pt.birth_date ?? undefined })
  const lines = (list: Candidate[]) => list.map((c, i) => `${i + 1}) ${c.name}${c.birth ? ` (nasc. ${br(c.birth)})` : ''}`).join('\n')

  const q = norm(next.patientName)
  const tokens = q.split(' ').filter(Boolean)
  const byPrefix = all.filter((pt) => {
    const words = norm(pt.full_name).split(' ')
    return tokens.every((tk) => words.some((w) => w.startsWith(tk)))
  })
  const exact = byPrefix.filter((pt) => norm(pt.full_name) === q)
  const found = exact.length > 0 ? exact : byPrefix

  if (found.length === 1) return await finish({ ...next, patientId: found[0].id, patientName: found[0].full_name })
  if (found.length > 1) {
    const list = found.slice(0, 5).map(toCandidate)
    await saveDraft(next, 'pendente', list)
    return `Encontrei mais de um paciente:\n${lines(list)}\n\nResponda com o número, ou diga o nome completo.`
  }

  // Nenhum igual: nomes parecidos (erro de transcrição do áudio).
  const close = all
    .map((pt) => ({ pt, d: nameDistance(q, norm(pt.full_name)) }))
    .filter((x) => x.d.score <= 0.34)
    .sort((a, b) => a.d.score - b.d.score)
    .slice(0, 3)
    .map((x) => toCandidate(x.pt))
  await saveDraft(next, 'pendente', close)
  if (close.length === 0) return `Não encontrei nenhum paciente com o nome “${next.patientName}”. Diga o nome correto.`
  return `Não achei “${next.patientName}”. Você quis dizer:\n${lines(close)}\n\n${close.length === 1 ? 'Responda *sim* se for essa pessoa, ou diga o nome correto.' : 'Responda com o número, ou diga o nome correto.'}`
}
