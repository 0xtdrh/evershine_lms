/**
 * Family packages (Basic / Plus …), S2735–S2746, docs/plan-next-period.md. Pure: no database here.
 *   A package = a name, a monthly price, an optional price for the whole level paid at once, and features.
 *   Features are of two kinds: READY ones the system carries out (class size, makeup sessions, a report, a call…) and FREE ones
 *   the owner writes himself (words only, or a task with a «done» mark for every child).
 *   The closest scope wins: when a level / course / place / partner has its own published packages, only those are shown there.
 *   A child keeps the price and the features he joined with until his level ends (snapshot on the subscription).
 */
import { z } from 'zod'

export const PACKAGE_SCOPES = ['ALL', 'PARTNERS', 'PARTNER', 'CAMPUS', 'COURSE', 'LEVEL'] as const
export type PackageScope = (typeof PACKAGE_SCOPES)[number]
export const SCOPE_LABEL: Record<PackageScope, { en: string; ar: string }> = {
  ALL: { en: 'Everywhere', ar: 'كل الأماكن' }, PARTNERS: { en: 'All partners', ar: 'كل الشركاء' }, PARTNER: { en: 'One partner', ar: 'شريك معيّن' },
  CAMPUS: { en: 'One place', ar: 'مكان معيّن' }, COURSE: { en: 'One course', ar: 'كورس معيّن' }, LEVEL: { en: 'One level', ar: 'مستوى معيّن' },
}
const RANK: Record<PackageScope, number> = { ALL: 1, PARTNERS: 2, PARTNER: 3, CAMPUS: 4, COURSE: 5, LEVEL: 6 }

export const STATUSES = ['DRAFT', 'PUBLISHED', 'CLOSED'] as const
export type PackageStatus = (typeof STATUSES)[number]
export const STATUS_LABEL: Record<PackageStatus, { en: string; ar: string }> = {
  DRAFT: { en: 'Draft — families do not see it', ar: 'مسودة — الأهالي مش شايفينها' }, PUBLISHED: { en: 'Open', ar: 'مفتوحة' }, CLOSED: { en: 'Closed for new families', ar: 'مقفولة للجداد' },
}

// ── features ─────────────────────────────────────────────────────────────────
export const PER = ['MONTH', 'LEVEL'] as const
export type Per = (typeof PER)[number]
export const PER_LABEL: Record<Per, { en: string; ar: string }> = { MONTH: { en: 'every month', ar: 'كل شهر' }, LEVEL: { en: 'every level', ar: 'كل مستوى' } }
export const DUTY_ROLES = ['TEACHER', 'SECRETARY', 'BRANCH_MANAGER'] as const
export type DutyRole = (typeof DUTY_ROLES)[number]
export const DUTY_ROLE_LABEL: Record<DutyRole, { en: string; ar: string }> = { TEACHER: { en: 'the instructor', ar: 'المدرب' }, SECRETARY: { en: 'the front desk', ar: 'السكرتارية' }, BRANCH_MANAGER: { en: 'the branch manager', ar: 'مدير الفرع' } }

/** cost = what it costs us for one child a month (typed by the owner, for the comparison only; families never see it) */
const cost = z.number().min(0).max(100_000).optional()
export const featureSchema = z.discriminatedUnion('key', [
  z.object({ key: z.literal('MAX_GROUP'), n: z.number().int().min(1).max(60), cost }),
  z.object({ key: z.literal('MAKEUP'), n: z.number().int().min(1).max(30).nullable(), per: z.enum(PER), cost }), // null = no limit
  z.object({ key: z.literal('REPORT'), per: z.enum(PER), cost }),
  z.object({ key: z.literal('CALL'), n: z.number().int().min(1).max(8), per: z.enum(PER), cost }),
  z.object({ key: z.literal('KIT_HOME'), on: z.boolean(), cost }),
  z.object({ key: z.literal('CHALLENGES'), n: z.number().int().min(1).max(20), cost }),
  z.object({ key: z.literal('TEAM_FIRST'), cost }),
  z.object({
    key: z.literal('FREE'), id: z.string().min(1).max(20), text: z.string().trim().max(120).default(''), textAr: z.string().trim().min(2).max(120),
    does: z.enum(['TEXT', 'ONCE', 'MONTH', 'LEVEL']), role: z.enum(DUTY_ROLES).optional(), cost,
  }),
]).refine((f) => f.key !== 'FREE' || f.does === 'TEXT' || !!f.role, { message: 'Who does it? · مين اللي هيعملها؟', path: ['role'] }) as unknown as z.ZodType<Feature>
export type Feature =
  | { key: 'MAX_GROUP'; n: number; cost?: number }
  | { key: 'MAKEUP'; n: number | null; per: Per; cost?: number }
  | { key: 'REPORT'; per: Per; cost?: number }
  | { key: 'CALL'; n: number; per: Per; cost?: number }
  | { key: 'KIT_HOME'; on: boolean; cost?: number }
  | { key: 'CHALLENGES'; n: number; cost?: number }
  | { key: 'TEAM_FIRST'; cost?: number }
  | { key: 'FREE'; id: string; text: string; textAr: string; does: 'TEXT' | 'ONCE' | 'MONTH' | 'LEVEL'; role?: DutyRole; cost?: number }
export type ReadyKey = Exclude<Feature['key'], 'FREE'>

/** The ready features, for the «add a feature» list. A new one added here never changes the packages already made. */
export const READY: { key: ReadyKey; en: string; ar: string; hintAr: string; start: Feature }[] = [
  { key: 'MAX_GROUP', en: 'Children in the group', ar: 'أقصى عدد في الجروب', hintAr: 'الجروب بيقفل لوحده لما يوصل للعدد', start: { key: 'MAX_GROUP', n: 6 } },
  { key: 'MAKEUP', en: 'Makeup sessions', ar: 'حصص التعويض', hintAr: 'رصيد بيتخصم مع كل تعويض', start: { key: 'MAKEUP', n: 1, per: 'LEVEL' } },
  { key: 'REPORT', en: 'Report to the family', ar: 'تقرير لولي الأمر', hintAr: 'بيطلع مهمة للمدرب', start: { key: 'REPORT', per: 'MONTH' } },
  { key: 'CALL', en: 'A call with the instructor', ar: 'مكالمة مع المدرب', hintAr: 'بيطلع مهمة للمدرب', start: { key: 'CALL', n: 1, per: 'LEVEL' } },
  { key: 'KIT_HOME', en: 'The kit goes home', ar: 'الكيت يروّح البيت', hintAr: 'بيظهر للمدرب جنب اسم الطفل', start: { key: 'KIT_HOME', on: true } },
  { key: 'CHALLENGES', en: 'Extra challenges', ar: 'تحديات زيادة', hintAr: 'بيطلع مهمة للمدرب كل شهر', start: { key: 'CHALLENGES', n: 2 } },
  { key: 'TEAM_FIRST', en: 'First choice for the competition team', ar: 'أولوية في فريق المسابقات', hintAr: 'بيظهر جنب اسم الطفل', start: { key: 'TEAM_FIRST' } },
]

const arN = (n: number, one: string, two: string, few: string, many: string) => (n === 1 ? one : n === 2 ? two : n <= 10 ? `${n} ${few}` : `${n} ${many}`)
/** What the family reads. */
export function featureText(f: Feature): { en: string; ar: string } {
  const per = (p: Per) => (p === 'MONTH' ? { en: 'a month', ar: 'في الشهر' } : { en: 'a level', ar: 'في المستوى' })
  switch (f.key) {
    case 'MAX_GROUP': return { en: `Up to ${f.n} children in the group`, ar: `${arN(f.n, 'طفل واحد', 'طفلين', 'أطفال', 'طفل')} بالكتير في الجروب` }
    case 'MAKEUP': return f.n === null ? { en: 'Makeup sessions with no limit', ar: 'حصص تعويض من غير حد' } : { en: `${f.n} makeup session${f.n === 1 ? '' : 's'} ${per(f.per).en}`, ar: `${arN(f.n, 'حصة تعويض', 'حصتين تعويض', 'حصص تعويض', 'حصة تعويض')} ${per(f.per).ar}` }
    case 'REPORT': return f.per === 'MONTH' ? { en: 'A report every month', ar: 'تقرير كل شهر' } : { en: 'A report at the end of the level', ar: 'تقرير في آخر المستوى' }
    case 'CALL': return { en: `${f.n === 1 ? 'A call' : `${f.n} calls`} with the instructor ${per(f.per).en}`, ar: `${arN(f.n, 'مكالمة', 'مكالمتين', 'مكالمات', 'مكالمة')} مع المدرب ${per(f.per).ar}` }
    case 'KIT_HOME': return f.on ? { en: 'The kit goes home with the child', ar: 'الكيت بيروّح مع الطفل' } : { en: 'The kit stays in the class', ar: 'الكيت بيفضل في الحصة' }
    case 'CHALLENGES': return { en: `${f.n} extra challenge${f.n === 1 ? '' : 's'} a month`, ar: `${arN(f.n, 'تحدي زيادة', 'تحديين زيادة', 'تحديات زيادة', 'تحدي زيادة')} في الشهر` }
    case 'TEAM_FIRST': return { en: 'First choice for the competition team', ar: 'أولوية في فريق المسابقات' }
    case 'FREE': return { en: f.text || f.textAr, ar: f.textAr }
  }
}
/** Reads stored JSON: anything broken is left out, one of each ready feature. */
export function cleanFeatures(raw: unknown): Feature[] {
  const out: Feature[] = [], seen = new Set<string>()
  for (const x of Array.isArray(raw) ? raw.slice(0, 40) : []) {
    const p = featureSchema.safeParse(x)
    if (!p.success) continue
    const k = p.data.key === 'FREE' ? `FREE:${p.data.id}` : p.data.key
    if (!seen.has(k)) { seen.add(k); out.push(p.data) }
  }
  return out
}
export const feature = <K extends Feature['key']>(list: Feature[], key: K) => list.find((f) => f.key === key) as Extract<Feature, { key: K }> | undefined

// ── which packages a group offers ────────────────────────────────────────────
export interface ScopeOf { partnerId: string | null; campusId: string; subjectId: string | null; levelId: string | null }
interface Scoped { scopeType: string; scopeId: string | null }
export function scopeMatches(p: Scoped, w: ScopeOf): boolean {
  switch (p.scopeType) {
    case 'ALL': return true
    case 'PARTNERS': return !!w.partnerId
    case 'PARTNER': return !!w.partnerId && p.scopeId === w.partnerId
    case 'CAMPUS': return p.scopeId === w.campusId
    case 'COURSE': return !!w.subjectId && p.scopeId === w.subjectId
    case 'LEVEL': return !!w.levelId && p.scopeId === w.levelId
    default: return false
  }
}
/** The closest scope that has packages wins as a whole (never a mix of two scopes), in the owner's order. */
export function offeredHere<T extends Scoped & { sortOrder: number }>(packages: T[], w: ScopeOf): T[] {
  const fit = packages.filter((p) => scopeMatches(p, w))
  const best = Math.max(0, ...fit.map((p) => RANK[p.scopeType as PackageScope] ?? 0))
  return fit.filter((p) => RANK[p.scopeType as PackageScope] === best).sort((a, b) => a.sortOrder - b.sortOrder)
}

// ── money ────────────────────────────────────────────────────────────────────
const round2 = (n: number) => Math.round(n * 100) / 100
/** The whole level paid at once: the monthly price × months, less the discount. null = not offered. */
export const levelPrice = (monthly: number, months: number, pct: number | null) => (pct === null || months < 2 ? null : round2(monthly * months * (1 - pct / 100)))

/** S2801: the whole level is billed for the months LEFT of it — a child put on the package after paying a month does not pay it again. */
export const levelLeft = (price: number, months: number, left: number): { price: number; months: number } =>
  (left >= months || months < 1 ? { price, months } : { price: round2((price * Math.max(1, left)) / months), months: Math.max(1, left) })

export interface CycleBill { amount: number; note: { en: string; ar: string } | null }
/** What one month (cycle) of a child on a package is billed. LEVEL = everything with the first month, then nothing until the level ends. */
export function cycleBill(s: { plan: string; monthly: number; level: number | null; freeSeat: boolean; levelBilled: boolean }): CycleBill {
  if (s.freeSeat) return { amount: 0, note: { en: 'free seat', ar: 'مقعد مجاني' } }
  if (s.plan === 'LEVEL' && s.level !== null) return s.levelBilled ? { amount: 0, note: { en: 'paid in advance', ar: 'مدفوع مقدم' } } : { amount: s.level, note: { en: 'the whole level', ar: 'المستوى كله مقدم' } }
  return { amount: s.monthly, note: null }
}

/** S2742: stopped after paying the whole level → what was taken counts at the full monthly price, never at the discounted one. */
export function levelRefund(v: { paid: number; monthly: number; sessionsPerMonth: number; sessionsTaken: number }): { used: number; back: number } {
  const used = v.sessionsPerMonth > 0 ? round2((v.monthly / v.sessionsPerMonth) * v.sessionsTaken) : 0
  return { used, back: round2(Math.max(0, v.paid - used)) }
}

/** S2740: moving up today = the difference for the sessions left (of the month, or of the level when it was paid at once). */
export function upgradeDue(v: { from: number; to: number; left: number; total: number }): number {
  if (v.total <= 0 || v.to <= v.from) return 0
  return round2(((v.to - v.from) * Math.min(v.left, v.total)) / v.total)
}

/** S2741: one free seat for every N paying children on the package. */
export const freeSeats = (every: number | null, paying: number, given: number) => (every && every > 0 ? Math.max(0, Math.floor(paying / every) - given) : 0)

// ── the comparison before publishing (S2746) ─────────────────────────────────
export interface CompareInput { monthly: number; months: number; levelPct: number | null; features: Feature[]; group: number; instructorMonth: number }
export function compareMaths(v: CompareInput) {
  const cap = feature(v.features, 'MAX_GROUP')?.n
  const size = Math.max(1, Math.min(v.group, cap ?? v.group))
  const extras = round2(v.features.reduce((s, f) => s + (f.cost ?? 0), 0))
  const instructor = round2(v.instructorMonth / size)
  const cost = round2(extras + instructor)
  const whole = levelPrice(v.monthly, v.months, v.levelPct)
  return { size, extras, instructor, cost, profit: round2(v.monthly - cost), groupProfit: round2((v.monthly - cost) * size), level: whole, levelProfitMonth: whole === null ? null : round2(whole / v.months - cost) }
}

// ── tasks that come out of a package (S2738, S2745) ──────────────────────────
export interface DutyPlan { featureKey: string; period: string; role: DutyRole; en: string; ar: string; dueInDays: number }
/** The tasks a child's package asks for this month. `period` makes each one unique: M = this group (= this month), L = this level, O = once. */
export function dutiesFor(features: Feature[], w: { groupId: string; levelId: string | null; lastMonth: boolean }): DutyPlan[] {
  const out: DutyPlan[] = []
  const add = (featureKey: string, per: Per | 'ONCE', role: DutyRole, en: string, ar: string) => {
    if (per === 'LEVEL' && !w.lastMonth && featureKey.startsWith('REPORT')) return // the end-of-level report belongs to the last month
    out.push({ featureKey, period: per === 'ONCE' ? 'O' : per === 'MONTH' ? `M:${w.groupId}` : `L:${w.levelId ?? w.groupId}`, role, en, ar, dueInDays: per === 'ONCE' ? 7 : per === 'MONTH' ? 21 : 28 })
  }
  for (const f of features) {
    if (f.key === 'REPORT') add('REPORT', f.per, 'TEACHER', f.per === 'MONTH' ? 'Send this month\'s report to the family' : 'Send the end-of-level report to the family', f.per === 'MONTH' ? 'ابعت تقرير الشهر لولي الأمر' : 'ابعت تقرير آخر المستوى لولي الأمر')
    if (f.key === 'CALL') for (let i = 1; i <= f.n; i++) add(`CALL${i}`, f.per, 'TEACHER', `Call the family${f.n > 1 ? ` (${i} of ${f.n})` : ''}`, `كلّم ولي الأمر${f.n > 1 ? ` (${i} من ${f.n})` : ''}`)
    if (f.key === 'CHALLENGES') add('CHALLENGES', 'MONTH', 'TEACHER', `Give ${f.n} extra challenge(s)`, `ادّيه ${arN(f.n, 'تحدي زيادة', 'تحديين زيادة', 'تحديات زيادة', 'تحدي زيادة')}`)
    if (f.key === 'FREE' && f.does !== 'TEXT') add(`FREE:${f.id}`, f.does, f.role!, f.text || f.textAr, f.textAr)
  }
  return out
}

// ── input ────────────────────────────────────────────────────────────────────
export const COLORS = ['slate', 'sky', 'emerald', 'amber', 'violet', 'rose'] as const
export const packageSchema = z.object({
  name: z.string().trim().min(2).max(60), nameAr: z.string().trim().max(60).nullish(),
  color: z.enum(COLORS).default('sky'), about: z.string().trim().max(300).nullish(), aboutAr: z.string().trim().max(300).nullish(),
  scopeType: z.enum(PACKAGE_SCOPES), scopeId: z.string().max(40).nullish(),
  monthly: z.number().min(0).max(1_000_000), levelPct: z.number().min(0).max(90).nullish(), freeEvery: z.number().int().min(2).max(500).nullish(),
  features: z.array(featureSchema).max(40), sortOrder: z.number().int().min(0).max(999).optional(),
}).refine((p) => ['ALL', 'PARTNERS'].includes(p.scopeType) === !p.scopeId, { message: 'Choose what the package is for · اختار الباقة لمين', path: ['scopeId'] })
export type PackageInput = z.infer<typeof packageSchema>

export interface FamilyPackageSettings { /** children of different packages may sit in one group (S2739) */ mix: boolean; /** the size used in the comparison when the package sets none */ compareGroup: number; compareInstructor: number }
export const DEFAULT_SETTINGS: FamilyPackageSettings = { mix: false, compareGroup: 8, compareInstructor: 1200 }
export const settingsSchema = z.object({ mix: z.boolean(), compareGroup: z.number().int().min(1).max(60), compareInstructor: z.number().min(0).max(1_000_000) }).partial()

/** The two drafts the owner starts from («بعدين هنقرر ونظبطها في السيستم»): numbers are placeholders, never open by themselves. */
export const TEMPLATES: PackageInput[] = [
  { name: 'Basic', nameAr: 'بيسك', color: 'sky', scopeType: 'PARTNERS', monthly: 0, levelPct: 10, features: [{ key: 'MAX_GROUP', n: 12 }, { key: 'MAKEUP', n: 1, per: 'LEVEL' }, { key: 'REPORT', per: 'LEVEL' }, { key: 'KIT_HOME', on: false }] },
  { name: 'Plus', nameAr: 'بلس', color: 'violet', scopeType: 'PARTNERS', monthly: 0, levelPct: 10, features: [{ key: 'MAX_GROUP', n: 8 }, { key: 'MAKEUP', n: 2, per: 'MONTH' }, { key: 'REPORT', per: 'MONTH' }, { key: 'CALL', n: 1, per: 'LEVEL' }, { key: 'KIT_HOME', on: true }, { key: 'CHALLENGES', n: 2 }, { key: 'TEAM_FIRST' }] },
]
