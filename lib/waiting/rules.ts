/**
 * Waiting list (owner 14/12, docs/design-waiting-list.md) — pure rules, safe for tests and the browser.
 * Engine: lib/waiting/engine.ts (the ONE door in and out) and lib/waiting/offers.ts (the ONE place that offers a seat).
 */

/** Where an entry came from. */
export const SOURCES = {
  STAFF: ['Added by the staff', 'ضافه الموظف'],
  BOOKING: ['Booked from the family account, no time fits', 'حجز من حساب العيلة ومفيش ميعاد مناسب'],
  FULL_GROUP: ['The group was full', 'الجروب كان مليان'],
  GROUP_CANCELLED: ['We cancelled the group', 'إحنا لغينا الجروب'],
  TIME_CHANGED: ['The new time does not suit', 'الميعاد الجديد مش مناسب'],
  NEXT_LEVEL: ['Wants the next level', 'عايز المستوى الجاي'],
  MAP: ['Asked from the child’s map', 'طلبه من خريطة الطالب'],
} as const satisfies Record<string, readonly [string, string]>
export type WaitingSource = keyof typeof SOURCES

/** Why an entry left without a seat. */
export const LEAVE_REASONS = {
  NOT_INTERESTED: ['Not interested any more', 'مابقاش مهتم'],
  TIME: ['No time suits', 'مفيش ميعاد مناسب'],
  PRICE: ['The price', 'السعر'],
  ELSEWHERE: ['Went to another place', 'راح مكان تاني'],
  NO_ANSWER: ['Never answers', 'مابيردش'],
  MISTAKE: ['Added by mistake', 'اتضاف غلط'],
  BOOKING_ENDED: ['The family cancelled the booking', 'العيلة لغت الحجز'],
  STUDENT_LEFT: ['The student left TechNova', 'الطالب ساب TechNova'],
  SAME_WAIT: ['Already waiting for the same level', 'مستني نفس المستوى بالفعل'],
} as const satisfies Record<string, readonly [string, string]>
export type LeaveReason = keyof typeof LEAVE_REASONS
/** The ones a person picks; the others are written by the system. */
export const STAFF_LEAVE_REASONS = ['NOT_INTERESTED', 'TIME', 'PRICE', 'ELSEWHERE', 'NO_ANSWER', 'MISTAKE'] as const satisfies readonly LeaveReason[]

export const sourceText = (s: string | null | undefined): readonly [string, string] | null => (s && s in SOURCES ? SOURCES[s as WaitingSource] : null)
export const leaveText = (s: string | null | undefined): readonly [string, string] | null => (s && s in LEAVE_REASONS ? LEAVE_REASONS[s as LeaveReason] : null)

/** The children whose group WE closed (cancelled, or joined with another at a time that does not suit) come first. */
export const FIRST_IN_LINE: readonly WaitingSource[] = ['GROUP_CANCELLED', 'TIME_CHANGED']
export const priorityOf = (s: WaitingSource) => (FIRST_IN_LINE.includes(s) ? 1 : 0)

type InLine = { createdAt: Date; priority?: number | null }
/** The order of the queue: first-in-line children, then the oldest. */
export const byTurn = (a: InLine, b: InLine) => (b.priority ?? 0) - (a.priority ?? 0) || a.createdAt.getTime() - b.createdAt.getTime()
/** The same order for the database. */
export const TURN_ORDER = [{ priority: 'desc' as const }, { createdAt: 'asc' as const }]

/** An offer nobody answered: the same child is not asked again before this many days (the next families get their chance first). */
export const RETRY_DAYS = 7
/** After this many offers with no answer the system stops and the desk calls. */
export const MAX_MISSED = 2
const DAY = 86_400_000

export type QueueEntry = InLine & { id: string; offeredAt: Date | null; offerUntil: Date | null; missedOffers?: number | null }

/** The group of an offer: the one offered to him, else (offers before batch 2) the full group he waits for. */
export const offerGroup = (e: { offerGroupId?: string | null; classSectionId: string | null }) => e.offerGroupId ?? e.classSectionId
/** The seats of this group that are offered now, for the database. */
export const offeredIn = (groupId: string, now: Date) => ({ status: 'WAITING' as const, offerUntil: { gt: now }, OR: [{ offerGroupId: groupId }, { offerGroupId: null, classSectionId: groupId }] })

/** Families are asked between 9 in the morning and 9 at night: the hours of a night offer start at 9 (phones are silent at night, lib/push). */
export const DAY_FROM = 9
export const DAY_TO = 21
const cairoHour = (d: Date) => Number(d.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hour12: false })) % 24
export function offerDeadline(now: Date, hours: number): Date {
  let start = now
  while (cairoHour(start) >= DAY_TO || cairoHour(start) < DAY_FROM) start = new Date(Math.floor(start.getTime() / 3_600_000 + 1) * 3_600_000)
  return new Date(start.getTime() + hours * 3_600_000)
}

/** A family that did not answer is reminded once, this long before its seat goes to the next one. */
const REMIND_HOURS = 3
const HOUR = 3_600_000
/** When: 3 hours before the end; an end in the morning is reminded the evening before (the last asking hour), never at night. */
export function remindAt(until: Date): Date {
  let t = new Date(until.getTime() - REMIND_HOURS * HOUR)
  while (cairoHour(t) >= DAY_TO || cairoHour(t) < DAY_FROM) t = new Date(Math.ceil(t.getTime() / HOUR - 1) * HOUR)
  return t
}
export const remindDue = (until: Date, now: Date) => now < until && now >= remindAt(until) && cairoHour(now) >= DAY_FROM && cairoHour(now) < DAY_TO

/** An offer still waiting for the family's answer. */
export const offerOpen = (e: Pick<QueueEntry, 'offerUntil'>, now: Date) => !!e.offerUntil && e.offerUntil.getTime() > now.getTime()

/** May this child be offered a seat now? (no open offer, not asked in the last days, not waiting for a call) */
export const canOffer = (e: QueueEntry, now: Date) =>
  !offerOpen(e, now) && (e.missedOffers ?? 0) < MAX_MISSED && (!e.offeredAt || now.getTime() - e.offeredAt.getTime() >= RETRY_DAYS * DAY)

/**
 * Who gets the free seats now, in the order of the queue, as many as the seats. `freeSeats` comes from groupSeats, which
 * already counts the open offers as taken (null = no limit = everybody). Nobody stops the line: a child the staff added is
 * offered too (the desk calls when the family has no account).
 */
export function whoToOffer(queue: QueueEntry[], freeSeats: number | null, now: Date): string[] {
  const can = [...queue].sort(byTurn).filter((e) => canOffer(e, now))
  return can.slice(0, freeSeats ?? can.length).map((e) => e.id)
}

/** «English · عربي» notes: the half of the reader's language (notes written before the sources existed). */
export function noteIn(note: string | null | undefined, ar: boolean): string {
  const t = (note ?? '').trim()
  const parts = t.split(' · ')
  if (parts.length !== 2) return t
  const isAr = (x: string) => /[\u0600-\u06FF]/.test(x)
  // only a pair «English · Arabic» is split; a note the staff wrote stays whole
  if (!/[A-Za-z]/.test(parts[0]) || !isAr(parts[1]) || /[A-Za-z]{3}/.test(parts[1])) return t
  return parts[ar ? 1 : 0]
}
