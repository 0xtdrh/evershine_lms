/**
 * S321 (screens batch 1): ONE colour per meaning everywhere — green done / paid / active, amber waiting / part, red late /
 * refused, grey cancelled / ended, blue new / coming. `statusTone` maps the system's status words to a tone.
 */
export type Tone = 'good' | 'wait' | 'bad' | 'off' | 'new' | 'neutral'

export const TONES: Record<Tone, { pill: string; box: string; label: string; value: string }> = {
  good: { pill: 'bg-emerald-50 text-emerald-700 border-emerald-200', box: 'bg-emerald-50 border-emerald-200', label: 'text-emerald-700', value: 'text-emerald-800' },
  wait: { pill: 'bg-amber-50 text-amber-700 border-amber-200', box: 'bg-amber-50 border-amber-200', label: 'text-amber-700', value: 'text-amber-800' },
  bad: { pill: 'bg-rose-50 text-rose-700 border-rose-200', box: 'bg-rose-50 border-rose-200', label: 'text-rose-700', value: 'text-rose-800' },
  off: { pill: 'bg-slate-100 text-slate-600 border-slate-200', box: 'bg-slate-50 border-slate-200', label: 'text-slate-500', value: 'text-slate-600' },
  new: { pill: 'bg-sky-50 text-sky-700 border-sky-200', box: 'bg-sky-50 border-sky-200', label: 'text-sky-700', value: 'text-sky-800' },
  neutral: { pill: 'bg-slate-50 text-slate-700 border-slate-200', box: 'bg-white border-slate-200', label: 'text-slate-500', value: 'text-slate-900' },
}

const MAP: Record<string, Tone> = {
  PAID: 'good', ACTIVE: 'good', DONE: 'good', APPROVED: 'good', COMPLETED: 'good', CONFIRMED: 'good', PRESENT: 'good', RESOLVED: 'good',
  PENDING: 'wait', PARTIAL: 'wait', PARTIALLY_PAID: 'wait', WAITING: 'wait', ON_LEAVE: 'wait', TODO: 'wait', DOING: 'wait', ISSUED: 'wait', REVIEW: 'wait', HOLD: 'wait', IN_PROGRESS: 'wait', LATE: 'wait', AWAITING_PAYMENT: 'wait',
  OVERDUE: 'bad', UNPAID: 'bad', SUSPENDED: 'bad', REJECTED: 'bad', FAILED: 'bad', ABSENT: 'bad', EXPIRED: 'bad',
  CANCELLED: 'off', WITHDRAWN: 'off', INACTIVE: 'off', CLOSED: 'off', ARCHIVED: 'off', EXCUSED: 'off', GRADUATED: 'off',
  NEW: 'new', UPCOMING: 'new', SCHEDULED: 'new', DRAFT: 'new',
}

export function statusTone(status: string | null | undefined): Tone {
  return MAP[String(status ?? '').toUpperCase()] ?? 'neutral'
}

export function StatusPill({ status, tone, children }: { status?: string | null; tone?: Tone; children: React.ReactNode }) {
  const t = TONES[tone ?? statusTone(status)]
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${t.pill}`}>{children}</span>
}
