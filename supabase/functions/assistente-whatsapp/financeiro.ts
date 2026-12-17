// Resumo financeiro de um período, com as mesmas contas da tela Financeiro:
// recebido = entradas; saídas à parte; a receber = parcelas de sessões ainda não pagas.

// deno-lint-ignore-file no-explicit-any
type Db = any

const dayOf = (timestamp: string) => new Date(Date.parse(timestamp) - 3 * 3600 * 1000).toISOString().slice(0, 10)
const br = (iso: string) => iso.split('-').reverse().join('/')
const money = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const MAX_LINES = 60

// Em páginas: o banco devolve no máximo 1000 linhas por vez.
async function pages(query: () => any): Promise<any[]> {
  const all: any[] = []
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await query().order('id').range(from, from + 999)
    if (error) throw error
    all.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return all
}

// Caixa diária da tela Financeiro: as entradas de cada dia, com cliente, serviço, profissional e forma.
function dailyCash(income: any[]) {
  const days = new Map<string, any[]>()
  for (const r of [...income].sort((a, b) => Date.parse(a.date) - Date.parse(b.date))) {
    const day = br(dayOf(r.date))
    days.set(day, [...(days.get(day) ?? []), r])
  }
  const detailed = income.length <= MAX_LINES
  return [...days].map(([dia, rows]) => ({
    dia,
    total: total(rows),
    entradas: detailed
      ? rows.map((r) => [
        r.patients?.full_name ?? r.sessions?.patients?.full_name ?? 'Sistema',
        r.sessions?.type || r.description,
        r.professionals?.name ?? r.sessions?.professionals?.name,
        money(Number(r.amount)),
        r.payment_method ? `${r.payment_method}${r.installment_count > 1 ? ` ${r.installment_count}x` : ''}` : null,
      ].filter(Boolean).join(' · '))
      : `${rows.length} entradas (peça um período menor para ver uma a uma)`,
  }))
}

function totals(rows: any[], key: (row: any) => string): Record<string, string> {
  const sum = new Map<string, number>()
  for (const r of rows) sum.set(key(r), (sum.get(key(r)) ?? 0) + Number(r.amount))
  return Object.fromEntries([...sum].sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, money(v)]))
}

const total = (rows: any[]) => money(rows.reduce((s, r) => s + Number(r.amount), 0))

export async function finance(db: Db, input: { inicio?: string; fim?: string }) {
  const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  if (!isDay(input.inicio) || !isDay(input.fim)) return { erro: 'datas inválidas' }
  const start = Date.parse(`${input.inicio}T00:00:00-03:00`)
  const end = Date.parse(`${input.fim}T23:59:59-03:00`)
  if (!(end >= start) || end - start > 367 * 86400000) return { erro: 'use um intervalo de até um ano' }
  const from = new Date(start).toISOString()
  const to = new Date(end).toISOString()

  const month = input.inicio.slice(0, 7)
  const [rows, open, goal] = await Promise.all([
    pages(() => db.from('transactions')
      .select('id, type, amount, date, description, payment_method, installment_count, patients(full_name), professionals(name), sessions(type, patients(full_name), professionals(name))')
      .gte('date', from).lte('date', to)),
    pages(() => db.from('installments')
      .select('id, amount, predicted_date, sessions(patients(full_name))')
      .eq('paid', false).not('session_id', 'is', null).lte('predicted_date', to)),
    db.from('clinic_settings').select('value').eq('key', `meta_mensal_${month}`).maybeSingle(),
  ])

  const income = rows.filter((r) => r.type === 'entrada')
  const expenses = rows.filter((r) => r.type === 'saida')
  const today = dayOf(new Date().toISOString())
  const due = open.filter((p) => Date.parse(p.predicted_date) >= start)
  const overdue = open.filter((p) => dayOf(p.predicted_date) < today)
  const installment = (p: any) => `${br(dayOf(p.predicted_date))} ${p.sessions?.patients?.full_name ?? '—'}: ${money(Number(p.amount))}`

  return {
    periodo: `${br(input.inicio)} a ${br(input.fim)}`,
    recebido: total(income),
    saidas: total(expenses),
    recebido_por_profissional: totals(income, (r) => r.professionals?.name ?? r.sessions?.professionals?.name ?? 'sem profissional'),
    recebido_por_forma: totals(income, (r) => r.payment_method ?? 'não informada'),
    caixa_diaria: dailyCash(income),
    lista_de_saidas: expenses.slice(0, MAX_LINES).map((r) => [br(dayOf(r.date)), r.description, r.professionals?.name, money(Number(r.amount))].filter(Boolean).join(' · ')),
    // A meta é mensal: só faz sentido quando o período fica dentro de um mês.
    meta_do_mes: input.fim.startsWith(month) && Number(goal.data?.value) > 0 ? money(Number(goal.data.value)) : undefined,
    parcelas_a_receber_no_periodo: { total: total(due), quantidade: due.length, itens: due.slice(0, 20).map(installment) },
    parcelas_vencidas: { total: total(overdue), quantidade: overdue.length, itens: overdue.slice(0, 20).map(installment) },
  }
}
