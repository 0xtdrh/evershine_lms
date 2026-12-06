import { cairoToday } from '../dates/cairo'
/** Parent home — pure parts (tests/parent-home.test.ts). */

export type Need =
  | { kind: 'INVOICE'; id: string; studentId: string; child: string; amount: number; dueDate: string; late: boolean; daysLeft: number }
  | { kind: 'RENEWAL'; id: string; studentId: string; child: string; early: boolean }
  | { kind: 'RATING' | 'SURVEY'; id: string; studentId: string; child: string; count: number }
  | { kind: 'ANNOUNCEMENT'; id: string; studentId: null; child: string; title: string; titleAr: string | null }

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

const RANK: Record<Need['kind'], number> = { INVOICE: 0, RENEWAL: 1, ANNOUNCEMENT: 2, SURVEY: 3, RATING: 4 }

/** Late money first, then by kind, then the closest due date. */
export function orderNeeds(needs: Need[]): Need[] {
  return [...needs].sort((a, b) => {
    const la = a.kind === 'INVOICE' && a.late ? -1 : 0
    const lb = b.kind === 'INVOICE' && b.late ? -1 : 0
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
