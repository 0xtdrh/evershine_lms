import { cairoToday } from '../dates/cairo'
/** Parent home — pure parts (tests/parent-home.test.ts). */

export type Need =
  | { kind: 'INVOICE'; id: string; studentId: string; child: string; amount: number; dueDate: string; late: boolean; daysLeft: number }
  | { kind: 'RENEWAL'; id: string; studentId: string; child: string; early: boolean }
  | { kind: 'RATING' | 'SURVEY'; id: string; studentId: string; child: string; count: number }
  | { kind: 'ANNOUNCEMENT'; id: string; studentId: null; child: string; title: string; titleAr: string | null }
  /** S585: two or more invoices shown → one row «pay them all» (the family sheet) */
  | { kind: 'PAY_ALL'; id: 'pay-all'; studentId: null; child: string; amount: number; late: boolean; daysLeft: number; parts: { child: string; amount: number }[] }

const DAY = 86_400_000

/** An unpaid invoice is shown when it is late or due within 7 days (Cairo days); money is rounded to the pound. */
export function invoiceNeed(inv: { id: string; studentId: string; total: number; paid: number; dueDate: Date }, today: string, child: string): Need | null {
  const left = Math.round((inv.total - inv.paid) * 100) / 100
  if (!(left > 0)) return null
  const due = cairoToday(inv.dueDate) // Cairo day of the due date (summer time included)
  const daysLeft = Math.round((Date.parse(`${due}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY)
  if (daysLeft > 7) return null
  return { kind: 'INVOICE', id: inv.id, studentId: inv.studentId, child, amount: left, dueDate: due, late: daysLeft < 0, daysLeft }
}

/** S601 (owner 9/12): late money → money → continuing next month? → ratings → surveys → the rest (announcements).
 *  (Group rules to accept are a gate before the home; absence excuses wait for piece 3.) */
const RANK: Record<Need['kind'], number> = { PAY_ALL: 0, INVOICE: 0, RENEWAL: 1, RATING: 2, SURVEY: 3, ANNOUNCEMENT: 4 }

/** Late money first, then by kind, then the closest due date. */
export function orderNeeds(needs: Need[]): Need[] {
  return [...needs].sort((a, b) => {
    const la = (a.kind === 'INVOICE' || a.kind === 'PAY_ALL') && a.late ? -1 : 0
    const lb = (b.kind === 'INVOICE' || b.kind === 'PAY_ALL') && b.late ? -1 : 0
    if (la !== lb) return la - lb
    if (RANK[a.kind] !== RANK[b.kind]) return RANK[a.kind] - RANK[b.kind]
    if (a.kind === 'INVOICE' && b.kind === 'INVOICE') return a.daysLeft - b.daysLeft
    return 0
  })
}

/** Attendance % like everywhere else: present + late count, an excused absence counts as absent (owner rule). */
export function attendancePercent(rows: { status: string; count: number }[]): number | null {
  const total = rows.reduce((n, r) => n + r.count, 0)
  if (!total) return null
  const came = rows.filter((r) => r.status === 'PRESENT' || r.status === 'LATE').reduce((n, r) => n + r.count, 0)
  return Math.round((came / total) * 100)
}

const round = (n: number) => Math.round(n * 100) / 100

/** S585: two or more invoices → ONE row with the total and each child's part (same place as the first invoice). */
export function foldInvoices(needs: Need[]): Need[] {
  const inv = needs.filter((n): n is Extract<Need, { kind: 'INVOICE' }> => n.kind === 'INVOICE')
  if (inv.length < 2) return needs
  const parts = new Map<string, number>()
  for (const i of inv) parts.set(i.child, round((parts.get(i.child) ?? 0) + i.amount))
  const all: Need = {
    kind: 'PAY_ALL', id: 'pay-all', studentId: null, child: '',
    amount: round(inv.reduce((n, i) => n + i.amount, 0)), late: inv.some((i) => i.late),
    daysLeft: Math.min(...inv.map((i) => i.daysLeft)), parts: [...parts].map(([child, amount]) => ({ child, amount })),
  }
  const at = needs.indexOf(inv[0])
  const rest = needs.filter((n) => n.kind !== 'INVOICE')
  rest.splice(Math.min(at, rest.length), 0, all)
  return rest
}

/** S588: the child with something waiting or a session today first, then the soonest next session; no session last. */
export function orderKids<K extends { needs: number; next: { date: string; time: string } | null }>(kids: K[], today: string): K[] {
  const urgent = (k: K) => (k.needs > 0 || k.next?.date === today ? 0 : 1)
  const when = (k: K) => (k.next ? `${k.next.date} ${k.next.time}` : '9999')
  return kids.map((k, i) => ({ k, i })).sort((a, b) => urgent(a.k) - urgent(b.k) || when(a.k).localeCompare(when(b.k)) || a.i - b.i).map((x) => x.k)
}
