import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/**
 * Partners B4 (owner 11/12): the partner's health (green / yellow / red), what one partner brings in, the areas map with
 * exclusivity, the orderly ending and the instructors' transport allowance — the pure rules. No database here.
 */

export type Colour = 'GREEN' | 'YELLOW' | 'RED'
export interface HealthFacts {
  activeGroups: number
  /** attendance % of the last 30 days at its places (null = no sessions) */
  attendancePct: number | null
  /** days the oldest approved statement is late (0 = none) */
  lateDays: number
  /** requests waiting for us for more than 2 days */
  oldRequests: number
  /** open problems (both ways) */
  openIssues: number
  /** sessions the body disputed in the last 30 days */
  disputes: number
  /** nobody from the body opened the portal for long (S803) */
  asleep: boolean
  /** days until the running contract ends (null = open-ended or none) */
  contractDaysLeft: number | null
  hasContract: boolean
  newGroupsBlocked: boolean
}
export interface Reason { key: string; weight: number; en: string; ar: string }
export interface Health { score: number; colour: Colour; reasons: Reason[] }

/** One number 0–100 and the reasons behind it, worst first. Red below 50 or on a hard reason; yellow below 75. */
export function healthOf(f: HealthFacts): Health {
  const reasons: Reason[] = []
  const add = (key: string, weight: number, en: string, ar: string) => reasons.push({ key, weight, en, ar })
  if (f.newGroupsBlocked) add('BLOCKED', 40, 'New groups are stopped (money late for long)', 'الجروبات الجديدة موقوفة (فلوس متأخرة بقالها كتير)')
  if (f.lateDays >= 30) add('LATE_LONG', 35, `Money ${f.lateDays} days late`, `فلوس متأخرة ${arCount(f.lateDays, AR_NOUN.day)}`)
  else if (f.lateDays >= 7) add('LATE', 15, `Money ${f.lateDays} days late`, `فلوس متأخرة ${arCount(f.lateDays, AR_NOUN.day)}`)
  if (f.activeGroups === 0) add('NO_GROUPS', 30, 'No running group', 'مفيش جروب شغّال')
  if (f.attendancePct != null && f.attendancePct < 60) add('ATTENDANCE_LOW', 25, `Attendance ${f.attendancePct}%`, `الحضور ${f.attendancePct}%`)
  else if (f.attendancePct != null && f.attendancePct < 75) add('ATTENDANCE', 10, `Attendance ${f.attendancePct}%`, `الحضور ${f.attendancePct}%`)
  if (f.contractDaysLeft != null && f.contractDaysLeft < 0) add('CONTRACT_ENDED', 25, 'The contract ended', 'العقد خلص')
  else if (f.contractDaysLeft != null && f.contractDaysLeft <= 30) add('CONTRACT_ENDING', 10, `The contract ends in ${f.contractDaysLeft} day(s)`, `العقد بيخلص بعد ${arCount(f.contractDaysLeft, AR_NOUN.day)}`)
  if (!f.hasContract) add('NO_CONTRACT', 10, 'No contract on file', 'مفيش عقد متسجّل')
  if (f.oldRequests > 0) add('REQUESTS', Math.min(15, 5 * f.oldRequests), `${f.oldRequests} request(s) waiting for us for days`, `${f.oldRequests} طلب مستني ردّنا من أيام`)
  if (f.openIssues >= 3) add('ISSUES', 10, `${f.openIssues} open problems`, `${f.openIssues} مشاكل مفتوحة`)
  if (f.disputes >= 2) add('DISPUTES', 10, `${f.disputes} sessions disputed this month`, `${f.disputes} حصص معترض عليها الشهر ده`)
  if (f.asleep) add('ASLEEP', 10, 'Nobody opens the portal', 'محدش بيفتح البوابة')
  reasons.sort((a, b) => b.weight - a.weight)
  const score = Math.max(0, 100 - reasons.reduce((n, r) => n + r.weight, 0))
  const hard = reasons.some((r) => r.key === 'BLOCKED' || r.key === 'LATE_LONG' || r.key === 'CONTRACT_ENDED')
  return { score, colour: hard || score < 50 ? 'RED' : score < 75 ? 'YELLOW' : 'GREEN', reasons }
}
export const COLOUR_LABELS: Record<Colour, { en: string; ar: string }> = { GREEN: { en: 'Healthy', ar: 'سليم' }, YELLOW: { en: 'Needs a look', ar: 'محتاج متابعة' }, RED: { en: 'At risk', ar: 'في خطر' } }

// ── what a partner brings in (rough) ─────────────────────────────────────────
export interface ProfitFacts {
  /** paid by families for groups at its places, minus refunds */
  familyIncome: number
  /** statement payments: partner → us (+) and us → partner (−) */
  fromPartner: number
  toPartner: number
  /** sessions held × the group's per-session rate, where a rate is known */
  instructorCost: number
  /** sessions with no known rate (cost not counted) */
  sessionsWithoutRate: number
  transport: number
}
const r2 = (n: number) => Math.round(n * 100) / 100
export function profitOf(f: ProfitFacts) {
  const income = r2(f.familyIncome + f.fromPartner)
  const cost = r2(f.toPartner + f.instructorCost + f.transport)
  const net = r2(income - cost)
  return { income, cost, net, marginPct: income > 0 ? Math.round((net / income) * 100) : null, rough: f.sessionsWithoutRate > 0 }
}

// ── transport allowance (per place, per session an instructor goes there) ────
export type TransportMap = Record<string, number>
export function cleanTransport(raw: unknown): TransportMap {
  const out: TransportMap = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const n = Math.round(Number(v) * 100) / 100
    if (/^[a-z0-9]{10,40}$/i.test(k) && Number.isFinite(n) && n > 0 && n <= 5000) out[k] = n
  }
  return out
}
/** One trip a day: an instructor with two sessions at the same place on the same day gets one allowance. */
export function transportDue(visits: { teacherId: string; campusId: string; day: string }[], map: TransportMap) {
  const seen = new Set<string>()
  const byTeacher = new Map<string, { trips: number; amount: number }>()
  for (const v of visits) {
    const k = `${v.teacherId}|${v.campusId}|${v.day}`
    if (seen.has(k) || !map[v.campusId]) continue
    seen.add(k)
    const t = byTeacher.get(v.teacherId) ?? { trips: 0, amount: 0 }
    t.trips++; t.amount = r2(t.amount + map[v.campusId])
    byTeacher.set(v.teacherId, t)
  }
  return byTeacher
}

// ── areas: the map as a list, exclusivity, empty areas ───────────────────────
export const DEFAULT_AREAS = ['الدهار', 'السقالة', 'الكوثر', 'الممشى', 'الأحياء', 'مبارك', 'الحجاز', 'الجونة', 'سهل حشيش', 'مكادي', 'سفاجا']
export function cleanAreas(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : DEFAULT_AREAS
  const out = [...new Set(list.filter((a) => typeof a === 'string').map((a) => String(a ?? '').replace(/[<>]/g, '').trim().slice(0, 40)).filter((a) => a.length >= 2))].slice(0, 60)
  return out.length ? out : DEFAULT_AREAS
}
export interface AreaPartner { id: string; name: string; area: string | null; exclusive: boolean; kind: string; active: boolean }
/** Per area: who is there, exclusivity clashes (an exclusive partner + another of the SAME kind), and the areas with nobody. */
export function areaMap(partners: AreaPartner[], areas: string[]) {
  const live = partners.filter((p) => p.active)
  const names = [...new Set([...areas, ...live.map((p) => p.area).filter((a): a is string => !!a)])]
  const rows = names.map((area) => {
    const here = live.filter((p) => p.area === area)
    const clashes = here.filter((p) => p.exclusive).flatMap((p) => here.filter((o) => o.id !== p.id && o.kind === p.kind).map((o) => ({ exclusive: p.name, other: o.name })))
    return { area, partners: here.map((p) => ({ id: p.id, name: p.name, kind: p.kind, exclusive: p.exclusive })), clashes }
  })
  return { rows, empty: rows.filter((r) => !r.partners.length).map((r) => r.area), noArea: live.filter((p) => !p.area).map((p) => ({ id: p.id, name: p.name })) }
}
/** Would placing this partner here break someone's exclusivity (or its own)? */
export function exclusivityProblem(me: { id: string; kind: string; exclusive: boolean }, area: string | null, others: AreaPartner[]): string | null {
  if (!area) return null
  const here = others.filter((o) => o.active && o.id !== me.id && o.area === area && o.kind === me.kind)
  const holder = here.find((o) => o.exclusive)
  if (holder) return `«${holder.name}» has this area exclusively · «${holder.name}» واخد المنطقة دي حصري`
  if (me.exclusive && here.length) return `Another partner of the same kind is already in this area: «${here[0].name}» · فيه شريك تاني من نفس النوع في المنطقة دي: «${here[0].name}»`
  return null
}

// ── the orderly ending ───────────────────────────────────────────────────────
export interface EndingFacts { activeGroups: number; activeStudents: number; openStatements: number; openRequests: number; pendingCollections: number; accounts: number; waitingLeads: number; /** S2511: sessions held after the last statement (0 = nothing left to bill, or no deal) */ unbilledSessions?: number }
export interface EndStep { key: string; done: boolean; blocking: boolean; en: string; ar: string }
/** What must be finished before a partner is closed. The close itself is allowed only when no blocking step is open. */
export function endingSteps(f: EndingFacts): EndStep[] {
  return [
    { key: 'GROUPS', done: f.activeGroups === 0, blocking: true, en: `Move or finish its ${f.activeGroups} running group(s) (${f.activeStudents} students): move the students to another place, or end the group`, ar: `انقل أو اقفل الـ ${arCount(f.activeGroups, AR_NOUN.group)} الشغّالين (${arCount(f.activeStudents, AR_NOUN.student)}): انقل الطلاب لمكان تاني أو اقفل الجروب` },
    { key: 'STATEMENTS', done: f.openStatements === 0, blocking: true, en: `Settle its ${f.openStatements} open statement(s)`, ar: `قفّل كشوف الحساب المفتوحة (${f.openStatements})` },
    { key: 'COLLECTIONS', done: f.pendingCollections === 0, blocking: true, en: `Confirm or refuse ${f.pendingCollections} family payment(s) it noted`, ar: `أكّد أو ارفض ${f.pendingCollections} دفعة أهالي سجّلها` },
    { key: 'UNBILLED', done: !f.unbilledSessions, blocking: false, en: `Make the last statement: ${f.unbilledSessions ?? 0} session(s) were held after the latest one`, ar: `اعمل آخر كشف حساب: فيه ${arCount(f.unbilledSessions ?? 0, AR_NOUN.session)} بعد آخر كشف` },
    { key: 'REQUESTS', done: f.openRequests === 0, blocking: false, en: `Answer its ${f.openRequests} open request(s)`, ar: `رد على الـ ${f.openRequests} طلب المفتوحين` },
    { key: 'LEADS', done: f.waitingLeads === 0, blocking: false, en: `Call the ${f.waitingLeads} famil(ies) it sent us`, ar: `كلّم الـ ${f.waitingLeads} عيلة اللي بعتهم` },
  ]
}
export const canClose = (steps: EndStep[]) => steps.every((s) => s.done || !s.blocking)

// ── the contract draft per way of working ────────────────────────────────────
export type CoopKey = 'HOSTING' | 'PROGRAMME' | 'LICENCE' | 'REFERRAL' | 'SPONSOR' | 'EVENTS'
export const CONTRACT_TITLES: Record<CoopKey, string> = {
  HOSTING: 'عقد استضافة أنشطة TechNova', PROGRAMME: 'عقد تنفيذ برنامج TechNova داخل الجهة', LICENCE: 'عقد ترخيص منهج TechNova', REFERRAL: 'اتفاق ترشيح', SPONSOR: 'اتفاق رعاية مقاعد تعليمية', EVENTS: 'اتفاق تعاون في الفعاليات',
}
const COMMON = [
  'مدة العقد من {from} إلى {to}، ويتجدد باتفاق مكتوب قبل نهايته بـ 30 يوم.',
  'بيانات الأطفال وأولياء الأمور ملك لأصحابها: الطرف الثاني لا يطّلع إلا على ما تعرضه بوابة الشركاء، ولا يستخدمه في أي غرض آخر.',
  'كشف الحساب بين الطرفين يصدر شهرياً من نظام TechNova، ويُعتبر معتمداً إذا لم يُعترض عليه خلال {objectDays} أيام من إرساله.',
  'يجوز لأي طرف إنهاء العقد بإخطار مكتوب قبل 30 يوم، وتُستكمل الجروبات الجارية حتى نهاية دورتها أو يُنقل الطلاب لمكان آخر.',
  'أي خلاف يُحل ودياً أولاً، ثم أمام محاكم البحر الأحمر.',
]
const CLAUSES: Record<CoopKey, string[]> = {
  HOSTING: [
    'يوفّر الطرف الثاني قاعة مجهزة (تكييف، كهرباء، إنترنت، شاشة أو بروجكتور) في المواعيد المتفق عليها: {places}.',
    'TechNova توفّر المدربين والمنهج والأدوات وتسجّل الحضور، وتبلّغ الأهالي بأي تغيير.',
    'إذا تعذّر استخدام القاعة يبلّغ الطرف الثاني من بوابة الشركاء قبل الحصة بـ {noticeHours} ساعة على الأقل، وبحد أقصى {cancelPerMonth} حصص في الشهر، وتُعوَّض الحصة.',
    'المقابل المالي: {deal}.',
  ],
  PROGRAMME: [
    'تنفّذ TechNova برنامجها داخل الجهة للفصول والمواعيد المتفق عليها: {places}.',
    'تسلّم الجهة قوائم الفصول من بوابة الشركاء، وتلتزم بمواعيد الامتحانات والإجازات التي تبلّغها مسبقاً.',
    'تقدّم TechNova تقريراً شهرياً وتقرير أثر كل ترم (الحضور، الحصص، الشهادات، رأي الأهالي مجمّعاً).',
    'المقابل المالي: {deal}.',
  ],
  LICENCE: [
    'ترخّص TechNova للطرف الثاني استخدام منهجها ومنصتها داخل أماكنه فقط: {places}، دون حق النسخ أو إعادة الترخيص.',
    'مدربو الطرف الثاني يُعتمدون من TechNova قبل التدريس، وتحتفظ TechNova بحق مراجعة الجودة.',
    'يسجّل الطرف الثاني الحصص المنفّذة في بوابة الشركاء، وتُصدر الشهادات من نظام TechNova.',
    'المقابل المالي: {deal}.',
  ],
  REFERRAL: [
    'يرشّح الطرف الثاني عملاء لـ TechNova عن طريق اللينك / الكود الخاص به أو التسجيل من بوابة الشركاء.',
    'يُحتسب للطرف الثاني كل طالب سجّل عن طريقه واستمر {months} شهر على الأقل، بحافز {incentive} جنيه عن كل طالب.',
    'لا يحصّل الطرف الثاني أي مبالغ من العملاء باسم TechNova.',
  ],
  SPONSOR: [
    'يرعى الطرف الثاني عدد المقاعد المتفق عليه لأطفال تختارهم TechNova وفق معايير معلنة.',
    'تعرض TechNova للراعي تقدّم الأطفال بالاسم الأول فقط، ولا تشارك بيانات الأسر.',
    'يُذكر اسم الراعي في الشهادات والفعاليات بالطريقة المتفق عليها.',
    'قيمة الرعاية: {deal}.',
  ],
  EVENTS: [
    'يشارك الطرف الثاني في فعاليات TechNova بالدور المتفق عليه لكل فعالية (مكان، تنظيم، رعاية، ترشيح عائلات، إعلام).',
    'المقابل المالي لكل فعالية يُكتب قبلها ويظهر للطرفين في بوابة الشركاء، ويدخل كشف الحساب بعد قفل الفعالية.',
    'يُستخدم اسم وشعار كل طرف في دعاية الفعالية المشتركة فقط، وبموافقته.',
  ],
}
/** The draft's clauses for the ways of working of this partner, with the blanks filled. */
export function contractDraft(coops: CoopKey[], fill: Record<string, string>) {
  const put = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => fill[k] || '……………')
  const list = coops.length ? coops : (['HOSTING'] as CoopKey[])
  return {
    title: list.length === 1 ? CONTRACT_TITLES[list[0]] : 'عقد تعاون مع TechNova',
    sections: [...list.map((c) => ({ heading: CONTRACT_TITLES[c], clauses: CLAUSES[c].map(put) })), { heading: 'أحكام عامة', clauses: COMMON.map(put) }],
  }
}
