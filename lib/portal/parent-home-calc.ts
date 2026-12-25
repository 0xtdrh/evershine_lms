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

export type KidStatusInput = {
  course: string | null
  waiting: { state: string } | null
  /** S2552: a seat is held until the first payment (the group is known) */
  held?: boolean
  pause: { state: string; started: boolean } | null
  due: number | null
  dueLate: boolean
  absentMonth: number
  homeworkOpen: number
  attendancePct: number | null
  /** 9/12: the Arabic follows the child (girl = feminine) */
  girl?: boolean
}
export type KidStatus = { tone: 'good' | 'warn' | 'bad' | 'info'; en: string; ar: string }

/** S605 (9/12): ONE plain sentence on top of the child's card — the most important thing first, «all good» when nothing. */
export function kidStatus(k: KidStatusInput): KidStatus {
  const g = (boy: string, her: string) => (k.girl ? her : boy)
  if (k.pause?.started && (k.pause.state === 'FROZEN' || k.pause.state === 'STOPPED'))
    return k.pause.state === 'FROZEN' ? { tone: 'info', en: 'Frozen for now', ar: g('متجمّد دلوقتي', 'متجمّدة دلوقتي') } : { tone: 'info', en: 'Stopped', ar: g('موقّف', 'موقّفة') }
  if (k.due && k.due > 0 && k.dueLate) return { tone: 'bad', en: `${k.due} EGP overdue`, ar: `${g('عليه', 'عليها')} ${k.due} ج.م متأخرة` }
  if (k.absentMonth >= 2) return { tone: 'warn', en: `Absent ${k.absentMonth} times this month`, ar: k.absentMonth === 2 ? `${g('غاب', 'غابت')} مرتين الشهر ده` : `${g('غاب', 'غابت')} ${k.absentMonth} مرات الشهر ده` }
  if (k.homeworkOpen > 0) return { tone: 'warn', en: k.homeworkOpen === 1 ? '1 homework to do' : `${k.homeworkOpen} homework to do`, ar: k.homeworkOpen === 1 ? `${g('عليه', 'عليها')} واجب` : k.homeworkOpen === 2 ? `${g('عليه', 'عليها')} واجبين` : `${g('عليه', 'عليها')} ${k.homeworkOpen} واجبات` }
  if (!k.course && k.held) return { tone: 'warn', en: 'Seat held — pay to confirm it', ar: g('مكانه محجوز — ادفع علشان يتأكد', 'مكانها محجوز — ادفع علشان يتأكد') }
  if (!k.course) return k.waiting ? { tone: 'info', en: 'Waiting for the group to start', ar: g('مستني الجروب يبدأ', 'مستنية الجروب يبدأ') } : { tone: 'info', en: 'Not in a group now', ar: 'مش في جروب دلوقتي' }
  return { tone: 'good', en: 'All good', ar: 'كله تمام' }
}

/** S609 (9/12): one small tip — compared with the child only (never other children, never a level word). */
export function helpTip(k: { attendancePct: number | null; homeworkOpen: number; absentMonth: number; girl?: boolean }): { en: string; ar: string } | null {
  const g = (boy: string, her: string) => (k.girl ? her : boy)
  if (k.absentMonth >= 2 || (k.attendancePct != null && k.attendancePct < 75)) return { en: 'What helps: coming to every session', ar: g('يساعده: يحضر كل الحصص', 'يساعدها: تحضر كل الحصص') }
  if (k.homeworkOpen > 0) return { en: 'What helps: doing the homework before the session', ar: g('يساعده: يحل الواجب قبل الحصة', 'يساعدها: تحل الواجب قبل الحصة') }
  return null
}

/** S619: old tab names (links in messages, the guide, older pages) → the three new tabs. */
export function childTab(t: string | null | undefined): 'sessions' | 'level' | 'profile' {
  if (!t) return 'sessions'
  if (['level', 'results', 'reports', 'homework', 'monitoring'].includes(t)) return 'level'
  if (['profile', 'card', 'id-card', 'school'].includes(t)) return 'profile'
  return 'sessions'
}
