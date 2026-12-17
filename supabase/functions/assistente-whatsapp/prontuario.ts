// Consultas ao prontuário do paciente (só leitura): cadastro, histórico de consultas, plano de tratamento,
// atendimentos lançados, anamnese e financeiro do paciente. Valores em dinheiro só para quem tem acesso ao financeiro.

// deno-lint-ignore-file no-explicit-any
import { br, dayOf } from './comum.ts'
import type { Pessoa } from './ficha.ts'

type Db = any

const STATUS: Record<string, string> = {
  agendado: 'não confirmado', confirmado: 'confirmado', realizado: 'realizado',
  falta: 'faltou', cancelado: 'cancelado', sugerido: 'a remarcar',
}

const PLAN_STATUS: Record<string, string> = { em_andamento: 'em andamento', concluido: 'concluído' }

const ID = /^[0-9a-f-]{36}$/i
const BAD_ID = { erro: 'use o id devolvido por buscar_paciente' }

function check<T>(result: { data: T; error: unknown }): T {
  if (result.error) throw result.error
  return result.data
}

const idInput = { type: 'object', properties: { paciente_id: { type: 'string', description: 'id devolvido por buscar_paciente' } }, required: ['paciente_id'] }

export const PRONTUARIO_TOOLS = [
  {
    name: 'ficha_paciente',
    description: 'Cadastro completo do paciente: contato, CPF, endereço, profissão, responsável, origem, observações, e quantos itens há em cada parte do prontuário.',
    input_schema: idInput,
  },
  {
    name: 'historico_consultas',
    description: 'Todas as consultas do paciente na agenda (passadas e futuras, com situação, dentista, duração e observação).',
    input_schema: idInput,
  },
  {
    name: 'ver_plano_tratamento',
    description: 'Planos de tratamento (orçamentos) do paciente: cada plano com seus itens (procedimento, dentes, quantidade), situação e observações. É diferente do odontograma.',
    input_schema: idInput,
  },
  {
    name: 'ver_atendimentos',
    description: 'Atendimentos e procedimentos lançados no prontuário do paciente, com data, dentista, observações e retorno marcado.',
    input_schema: idInput,
  },
  {
    name: 'ver_anamnese',
    description: 'Ficha de anamnese (saúde) mais recente que o paciente respondeu: perguntas e respostas.',
    input_schema: idInput,
  },
]

export const PRONTUARIO_FINANCE_TOOL = {
  name: 'financeiro_paciente',
  description: 'Financeiro de um paciente: valores dos atendimentos, pagamentos recebidos e parcelas (pagas, a vencer e vencidas).',
  input_schema: idInput,
}

export async function runProntuarioTool(db: Db, name: string, input: any, person: Pessoa): Promise<unknown | undefined> {
  const id = String(input?.paciente_id ?? '')
  switch (name) {
    case 'ficha_paciente': return ID.test(id) ? await patientCard(db, id) : BAD_ID
    case 'historico_consultas': return ID.test(id) ? await appointments(db, id) : BAD_ID
    case 'ver_plano_tratamento': return ID.test(id) ? await plans(db, id, person.financeiro) : BAD_ID
    case 'ver_atendimentos': return ID.test(id) ? await sessions(db, id, person.financeiro) : BAD_ID
    case 'ver_anamnese': return ID.test(id) ? await anamnesis(db, id) : BAD_ID
    case 'financeiro_paciente': return !person.financeiro ? { erro: 'sem permissão para isso' } : ID.test(id) ? await patientFinance(db, id) : BAD_ID
  }
  return undefined
}

const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== ''))

async function patientCard(db: Db, id: string) {
  const p = check(await db.from('patients').select('*').eq('id', id).maybeSingle()) as any
  if (!p) return { erro: 'paciente não encontrado' }
  const count = async (table: string) => {
    const { count: n } = await db.from(table).select('id', { count: 'exact', head: true }).eq('patient_id', id)
    return n ?? 0
  }
  const [consultas, odontograma, planos, atendimentos, fotos, anamneses] = await Promise.all([
    db.from('appointments').select('id', { count: 'exact', head: true }).eq('patient_id', id).is('deleted_at', null).then((r: any) => r.count ?? 0),
    count('odontogram_procedures'), count('treatment_plans'), count('sessions'), count('patient_photos'),
    db.from('anamnese_responses').select('id', { count: 'exact', head: true }).eq('patient_id', id).eq('status', 'completed').then((r: any) => r.count ?? 0),
  ])
  return clean({
    nome: p.full_name, apelido: p.nickname, telefone: p.phone, email: p.email,
    nascimento: p.birth_date ? br(p.birth_date) : null, sexo: p.gender, cpf: p.cpf, rg: p.rg,
    estado_civil: p.marital_status, escolaridade: p.education, profissao: p.profession, endereco: p.address,
    responsavel: p.responsible, cpf_responsavel: p.responsible_cpf, origem: p.origin, observacoes: p.notes,
    cadastrado_em: p.created_at ? br(dayOf(p.created_at)) : null,
    no_prontuario: { consultas, procedimentos_no_odontograma: odontograma, planos_de_tratamento: planos, atendimentos_lancados: atendimentos, fotos, anamneses_respondidas: anamneses },
  })
}

async function appointments(db: Db, id: string) {
  const rows = check(await db.from('appointments')
    .select('date, time, status, origin, notes, duration, professionals(name)')
    .eq('patient_id', id).is('deleted_at', null)
    .order('date', { ascending: false }).limit(100)) as any[]
  return {
    consultas: rows.map((a) => clean({
      data: br(dayOf(a.date)), hora: a.time, minutos: (a.duration || 1) * 30,
      dentista: a.professionals?.name, situacao: STATUS[a.status] ?? a.status, origem: a.origin, observacao: a.notes,
    })),
  }
}

async function plans(db: Db, id: string, withMoney: boolean) {
  const rows = check(await db.from('treatment_plans')
    .select('id, title, status, advance_value, notes, created_at, professionals(name), treatment_plan_items(description, teeth, quantity, unit_value, sequence)')
    .eq('patient_id', id).order('created_at', { ascending: false })) as any[]
  return {
    planos: rows.map((pl) => {
      const items = [...(pl.treatment_plan_items ?? [])].sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
      const total = items.reduce((s, i) => s + Number(i.unit_value ?? 0) * Number(i.quantity ?? 1), 0)
      return clean({
        titulo: pl.title, situacao: PLAN_STATUS[pl.status] ?? pl.status, criado_em: br(dayOf(pl.created_at)),
        dentista: pl.professionals?.name, observacoes: pl.notes,
        itens: items.map((i) => clean({
          procedimento: i.description, dentes: i.teeth, quantidade: i.quantity,
          valor_unitario: withMoney ? Number(i.unit_value ?? 0) : undefined,
        })),
        total: withMoney ? total : undefined,
        entrada: withMoney && pl.advance_value ? Number(pl.advance_value) : undefined,
      })
    }),
    aviso: withMoney ? undefined : 'os valores não são mostrados para esta pessoa',
  }
}

async function sessions(db: Db, id: string, withMoney: boolean) {
  const rows = check(await db.from('sessions')
    .select('date, type, status, notes, amount, payment_status, next_appointment, professionals(name)')
    .eq('patient_id', id).order('date', { ascending: false }).limit(100)) as any[]
  return {
    atendimentos: rows.map((s) => clean({
      data: br(dayOf(s.date)), procedimento: s.type, dentista: s.professionals?.name, observacao: s.notes,
      retorno: s.next_appointment ? br(dayOf(s.next_appointment)) : null,
      valor: withMoney ? Number(s.amount ?? 0) : undefined,
      pagamento: withMoney ? (s.payment_status === 'pago' ? 'pago' : 'em aberto') : undefined,
    })),
    aviso: withMoney ? undefined : 'os valores não são mostrados para esta pessoa',
  }
}

async function anamnesis(db: Db, id: string) {
  const [response] = check(await db.from('anamnese_responses')
    .select('id, completed_at').eq('patient_id', id).eq('status', 'completed')
    .order('completed_at', { ascending: false }).limit(1)) as any[]
  if (!response) return { aviso: 'o paciente não tem anamnese respondida' }
  const answers = check(await db.from('anamnese_answers')
    .select('question_text, question_type, question_sequence, answer_bool, answer_text')
    .eq('response_id', response.id).order('question_sequence')) as any[]
  return {
    respondida_em: response.completed_at ? br(dayOf(response.completed_at)) : null,
    respostas: answers.map((a) => ({
      pergunta: a.question_text,
      resposta: a.answer_bool === true ? `sim${a.answer_text ? `: ${a.answer_text}` : ''}` : a.answer_bool === false ? `não${a.answer_text ? `: ${a.answer_text}` : ''}` : (a.answer_text || null),
    })),
  }
}

async function patientFinance(db: Db, id: string) {
  const [sess, trans, inst] = await Promise.all([
    db.from('sessions').select('date, type, amount, payment_status, payment_method').eq('patient_id', id).order('date', { ascending: false }).limit(100),
    db.from('transactions').select('date, description, amount, type, payment_method').eq('patient_id', id).order('date', { ascending: false }).limit(100),
    db.from('installments').select('installment_number, total_installments, amount, predicted_date, paid, paid_date, sessions!inner(patient_id)').eq('sessions.patient_id', id).order('predicted_date'),
  ])
  const sessions = check(sess) as any[]
  const transactions = check(trans) as any[]
  const installments = check(inst) as any[]
  const open = sessions.filter((s) => s.payment_status !== 'pago')
  return {
    atendimentos: sessions.map((s) => clean({ data: br(dayOf(s.date)), procedimento: s.type, valor: Number(s.amount ?? 0), pagamento: s.payment_status === 'pago' ? 'pago' : 'em aberto', forma: s.payment_method })),
    em_aberto_total: open.reduce((n, s) => n + Number(s.amount ?? 0), 0),
    movimentos: transactions.map((t) => clean({ data: br(dayOf(t.date)), descricao: t.description, valor: Number(t.amount ?? 0), tipo: t.type, forma: t.payment_method })),
    parcelas: installments.map((p) => clean({
      parcela: `${p.installment_number}/${p.total_installments}`, valor: Number(p.amount ?? 0), vencimento: br(dayOf(p.predicted_date)),
      situacao: p.paid ? `paga${p.paid_date ? ` em ${br(dayOf(p.paid_date))}` : ''}` : 'em aberto',
    })),
  }
}
