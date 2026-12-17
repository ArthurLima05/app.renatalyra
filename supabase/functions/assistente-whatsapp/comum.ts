// Utilidades usadas pelas partes do assistente.

export const norm = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()

export const nowRecife = () => new Date(Date.now() - 3 * 3600 * 1000)
export const todayRecife = () => nowRecife().toISOString().slice(0, 10)
export const dayOf = (timestamp: string) => new Date(Date.parse(timestamp) - 3 * 3600 * 1000).toISOString().slice(0, 10)
export const br = (iso: string) => iso.split('-').reverse().join('/')
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)

// Reduz o número a uma chave comparável: sem DDI do Brasil e sem o 9º dígito.
export function phoneKey(raw: string): string {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('55') && d.length > 11) d = d.slice(2)
  if (d.length === 11 && d[2] === '9') d = d.slice(0, 2) + d.slice(3)
  return d
}

// Em páginas: o banco devolve no máximo 1000 linhas por vez.
// deno-lint-ignore no-explicit-any
export async function pages(query: () => any): Promise<any[]> {
  // deno-lint-ignore no-explicit-any
  const all: any[] = []
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await query().order('id').range(from, from + 999)
    if (error) throw error
    all.push(...(data ?? []))
    if ((data ?? []).length < 1000) break
  }
  return all
}
