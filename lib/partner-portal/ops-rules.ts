/**
 * Partners B2-b — the day-to-day between us and a partner body (pure rules, tests/partner-ops.test.ts):
 * «this session cannot be held» (S509), the body's days off (S522), place problems (S796), the instructor's arrival by the
 * QR in the hall (S795), «the session happened» (S497) and the money a body collects from families while it is the collector.
 */

export interface OpsSettings {
  /** sessions a body may cancel in one calendar month before staff must decide each one */
  cancelPerMonth: number
  /** less notice than this = «urgent» (staff are told as urgent) */
  noticeHours: number
  /** how early / late around the session an arrival scan belongs to it */
  arrivalWindowMinutes: number
}
export const DEFAULT_OPS: OpsSettings = { cancelPerMonth: 2, noticeHours: 24, arrivalWindowMinutes: 90 }
const whole = (v: unknown, min: number, max: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= min && n <= max ? n : fallback }
export function cleanOps(raw: unknown): OpsSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return { cancelPerMonth: whole(o.cancelPerMonth, 0, 10, DEFAULT_OPS.cancelPerMonth), noticeHours: whole(o.noticeHours, 1, 168, DEFAULT_OPS.noticeHours), arrivalWindowMinutes: whole(o.arrivalWindowMinutes, 15, 240, DEFAULT_OPS.arrivalWindowMinutes) }
}

export const REQUEST_KINDS = ['CANCEL', 'DAYS_OFF', 'ISSUE'] as const
export type RequestKind = (typeof REQUEST_KINDS)[number]
export const REQUEST_STATES = ['OPEN', 'APPROVED', 'REFUSED', 'DONE'] as const
export type RequestState = (typeof REQUEST_STATES)[number]
export const STATE_LABELS: Record<RequestState, { en: string; ar: string }> = {
  OPEN: { en: 'Waiting', ar: 'مستني' }, APPROVED: { en: 'Approved', ar: 'اتوافق عليه' }, REFUSED: { en: 'Refused', ar: 'اترفض' }, DONE: { en: 'Solved', ar: 'اتحلّت' },
}
export const ISSUE_TOPICS = ['PROJECTOR', 'AC', 'INTERNET', 'ROOM_CLOSED', 'KIT', 'CURRICULUM', 'OTHER'] as const
export type IssueTopic = (typeof ISSUE_TOPICS)[number]
export const TOPIC_LABELS: Record<IssueTopic, { en: string; ar: string }> = {
  PROJECTOR: { en: 'Projector / screen', ar: 'البروجيكتور / الشاشة' }, AC: { en: 'Air conditioning', ar: 'التكييف' }, INTERNET: { en: 'Internet', ar: 'النت' },
  ROOM_CLOSED: { en: 'The room is closed / busy', ar: 'القاعة مقفولة / مشغولة' }, KIT: { en: 'Kits / devices', ar: 'العُدّة / الأجهزة' }, CURRICULUM: { en: 'Curriculum / lesson', ar: 'المنهج / الدرس' }, OTHER: { en: 'Something else', ar: 'حاجة تانية' },
}
/** What the PLACE answers for (told by our instructor) and what WE answer for (told by a body that teaches our curriculum). */
export const topicsFor = (side: 'STAFF' | 'PARTNER'): IssueTopic[] => (side === 'STAFF' ? ['PROJECTOR', 'AC', 'INTERNET', 'ROOM_CLOSED', 'KIT', 'OTHER'] : ['CURRICULUM', 'KIT', 'OTHER'])
export const isTopic = (v: unknown): v is IssueTopic => (ISSUE_TOPICS as readonly string[]).includes(v as string)

const DAY = 86_400_000
export const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`))
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY)

/** Hours from now (Cairo wall clock «YYYY-MM-DD», «HH:MM») to the session. */
export function hoursUntil(today: string, nowTime: string, day: string, time: string): number {
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
  return (daysBetween(today, day) * 1440 + mins(time) - mins(nowTime)) / 60
}

export type CancelRule = 'ASK' | 'DIRECT' | 'CLOSED'
export interface CancelAsk { rule: CancelRule; today: string; nowTime: string; day: unknown; sessionTime: string | null; alreadyOff: boolean; recorded: boolean; openSame: boolean; approvedThisMonth: number; text: string }
export type CancelVerdict = { ok: false; message: string } | { ok: true; urgent: boolean; overLimit: boolean; direct: boolean }
/**
 * «This session cannot be held». A body with the DIRECT rule cancels at once — but only inside its monthly number and
 * with enough notice; otherwise the request waits for us like everybody's.
 */
export function cancelVerdict(a: CancelAsk, s: OpsSettings): CancelVerdict {
  const no = (message: string): CancelVerdict => ({ ok: false, message })
  if (a.rule === 'CLOSED') return no('Session changes are agreed with TechNova directly · تغيير الحصص بيتفق عليه مع TechNova مباشرة')
  if (!isDay(a.day)) return no('Choose the day · اختار اليوم')
  if (a.day < a.today) return no('That day has passed · اليوم ده عدّى')
  if (daysBetween(a.today, a.day) > 60) return no('Too far ahead (60 days at most) · بعيد أوي (60 يوم بالكتير)')
  if (!a.sessionTime) return no('The group has no session on that day · الجروب مالوش حصة في اليوم ده')
  if (a.recorded) return no('That session was already held · الحصة دي اتعملت خلاص')
  if (a.alreadyOff) return no('That session is already cancelled · الحصة دي ملغية بالفعل')
  if (a.openSame) return no('You already asked about that session · بعتّ طلب عن الحصة دي قبل كده')
  if (a.text.trim().length < 5) return no('Write the reason · اكتب السبب')
  const left = hoursUntil(a.today, a.nowTime, a.day, a.sessionTime)
  if (left <= 0) return no('The session has started · الحصة بدأت')
  const urgent = left < s.noticeHours
  const overLimit = a.approvedThisMonth >= s.cancelPerMonth
  return { ok: true, urgent, overLimit, direct: a.rule === 'DIRECT' && !urgent && !overLimit }
}

/** The body's own days off (its holidays, exams): each day becomes a day off at its places once we approve. */
export function daysOffProblem(today: string, from: unknown, to: unknown, name: string): string | null {
  if (!isDay(from) || !isDay(to)) return 'Choose the days · اختار الأيام'
  if (to < from) return 'The last day is before the first · آخر يوم قبل أول يوم'
  if (from < today) return 'Those days have passed · الأيام دي عدّت'
  if (daysBetween(from, to) > 30) return '31 days at most in one request · 31 يوم بالكتير في الطلب'
  if (daysBetween(today, from) > 365) return 'Too far ahead · بعيد أوي'
  if (name.trim().length < 3) return 'Write what the days are (exams, mid-year break…) · اكتب الأيام دي إيه (امتحانات، إجازة نص السنة…)'
  return null
}
export function daysIn(from: string, to: string): string[] {
  const out: string[] = []
  for (let t = Date.parse(`${from}T00:00:00Z`); t <= Date.parse(`${to}T00:00:00Z`) && out.length < 62; t += DAY) out.push(new Date(t).toISOString().slice(0, 10))
  return out
}

export function issueProblem(side: 'STAFF' | 'PARTNER', topic: unknown, text: string): string | null {
  if (!isTopic(topic) || !topicsFor(side).includes(topic)) return 'Choose what the problem is · اختار المشكلة إيه'
  if (text.trim().length < 5) return 'Describe it in a line · اوصفها في سطر'
  return null
}

// ── arrival by the QR in the hall (S795) ─────────────────────────────────────
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))
/** Of the instructor's sessions at this place today, the one this scan belongs to (nearest start inside the window). */
export function sessionForScan<T extends { time: string }>(sessions: T[], nowTime: string, s: OpsSettings): T | null {
  const near = sessions.map((x) => ({ x, d: Math.abs(minutes(x.time) - minutes(nowTime)) })).filter((r) => r.d <= s.arrivalWindowMinutes).sort((a, b) => a.d - b.d)
  return near[0]?.x ?? null
}
/** Minutes before (+) / after (−) the start. */
export const arrivalMargin = (sessionTime: string, scanTime: string) => minutes(sessionTime) - minutes(scanTime)
export type ArrivalFlag = 'ON_TIME' | 'LATE' | 'NO_SCAN'
/** A held session with no scan still counts (owner 11/12) — it is only flagged. */
export const arrivalFlag = (sessionTime: string, scanTime: string | null): ArrivalFlag => (!scanTime ? 'NO_SCAN' : arrivalMargin(sessionTime, scanTime) >= 0 ? 'ON_TIME' : 'LATE')

// ── money a body collects from families (while the deal says the body collects) ──
export interface CollectInput { amount: unknown; method: unknown; paidOn: unknown }
export function collectProblem(due: number, pending: number, p: CollectInput, today: string): string | null {
  const amount = Number(p.amount)
  if (!Number.isFinite(amount) || amount <= 0) return 'Write the amount · اكتب المبلغ'
  if (due <= 0.009) return 'Nothing is due on this invoice · مفيش حاجة مستحقة على الفاتورة دي'
  if (amount + pending > due + 0.009) return `More than what is due (${Math.round((due - pending) * 100) / 100}) · أكتر من المستحق (${Math.round((due - pending) * 100) / 100})`
  if (typeof p.method !== 'string' || p.method.trim().length < 2) return 'Choose how it was paid · اختار اتدفع إزاي'
  if (!isDay(p.paidOn)) return 'Choose the day · اختار اليوم'
  if (p.paidOn > today) return 'The day is in the future · اليوم في المستقبل'
  if (daysBetween(p.paidOn, today) > 31) return 'The day is too old (31 days at most) · اليوم قديم أوي (31 يوم بالكتير)'
  return null
}
