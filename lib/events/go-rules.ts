/**
 * «Continue in a group» after a camp (owner 21/12: S1294 + S1621–S1630 + S1761–S1772) — pure rules. Engine: ./go.ts.
 *
 * Settings come in three layers: the company (AppSetting `events.go`.company) < a branch (`.campuses[campusId]`) < the event
 * itself (`Event.goOffer`). Each layer may give only some fields; a section is merged field by field.
 */
import { cairoDateTimeToUtc } from '@/lib/dates/cairo'
import { z } from 'zod'

const t = (n: number) => z.string().trim().max(n)
export const GO_SOURCES = ['COURSE', 'TEST'] as const
export const GO_PLACES = ['BRANCH', 'BRANCH_ONLINE', 'ANY'] as const
export const GO_KINDS = ['PERCENT', 'AMOUNT', 'TRIAL', 'NONE'] as const
export const GO_WHO = ['SECRETARY', 'MANAGER', 'USER'] as const
export const GO_STATUS = ['NEW', 'OFFERED', 'BOOKED', 'ELSEWHERE', 'DECLINED', 'EXPIRED', 'SKIPPED'] as const
export type GoStatus = (typeof GO_STATUS)[number]
export type SkipWhy = 'STUDENT' | 'SCHOOL' | 'DAYS' | 'AGE' | 'NO_FAMILY'

const reasonSchema = z.object({ key: z.string().regex(/^[a-z0-9_]{1,20}$/), ar: t(60).min(2), en: t(60).default('') })

export const goSettingsSchema = z.object({
  /** S1761: on for these event kinds (a template makes events of its kind, so it follows) */
  on: z.boolean().default(true),
  kinds: z.array(z.string().max(16)).max(12).default(['CAMP']),
  /** S1762: who gets it */
  who: z.object({
    minDays: z.number().int().min(1).max(30).default(2),
    ageMin: z.number().int().min(2).max(30).nullable().default(null),
    ageMax: z.number().int().min(2).max(30).nullable().default(null),
    /** a child already learning in a group: no offer (SKIP) or the offer like everybody (OFFER) */
    students: z.enum(['SKIP', 'OFFER']).default('SKIP'),
  }).default({}),
  /** S1763 + S1621: which groups */
  groups: z.object({
    source: z.enum(GO_SOURCES).default('COURSE'),
    /** the course page that comes after the camp (chosen per event; a branch / company may give a default) */
    slug: t(60).nullable().default(null),
    /** TEST: the level / track test the family takes first (its result picks the level) */
    testSlug: t(80).nullable().default(null),
    place: z.enum(GO_PLACES).default('BRANCH_ONLINE'),
    startWithinDays: z.number().int().min(0).max(120).default(30),
    max: z.number().int().min(1).max(8).default(4),
  }).default({}),
  /** S1764: the offer */
  offer: z.object({
    kind: z.enum(GO_KINDS).default('PERCENT'),
    value: z.number().min(0).max(100_000).default(15),
    validDays: z.number().int().min(1).max(60).default(7),
    /** FIRST_CYCLE = the first month only; EVERY_CYCLE = every month */
    months: z.enum(['FIRST_CYCLE', 'EVERY_CYCLE']).default('FIRST_CYCLE'),
  }).default({}),
  /** S1766: when it is sent */
  send: z.object({ when: z.enum(['CLOSE', 'AFTER']).default('CLOSE'), afterDays: z.number().int().min(0).max(14).default(1), hour: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).default('10:00') }).default({}),
  /** S1767 */
  remind: z.object({ count: z.number().int().min(0).max(3).default(1), everyDays: z.number().int().min(1).max(14).default(3) }).default({}),
  /** S1768: after the offer ends with no answer → a call task in the CRM */
  crm: z.object({ on: z.boolean().default(true), afterDays: z.number().int().min(0).max(14).default(0), who: z.enum(GO_WHO).default('SECRETARY'), userId: t(40).nullable().default(null), text: t(200).default('كلّم عيلة {child}: «{event}»، مااختاروش جروب') }).default({}),
  /** S1765 + S1769: the card */
  card: z.object({
    title: t(120).default('{child}: نكمّل اللي بدأناه في «{event}» 🚀'),
    body: t(400).default('اختاروا الجروب المناسب. {offer}'),
    photo: z.boolean().default(true), certificate: z.boolean().default(true), coachNote: z.boolean().default(true),
  }).default({}),
  /** S1770: the level the coach suggests is shown to the family */
  coachLevelToFamily: z.boolean().default(true),
  /** S1771 */
  report: z.object({ windowDays: z.number().int().min(7).max(180).default(60), retentionDays: z.number().int().min(30).max(365).default(90), compare: z.number().int().min(0).max(12).default(5) }).default({}),
  /** S1772 + S1624 */
  reasons: z.array(reasonSchema).min(1).max(12).default([
    { key: 'time', ar: 'الميعاد مش مناسب', en: 'The time does not suit' },
    { key: 'price', ar: 'السعر', en: 'The price' },
    { key: 'place', ar: 'المكان بعيد', en: 'Too far' },
    { key: 'later', ar: 'مش دلوقتي', en: 'Not now' },
    { key: 'other', ar: 'سبب تاني', en: 'Another reason' },
  ]),
})
export type GoSettings = z.infer<typeof goSettingsSchema>
export const DEFAULT_GO: GoSettings = goSettingsSchema.parse({})

/** A layer: any field may be missing. `on` on the event's layer means on / off for this event only. */
export type GoLayer = { [K in keyof GoSettings]?: GoSettings[K] extends unknown[] ? GoSettings[K] : GoSettings[K] extends object ? Partial<GoSettings[K]> : GoSettings[K] }
const layerSchema = z.record(z.unknown())
export const goStoreSchema = z.object({ company: z.unknown().optional(), campuses: z.record(layerSchema).default({}) })

export function cleanLayer(raw: unknown): GoLayer {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: Record<string, unknown> = {}
  const shape = goSettingsSchema.shape as Record<string, z.ZodTypeAny>
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!(k in shape) || v == null) continue
    const inner = (shape[k] as z.ZodDefault<z.ZodTypeAny>)._def?.innerType ?? shape[k]
    if (inner instanceof z.ZodObject) {
      const part: Record<string, unknown> = {}
      for (const [f, fv] of Object.entries((v as Record<string, unknown>) ?? {})) {
        const fs = (inner.shape as Record<string, z.ZodTypeAny>)[f]
        if (!fs || fv === undefined) continue
        const p = fs.safeParse(fv)
        if (p.success) part[f] = p.data
      }
      if (Object.keys(part).length) out[k] = part
    } else {
      const p = shape[k].safeParse(v)
      if (p.success) out[k] = p.data
    }
  }
  return out as GoLayer
}

/** company < branch < event. Lists (kinds, reasons) are replaced whole. */
export function mergeGo(...layers: GoLayer[]): GoSettings {
  const out: Record<string, unknown> = structuredClone(DEFAULT_GO)
  for (const l of layers) {
    for (const [k, v] of Object.entries(l ?? {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = { ...(out[k] as object), ...v }
      else if (v !== undefined) out[k] = v
    }
  }
  return goSettingsSchema.parse(out)
}

/** Is the offer on for this event? The event's own switch wins; else the kind must be in the list. */
export const goIsOn = (s: GoSettings, kind: string, own?: boolean | null) => (own != null ? own : s.on && s.kinds.includes(kind))

/** S1762 + scenarios 1, 7, 8: does this child get the offer? */
export function whoGets(c: { daysCame: number; age: number | null; isStudent: boolean; fromSchool: boolean; hasFamily: boolean }, s: GoSettings): { ok: true } | { ok: false; why: SkipWhy } {
  if (c.fromSchool) return { ok: false, why: 'SCHOOL' }
  if (!c.hasFamily) return { ok: false, why: 'NO_FAMILY' }
  if (c.isStudent && s.who.students === 'SKIP') return { ok: false, why: 'STUDENT' }
  if (c.daysCame < s.who.minDays) return { ok: false, why: 'DAYS' }
  if (c.age != null && ((s.who.ageMin != null && c.age < s.who.ageMin) || (s.who.ageMax != null && c.age > s.who.ageMax))) return { ok: false, why: 'AGE' }
  return { ok: true }
}

const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
export { addDays as goAddDays }

/** When the first message goes: at the closing, or N days later at the hour (Cairo time, summer time too). */
export function sendAtOf(s: GoSettings, closedDay: string, now: Date): Date {
  if (s.send.when === 'CLOSE') return now
  const day = addDays(closedDay, s.send.afterDays)
  const at = cairoDateTimeToUtc(day, s.send.hour)
  return at < now ? now : at
}

/** The last day of the offer, from the day it is sent. */
export const untilOf = (s: GoSettings, sentDay: string) => addDays(sentDay, s.offer.validDays - 1)

/** What the sweep does next with one offer (scenarios 4, 9, 11, 12 are decided by the engine before this). */
export function nextStep(
  o: { status: string; sentAt: Date | null; sendAt: Date | null; until: string | null; remindCount: number; remindedAt: Date | null; crmAt: Date | null },
  s: GoSettings, now: Date, today: string,
): 'SEND' | 'REMIND' | 'EXPIRE' | 'CRM' | null {
  if (o.status === 'OFFERED' && !o.sentAt) return o.sendAt && o.sendAt <= now ? 'SEND' : null
  if (o.status === 'OFFERED') {
    if (o.until && today > o.until) return 'EXPIRE'
    const from = o.remindedAt ?? o.sentAt!
    if (o.remindCount < s.remind.count && now.getTime() - from.getTime() >= s.remind.everyDays * 86_400_000) return 'REMIND'
    return null
  }
  if (o.status === 'EXPIRED' && !o.crmAt && s.crm.on && o.until && today >= addDays(o.until, s.crm.afterDays + 1)) return 'CRM'
  return null
}

/** The offer in words, for the card and the message. */
export function offerText(s: GoSettings['offer'], until: string | null, ar: boolean): string {
  const day = until ? until.slice(8, 10) + '/' + until.slice(5, 7) : ''
  const months = s.months === 'FIRST_CYCLE' ? (ar ? 'على أول شهر' : 'on the first month') : (ar ? 'على كل شهر' : 'on every month')
  if (s.kind === 'NONE' || (s.kind !== 'TRIAL' && !(s.value > 0))) return ''
  if (s.kind === 'TRIAL') return ar ? `ليكم حصة تجريبية مجانًا قبل ما تقرروا${day ? ` (لحد ${day})` : ''}.` : `A free trial session before you decide${day ? ` (until ${day})` : ''}.`
  const v = s.kind === 'PERCENT' ? `${s.value}%` : `${s.value} ${ar ? 'جنيه' : 'EGP'}`
  if (!day) return ar ? `خصم ${v} ${months} لو حجزتوا خلال ${s.validDays} يوم.` : `${v} off ${months} if you book within ${s.validDays} days.`
  return ar ? `خصم ${v} ${months} لو حجزتوا لحد ${day}.` : `${v} off ${months} if you book by ${day}.`
}

/**
 * The child of an offer inside the family: by the student, by the member (who becomes a student at the first booking), or —
 * for a child added to the family after the camp — by the first name when only one child has it.
 */
export function findChild<P extends { key: string; memberId: string | null; studentId: string | null; firstName: string }>(family: P[], r: { personKey: string | null; studentId: string | null; childName: string }): P | null {
  const member = r.personKey?.startsWith('m:') ? r.personKey.slice(2) : null
  const linked = family.find((p) => p.key === r.personKey || (!!r.studentId && p.studentId === r.studentId) || (!!member && p.memberId === member))
  if (linked || r.studentId || r.personKey) return linked ?? null
  const first = (t: string) => t.trim().split(/\s+/)[0]?.toLowerCase() ?? ''
  const same = family.filter((p) => first(p.firstName) === first(r.childName))
  return same.length === 1 ? same[0] : null
}

/** {child} {event} {offer} {until} {parent} → the words. */
export const fillGo = (text: string, v: Record<string, string>) => text.replace(/\{(\w+)\}/g, (m, k) => (k in v ? v[k] : m))

/** Names of brothers in one message: «أحمد ومريم» / «Ahmed and Mariam». */
export const namesOf = (list: string[], ar: boolean, names = [...new Set(list)]) => (names.length < 2 ? names[0] ?? '' : `${names.slice(0, -1).join(ar ? '، ' : ', ')}${ar ? ' و' : ' and '}${names[names.length - 1]}`)

export type GoRow = { status: string; reason: string | null; sentAt: Date | null; openedAt: Date | null; testedAt: Date | null; bookedAt: Date | null; paid: boolean; kept: boolean | null; queue?: boolean }
/** A booking without a group is a place in the waiting list, not a child who continued. */
export const DEAD_BOOKING = ['CANCELLED', 'REJECTED', 'EXPIRED']
/** S1622 + S1624 + S1626: the numbers of one camp. */
export function goFunnel(rows: GoRow[], came: number) {
  const offered = rows.filter((r) => r.sentAt)
  const booked = rows.filter((r) => r.status === 'BOOKED' && !r.queue)
  const elsewhere = rows.filter((r) => r.status === 'ELSEWHERE' && !r.queue)
  const reasons: Record<string, number> = {}
  for (const r of rows.filter((x) => x.status === 'DECLINED')) reasons[r.reason ?? 'other'] = (reasons[r.reason ?? 'other'] ?? 0) + 1
  const skipped: Record<string, number> = {}
  for (const r of rows.filter((x) => x.status === 'SKIPPED')) skipped[r.reason ?? 'OTHER'] = (skipped[r.reason ?? 'OTHER'] ?? 0) + 1
  const continued = booked.length + elsewhere.length
  const known = [...booked, ...elsewhere].filter((r) => r.kept != null)
  return {
    came, offered: offered.length, opened: offered.filter((r) => r.openedAt).length, tested: rows.filter((r) => r.testedAt).length,
    booked: booked.length, elsewhere: elsewhere.length, paid: [...booked, ...elsewhere].filter((r) => r.paid).length, continued,
    declined: rows.filter((r) => r.status === 'DECLINED').length, expired: rows.filter((r) => r.status === 'EXPIRED').length,
    waiting: rows.filter((r) => r.status === 'OFFERED').length, queued: rows.filter((r) => r.queue).length,
    rate: came ? Math.round((continued / came) * 100) : 0,
    kept: known.filter((r) => r.kept).length, keptKnown: known.length,
    reasons, skipped,
  }
}
export type GoFunnel = ReturnType<typeof goFunnel>
