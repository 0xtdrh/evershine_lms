/**
 * Tasks development (owner 3/12: «we'll do all of them») — pure rules.
 *  S150 / S160 / S171  automatic tasks: the daily front-desk list + tasks made by what happens in the system
 *  S172                each automatic kind has a time; late ones climb: the person → the branch manager → the owner
 *  S174                an automatic task closes by itself when the thing is solved (the caller checks `stillNeeded`)
 *  S173                «postpone it» with a reason (up to 14 days)
 *  S152 / S158         steps inside a task (checklist) and «this one after that one»
 *  S165                who to give it to: the qualified person with the fewest open tasks
 * Tests: tests/work-auto.test.ts.
 */
import { isRealDay } from '@/lib/validation/day'

export type Assignee = { kind: 'ROLE'; role: string } | { kind: 'USER'; userId: string }

export interface AutoKind {
  key: string
  en: string; ar: string
  /** DAILY = made every morning for each branch; EVENT = made when the thing happens (one per thing) */
  when: 'DAILY' | 'EVENT'
  /** who gets it by default (the owner can change it in the settings) */
  role: string
  /** hours to do it in (working day), before it counts as late */
  hours: number
  priority: 'NORMAL' | 'HIGH' | 'URGENT'
  /** the page the task opens */
  href: string
}

export const AUTO_KINDS: AutoKind[] = [
  // S150 — the daily front-desk list (made each morning, one per branch)
  { key: 'OPEN_CASH', when: 'DAILY', role: 'SECRETARY', hours: 2, priority: 'HIGH', en: 'Open and count the cash box', ar: 'افتح الخزنة واعمل الجرد', href: '/dashboard/treasury?tab=counts' },
  { key: 'CALL_LATE_CONTACTS', when: 'DAILY', role: 'SECRETARY', hours: 4, priority: 'HIGH', en: 'Call the contacts nobody called in time', ar: 'كلّم العملاء اللي محدش كلّمهم في المعاد', href: '/dashboard/crm?late=1' },
  { key: 'CONFIRM_TOMORROW', when: 'DAILY', role: 'SECRETARY', hours: 8, priority: 'NORMAL', en: 'Confirm tomorrow’s sessions with the families', ar: 'أكّد حصص بكرة مع العائلات', href: '/dashboard/schedule' },
  { key: 'COLLECT_OVERDUE', when: 'DAILY', role: 'SECRETARY', hours: 8, priority: 'NORMAL', en: 'Follow up the late invoices', ar: 'تابع الفواتير المتأخرة', href: '/dashboard/fees?status=OVERDUE' },
  // S164 (owner 3/12): open / close the branch — a daily task with the steps of the list (settings), main branches only
  { key: 'OPEN_BRANCH', when: 'DAILY', role: 'SECRETARY', hours: 1, priority: 'HIGH', en: 'Open the branch (the list)', ar: 'فتح الفرع (القايمة)', href: '/dashboard/work' },
  { key: 'CLOSE_BRANCH', when: 'DAILY', role: 'SECRETARY', hours: 12, priority: 'NORMAL', en: 'Close the branch (the list)', ar: 'قفل الفرع (القايمة)', href: '/dashboard/work' },
  { key: 'TODAY_REQUESTS', when: 'DAILY', role: 'SECRETARY', hours: 6, priority: 'NORMAL', en: 'Answer today’s family requests', ar: 'رد على طلبات العائلات النهارده', href: '/dashboard/student-requests' },
  // S160 / S171 — made by what happens in the system
  { key: 'GROUP_BELOW_MIN', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 24, priority: 'HIGH', en: 'A group close to its start still misses students', ar: 'جروب قرّب ميعاده وناقصه طلاب', href: '/dashboard/groups' },
  // S1720 / S1725 (owner 21/12): a group under its break-even (lib/loss) · a branch with no expenses for last month
  { key: 'GROUP_LOSS', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 48, priority: 'HIGH', en: 'A group may lose money — add students, merge or decide', ar: 'جروب ممكن يخسر — زوّد طلاب، ادمج أو قرّر', href: '/dashboard/groups' },
  { key: 'BRANCH_EXPENSES', when: 'EVENT', role: 'ACCOUNTANT', hours: 72, priority: 'NORMAL', en: 'Record the branch expenses of last month', ar: 'سجّل مصاريف الفرع للشهر اللي فات', href: '/dashboard/accountant/expenses' },
  { key: 'GROUP_SHRANK', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 48, priority: 'NORMAL', en: 'A running group lost students — merge or go on?', ar: 'جروب شغال الطلاب قلّوا فيه — ندمج ولا نكمّل؟', href: '/dashboard/groups' },
  { key: 'EVENT_GUEST', when: 'EVENT', role: 'SECRETARY', hours: 8, priority: 'HIGH', en: 'An event guest finished the gift or asked for a trial — call the family', ar: 'ضيف فعالية خلّص الهدية أو طلب تجربة — كلّم العيلة', href: '/dashboard/events?when=guests' },
  { key: 'RENEWAL_NO', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'HIGH', en: 'A family said «not continuing» — call them', ar: 'عيلة قالت «مش مكمّلين» — كلّمها', href: '/dashboard/renewals' },
  { key: 'ABSENT_TWICE', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'NORMAL', en: 'A student missed two sessions in a row — call the family', ar: 'طالب غاب حصتين ورا بعض — كلّم العيلة', href: '/dashboard/students' },
  { key: 'COMPLAINT_LATE', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 4, priority: 'URGENT', en: 'A complaint passed its reply time', ar: 'شكوى عدّت ميعاد الرد', href: '/dashboard/complaints' },
  { key: 'INVOICE_LATE_7', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'NORMAL', en: 'An invoice is a week late — call the family', ar: 'فاتورة متأخرة أسبوع — كلّم العيلة', href: '/dashboard/fees' },
  { key: 'NO_SUBSTITUTE', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 4, priority: 'URGENT', en: 'An instructor is absent and no substitute accepted', ar: 'مدرب غايب ومفيش بديل وافق', href: '/dashboard/absence-requests' },
  { key: 'CRM_NEW', when: 'EVENT', role: 'SECRETARY', hours: 4, priority: 'HIGH', en: 'A new contact — first call', ar: 'عميل جديد — أول مكالمة', href: '/dashboard/crm' },
  // S495 (owner 8/12): an instructor asks the office to follow a student up (he never gets the family's number);
  // later the student follow-up team = change «who» of this kind
  { key: 'TEACHER_FOLLOWUP', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'NORMAL', en: 'An instructor asks the office to follow a student up — call the family', ar: 'المدرّس طالب متابعة لطالب — كلّم العيلة', href: '/dashboard/follow-ups' },
  { key: 'PLATFORM_INACTIVE', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'NORMAL', en: 'A student stopped opening the lessons — call the family', ar: 'طالب بطّل يدخل الدروس — كلّم العيلة', href: '/dashboard/learning-follow-up' },
  { key: 'EDU_SUPPORT', when: 'EVENT', role: 'TEACHER', hours: 72, priority: 'NORMAL', en: 'A student needs support — follow him this month', ar: 'طالب محتاج دعم — تابعه الشهر ده', href: '/dashboard/education?tab=support' },
  { key: 'EDU_ATTENDANCE', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'NORMAL', en: 'A student needs support because of absences — call the family', ar: 'طالب محتاج دعم بسبب الغياب — كلّم العيلة', href: '/dashboard/education?tab=support' },
  // step 4 (owner 4/12): «who may leave» — the secretary calls; late → the branch manager (24 h + 24 h = 48 h)
  { key: 'CHURN_RISK', when: 'EVENT', role: 'SECRETARY', hours: 24, priority: 'HIGH', en: 'A student may leave — call the family', ar: 'طالب ممكن يمشي — كلّم العيلة', href: '/dashboard/churn' },
  // S2409 (owner 24/12): a partner is going quiet (attendance fell / no new student in 2 months) — the person in charge calls
  { key: 'CHILD_SAD', when: 'EVENT', role: 'SECRETARY', hours: 48, priority: 'NORMAL', en: 'A child did not like the last 3 sessions — call the family', ar: 'طفل ماعجبتوش آخر 3 حصص — كلّم العيلة', href: '/dashboard/students' },
  { key: 'SESSION_DISLIKED', when: 'EVENT', role: 'ADMIN', hours: 120, priority: 'NORMAL', en: 'Most children did not like a session — review it in the curriculum', ar: 'أغلب الأطفال ماعجبتهمش حصة — راجعها في المنهج', href: '/dashboard/curriculum' },
  { key: 'PARTNER_QUIET', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 72, priority: 'NORMAL', en: 'A partner is going quiet — call them', ar: 'شريك بيهدى — كلّمه', href: '/dashboard/partners' },
  // S547: an incident nobody followed (serious = at once, medium = a day, light = 3 days) or its follow-up day came
  { key: 'INCIDENT_FOLLOW', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 24, priority: 'HIGH', en: 'Follow up an incident', ar: 'تابع حادثة', href: '/dashboard/incidents?status=DUE' },
  // S1730: a school on the board with no workshop for a long time (settings of the board) — the branch manager plans one
  { key: 'SCHOOL_QUIET', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 120, priority: 'NORMAL', en: 'A school with no workshop for a long time — plan one', ar: 'مدرسة من غير ورشة من زمان — حدّد واحدة', href: '/dashboard/schools/board?need=WORKSHOP' },
  // 3-أ (S206): tomorrow's materials and checks, from the plan of the session → the group's instructor; late = one hour before the session
  // S2769: a child's question under a lesson waits for its instructor; the time is the promise made to the child
  { key: 'LESSON_QUESTION', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 24, priority: 'NORMAL', en: 'Answer the questions under the lessons', ar: 'رد على أسئلة الطلاب تحت الدروس', href: '/dashboard/lesson-questions' },
  { key: 'LESSON_PREP', when: 'EVENT', role: 'BRANCH_MANAGER', hours: 24, priority: 'NORMAL', en: 'Prepare the session', ar: 'جهّز الحصة', href: '/dashboard/work' },
  { key: 'EXIT_REVIEW', when: 'EVENT', role: 'ADMIN', hours: 72, priority: 'NORMAL', en: 'Many students stop at one part of a lesson — review it', ar: 'طلاب كتير بيقفوا عند جزء في درس — راجعه', href: '/dashboard/learning-follow-up?tab=exits' },
]
export const autoKind = (key: string) => AUTO_KINDS.find((k) => k.key === key) ?? null

export interface AutoSetting { on: boolean; assignee: Assignee; hours: number }
export interface AutoSettings { kinds: Record<string, AutoSetting>; /** S172: hours late before it climbs one step */ escalateAfterHours: number }

export function defaultAutoSettings(): AutoSettings {
  return { kinds: Object.fromEntries(AUTO_KINDS.map((k) => [k.key, { on: true, assignee: { kind: 'ROLE', role: k.role }, hours: k.hours }])), escalateAfterHours: 24 }
}

export function mergeAutoSettings(raw: unknown): AutoSettings {
  const base = defaultAutoSettings()
  const r = (raw && typeof raw === 'object' ? raw : {}) as { kinds?: Record<string, Partial<AutoSetting>>; escalateAfterHours?: unknown }
  for (const k of AUTO_KINDS) {
    const x = r.kinds?.[k.key]
    if (!x) continue
    const a = x.assignee as Assignee | undefined
    const assignee: Assignee = a && a.kind === 'USER' && typeof a.userId === 'string' && a.userId ? { kind: 'USER', userId: a.userId } : a && a.kind === 'ROLE' && typeof a.role === 'string' && a.role ? { kind: 'ROLE', role: a.role } : base.kinds[k.key].assignee
    const h = Math.round(Number(x.hours))
    base.kinds[k.key] = { on: x.on !== false, assignee, hours: Number.isFinite(h) && h >= 1 ? Math.min(h, 240) : k.hours }
  }
  const e = Math.round(Number(r.escalateAfterHours))
  base.escalateAfterHours = Number.isFinite(e) && e >= 1 ? Math.min(e, 240) : 24
  return base
}

/** One automatic task per thing: «KIND:thing» (DAILY kinds: «KIND:branch:YYYY-MM-DD»). Never two for the same thing. */
export const sourceKey = (kind: string, ref: string) => `${kind}:${ref}`.slice(0, 120)

/**
 * S172: how high a late task has climbed — 0 the person, 1 the branch manager, 2 the owner.
 * Counted from its deadline in steps of `after` hours.
 */
export function escalationLevel(deadline: Date, now: Date, after: number): 0 | 1 | 2 {
  const late = (now.getTime() - deadline.getTime()) / 3_600_000
  if (late <= 0) return 0
  return late >= after * 2 ? 2 : late >= after ? 1 : 0
}

/** S173: «postpone it» — a reason and a date within 14 days. */
export function snoozeProblem(until: string, reason: string, today: string): string | null {
  if (!reason || reason.trim().length < 3) return 'REASON'
  if (!isRealDay(until) || until <= today) return 'DATE'
  const days = (Date.parse(`${until}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000
  return days > 14 ? 'TOO_FAR' : null
}

/** S152: steps inside a task. */
export interface Step { id: string; text: string; done: boolean }
export function cleanSteps(raw: unknown): Step[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, 30).flatMap((x, i) => {
    const o = x as Partial<Step>
    const text = typeof o?.text === 'string' ? o.text.trim().slice(0, 200) : ''
    return text ? [{ id: typeof o.id === 'string' && o.id ? o.id.slice(0, 20) : `s${i}`, text, done: !!o.done }] : []
  })
}
export const stepsDone = (steps: Step[]) => ({ done: steps.filter((s) => s.done).length, total: steps.length })

/** S158: a task waiting for another can start only when that one is done. */
export const blockedBy = (task: { dependsOnId: string | null }, statusOf: (id: string) => string | undefined) =>
  !!task.dependsOnId && statusOf(task.dependsOnId) !== 'DONE'

/** S165: the best person for a task: qualified first, then the fewest open tasks, then the name. */
export function suggestPeople<T extends { id: string; name: string; open: number; qualified?: boolean }>(people: T[], limit = 3): T[] {
  return [...people].sort((a, b) => Number(!!b.qualified) - Number(!!a.qualified) || a.open - b.open || a.name.localeCompare(b.name)).slice(0, limit)
}
