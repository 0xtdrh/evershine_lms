/**
 * Partners B1 (2026-12-11, docs/design-partner-portal.md): the pure rules of the partner system.
 * One journey for every body: 8 families → 5 ways of working together (a body may have several) → 9 programme shapes →
 * 3 roles. What the portal shows follows the WAY OF WORKING, never a setting somebody has to remember.
 */
import { cleanLayer, type Layer } from '@/lib/partners/settings-rules'

export const COOPS = ['HOSTING', 'PROGRAMME', 'LICENCE', 'REFERRAL', 'SPONSOR', 'EVENTS'] as const
export type Coop = (typeof COOPS)[number]
export const COOP_LABELS: Record<Coop, { en: string; ar: string; hintAr: string }> = {
  HOSTING: { en: 'Hosting', ar: 'استضافة', hintAr: 'بندرّس عندهم، والأهالي بيدفعوا' },
  PROGRAMME: { en: 'Buys a programme', ar: 'شراء برنامج', hintAr: 'الجهة نفسها بتشتري خدمة وبتدفع' },
  LICENCE: { en: 'Curriculum licence', ar: 'ترخيص المنهج', hintAr: 'مدرّسهم بيدرّس منهجنا' },
  REFERRAL: { en: 'Referral', ar: 'ترشيح', hintAr: 'بيجيبوا عائلات وياخدوا عمولة' },
  SPONSOR: { en: 'Sponsorship', ar: 'رعاية', hintAr: 'بيدفعوا عن أطفال في جروباتنا' },
  EVENTS: { en: 'Events only', ar: 'فعاليات بس', hintAr: 'مكان أو راعي أو شريك في فعالياتنا' },
}

export const CATEGORIES = ['EDUCATION', 'TOURISM', 'SPORT', 'COMPANY', 'COMMUNITY', 'GOVERNMENT', 'INTERNATIONAL', 'GROWTH'] as const
export type Category = (typeof CATEGORIES)[number]
export const CATEGORY_LABELS: Record<Category, { en: string; ar: string; examplesAr: string; coops: Coop[] }> = {
  EDUCATION: { en: 'Education', ar: 'تعليمية', examplesAr: 'سنتر، أكاديمية، مدرسة، حضانة، جامعة', coops: ['HOSTING', 'PROGRAMME'] },
  TOURISM: { en: 'Tourism & housing', ar: 'سياحة وسكن', examplesAr: 'فندق، منتجع، قرية سياحية، كمبوند', coops: ['PROGRAMME', 'HOSTING'] },
  SPORT: { en: 'Clubs', ar: 'رياضة ونوادي', examplesAr: 'نادي اجتماعي، نقابة، أكاديمية رياضية', coops: ['HOSTING'] },
  COMPANY: { en: 'Companies', ar: 'شركات', examplesAr: 'بترول، بنوك، شركات خاصة', coops: ['PROGRAMME', 'SPONSOR'] },
  COMMUNITY: { en: 'Community', ar: 'مجتمعية', examplesAr: 'جمعية خيرية، كنيسة، مسجد، مكتبة عامة', coops: ['SPONSOR', 'HOSTING'] },
  GOVERNMENT: { en: 'Government', ar: 'حكومية', examplesAr: 'مديرية التعليم، مركز شباب، قصر ثقافة', coops: ['PROGRAMME'] },
  INTERNATIONAL: { en: 'International & donors', ar: 'دولية ومانحين', examplesAr: 'منظمة دولية، مركز ثقافي، سفارة', coops: ['SPONSOR', 'PROGRAMME'] },
  GROWTH: { en: 'Growth partners', ar: 'شركاء نمو', examplesAr: 'أكاديمية في مدينة تانية، مكتبة، محل ألعاب، مؤثر', coops: ['LICENCE', 'REFERRAL'] },
}

/** the old `Partner.kind` → its family (so the six centres we have get a family without anybody typing it) */
export function categoryOfKind(kind: string | null | undefined): Category {
  switch (kind) {
    case 'COMPANY': return 'COMPANY'
    case 'GOVERNMENT': return 'GOVERNMENT'
    case 'NGO': return 'COMMUNITY'
    default: return 'EDUCATION'
  }
}

export function cleanCoops(raw: unknown, fallback: Coop[] = ['HOSTING']): Coop[] {
  const list = Array.isArray(raw) ? raw.filter((x): x is Coop => (COOPS as readonly string[]).includes(x as string)) : []
  const out = COOPS.filter((c) => list.includes(c))
  return out.length ? out : fallback
}

// ── programme shapes ─────────────────────────────────────────────────────────
export const SHAPES = ['GROUPS', 'IN_DAY', 'WORKSHOP', 'CAMP', 'TEAM', 'EVENT', 'ADULTS', 'SEATS', 'LICENCE'] as const
export type Shape = (typeof SHAPES)[number]
export const SHAPE_LABELS: Record<Shape, { en: string; ar: string; hintAr: string; coops: Coop[] }> = {
  GROUPS: { en: 'Groups by level', ar: 'جروبات بمستويات', hintAr: 'اشتراك شهري زي فرعنا', coops: ['HOSTING', 'PROGRAMME'] },
  IN_DAY: { en: 'Classes inside the day', ar: 'حصص جوّه اليوم', hintAr: 'الفصل كله وقت الدراسة', coops: ['PROGRAMME'] },
  WORKSHOP: { en: 'One-off workshop', ar: 'ورشة لمرة', hintAr: 'حصة واحدة كاملة', coops: ['PROGRAMME', 'HOSTING'] },
  CAMP: { en: 'Intensive camp', ar: 'معسكر مكثّف', hintAr: 'مستوى كامل في أيام ورا بعض', coops: ['PROGRAMME', 'HOSTING'] },
  TEAM: { en: 'Competition team', ar: 'فريق مسابقة', hintAr: 'تجهيز فريق لمسابقة', coops: ['PROGRAMME', 'SPONSOR'] },
  EVENT: { en: 'Event', ar: 'فعالية', hintAr: 'يوم عرض أو يوم تكنولوجيا', coops: ['PROGRAMME', 'HOSTING', 'SPONSOR', 'EVENTS'] },
  ADULTS: { en: 'Adults training', ar: 'تدريب كبار', hintAr: 'مدرسين أو موظفين', coops: ['PROGRAMME'] },
  SEATS: { en: 'Sponsored seats', ar: 'مقاعد مدعومة', hintAr: 'أطفال في جروباتنا والجهة بتدفع', coops: ['SPONSOR'] },
  LICENCE: { en: 'Licensed curriculum', ar: 'ترخيص منهج', hintAr: 'مدرّسينهم بمنهجنا', coops: ['LICENCE'] },
}
export const isShape = (v: unknown): v is Shape => (SHAPES as readonly string[]).includes(v as string)
export const isCoop = (v: unknown): v is Coop => (COOPS as readonly string[]).includes(v as string)
/** the shapes offered first for a body with these ways of working (the others stay available) */
export function shapesFor(coops: Coop[]): Shape[] {
  return SHAPES.filter((s) => SHAPE_LABELS[s].coops.some((c) => coops.includes(c)))
}
/** a camp is intensive: its groups ignore the waiting conditions of lessons (hole 2) */
export const shapeIsIntensive = (s: string | null | undefined) => s === 'CAMP'
/** the way of working a shape belongs to for this body */
export function coopOfShape(shape: Shape, coops: Coop[]): Coop {
  return SHAPE_LABELS[shape].coops.find((c) => coops.includes(c)) ?? SHAPE_LABELS[shape].coops[0]
}

// ── the three roles ──────────────────────────────────────────────────────────
export const PARTNER_ROLES = ['MANAGER', 'COORDINATOR', 'VIEWER'] as const
export type PartnerRole = (typeof PARTNER_ROLES)[number]
export const isPartnerRole = (v: unknown): v is PartnerRole => (PARTNER_ROLES as readonly string[]).includes(v as string)
export const ROLE_LABELS: Record<PartnerRole, { en: string; ar: string; hintAr: string }> = {
  MANAGER: { en: 'Manager', ar: 'مدير', hintAr: 'كل حاجة + الفلوس والعقود + الحسابات' },
  COORDINATOR: { en: 'Coordinator', ar: 'منسق', hintAr: 'الشغل اليومي من غير فلوس' },
  VIEWER: { en: 'Viewer', ar: 'متابع', hintAr: 'قراءة بس' },
}
/** the role's name in the words of the body (same rights, another word) */
export function roleNameAr(role: PartnerRole, kind: string | null | undefined): string {
  if (role === 'MANAGER') return kind === 'CENTER' || kind === 'ACADEMY' ? 'صاحب السنتر' : kind === 'NURSERY' ? 'المديرة' : 'المدير'
  if (role === 'COORDINATOR') return kind === 'CENTER' || kind === 'ACADEMY' ? 'السكرتيرة' : kind === 'NURSERY' ? 'المشرفة' : 'المنسق'
  return kind === 'SCHOOL' ? 'مدرس الفصل' : 'متابع'
}
export const seesMoney = (role: PartnerRole) => role === 'MANAGER'
/** security night 25/12: a manager of ONE branch has no people screen (S2422), so the accounts API says no too */
export const managesPeople = (role: PartnerRole, places?: string[] | null) => role === 'MANAGER' && !places?.length
export const canWrite = (role: PartnerRole) => role !== 'VIEWER'

// ── portal screens by the way of working ─────────────────────────────────────
export const SCREENS = ['home', 'groups', 'today', 'requests', 'register', 'referral', 'seats', 'events', 'extras', 'collect', 'money', 'reports', 'people', 'start'] as const
export type Screen = (typeof SCREENS)[number]
export const SCREEN_LABELS: Record<Screen, { en: string; ar: string }> = {
  home: { en: 'Home', ar: 'الرئيسية' },
  groups: { en: 'Programmes & groups', ar: 'البرامج والجروبات' },
  today: { en: 'Today', ar: 'النهارده' },
  referral: { en: 'Your link', ar: 'اللينك بتاعك' },
  seats: { en: 'Sponsored children', ar: 'الأطفال المدعومين' },
  events: { en: 'Events', ar: 'الفعاليات' },
  extras: { en: 'Extras', ar: 'الإضافات' },
  requests: { en: 'Requests', ar: 'الطلبات' },
  register: { en: 'Registration', ar: 'التسجيل' },
  reports: { en: 'Reports', ar: 'التقارير' },
  collect: { en: 'Family payments', ar: 'تحصيل الأهالي' },
  money: { en: 'Money', ar: 'الفلوس' },
  people: { en: 'People', ar: 'الحسابات' },
  start: { en: 'First week', ar: 'أول أسبوع' },
}
const TEACHING: Coop[] = ['HOSTING', 'PROGRAMME', 'LICENCE']
export const teaches = (coops: Coop[]) => coops.some((c) => TEACHING.includes(c))
/** Which screens this person gets. A referral body has one screen; a sponsor reads only; people = the manager. */
export function screensFor(coops: Coop[], role: PartnerRole, extra: { money?: boolean; collect?: boolean; events?: boolean; addons?: boolean; branch?: boolean } = {}): Screen[] {
  const out: Screen[] = ['home']
  if (teaches(coops)) out.push('groups', 'today', 'requests')
  // B3: children the body sends us, notices from us, a request to us — every body (a partner of events only has the events)
  if (coops.some((c) => c !== 'EVENTS')) out.push('register')
  if (coops.includes('REFERRAL')) out.push('referral')
  if (coops.includes('SPONSOR')) out.push('seats')
  if (extra.events || coops.includes('EVENTS')) out.push('events')
  // S2426: extras with ready prices (workshop, competition, extra session, kit…) — when the catalog offers this kind something
  if (extra.addons && role !== 'VIEWER') out.push('extras')
  // B2-b: family payments, only while the deal says the body collects (the server decides: `extra.collect`)
  if (extra.collect && role !== 'VIEWER') out.push('collect')
  // B2: the statements between us — the manager of a body that has a deal (the server decides: `extra.money`)
  if (extra.money && role === 'MANAGER') out.push('money')
  // B3: the month and term reports of a body we teach at
  if (teaches(coops)) out.push('reports')
  if (managesPeople(role)) out.push('people')
  out.push('start')
  // S2422 (owner 24/12): a person of one branch gets only the screens that know about branches (the rest are the partner's as a whole)
  const BRANCH_SAFE: Screen[] = ['home', 'groups', 'today', 'requests', 'money', 'reports', 'extras', 'start']
  return extra.branch ? out.filter((s) => BRANCH_SAFE.includes(s)) : out
}

// ── the check before the start ───────────────────────────────────────────────
export interface CheckDef { key: string; ar: string; en: string; coops: Coop[] | 'ALL'; auto?: 'CONTRACT' | 'DEAL' | 'PLACE' | 'PROGRAMME' | 'PEOPLE' }
const NOT_EVENTS: Coop[] = ['HOSTING', 'PROGRAMME', 'LICENCE', 'REFERRAL', 'SPONSOR']
/** a partner of events only needs no contract, deal or programme: each event carries its own agreement */
export const SETUP_CHECKS: CheckDef[] = [
  { key: 'CONTRACT', ar: 'العقد اتسجّل', en: 'The contract is recorded', coops: NOT_EVENTS, auto: 'CONTRACT' },
  { key: 'DEAL', ar: 'الاتفاق المالي اتكتب', en: 'The money deal is written', coops: NOT_EVENTS, auto: 'DEAL' },
  { key: 'PROGRAMME', ar: 'فيه برنامج واحد على الأقل', en: 'At least one programme', coops: NOT_EVENTS, auto: 'PROGRAMME' },
  { key: 'PEOPLE', ar: 'فيه حساب مدير عند الجهة', en: 'The body has a manager account', coops: 'ALL', auto: 'PEOPLE' },
  { key: 'PLACE', ar: 'المكان اتضاف', en: 'The place is added', coops: ['HOSTING', 'PROGRAMME', 'LICENCE'], auto: 'PLACE' },
  { key: 'ROOMS', ar: 'القاعة والأوقات المتاحة اتأكدنا منها', en: 'Room and free times confirmed', coops: ['HOSTING', 'PROGRAMME'] },
  { key: 'KIT', ar: 'العُدّة والأجهزة جاهزة في المكان', en: 'Kits and devices are ready there', coops: ['HOSTING', 'PROGRAMME', 'LICENCE'] },
  { key: 'TRAINED', ar: 'مدرّسهم خلص التدريب', en: 'Their teacher finished the training', coops: ['LICENCE'] },
  { key: 'LINK', ar: 'لينك الترشيح اتبعت له', en: 'The referral link was sent', coops: ['REFERRAL'] },
  { key: 'SEATS', ar: 'عدد المقاعد والمعايير اتفقنا عليهم', en: 'Seats and criteria agreed', coops: ['SPONSOR'] },
]
export function checksFor(coops: Coop[]): CheckDef[] {
  return SETUP_CHECKS.filter((c) => c.coops === 'ALL' || c.coops.some((x) => coops.includes(x)))
}
export interface CheckFacts { contracts: number; deals: number; places: number; programmes: number; managers: number }
/** The state of every check: automatic ones from the facts, the rest from the ticks. */
export function checkStates(coops: Coop[], facts: CheckFacts, ticked: Set<string>) {
  const auto: Record<NonNullable<CheckDef['auto']>, boolean> = {
    CONTRACT: facts.contracts > 0, DEAL: facts.deals > 0, PLACE: facts.places > 0, PROGRAMME: facts.programmes > 0, PEOPLE: facts.managers > 0,
  }
  const rows = checksFor(coops).map((c) => ({ key: c.key, ar: c.ar, en: c.en, auto: !!c.auto, done: c.auto ? auto[c.auto] : ticked.has(c.key) }))
  return { rows, done: rows.filter((r) => r.done).length, total: rows.length, ready: rows.every((r) => r.done) }
}

// ── S793: «first week» for the partner's own people ──────────────────────────
export interface WeekStep { key: string; ar: string; en: string; screen: Screen; auto?: 'OPENED_GROUPS' | 'OPENED_TODAY' | 'ADDED_PERSON' | 'OPENED_REFERRAL' | 'OPENED_SEATS' }
export function weekSteps(coops: Coop[], role: PartnerRole): WeekStep[] {
  const out: WeekStep[] = [{ key: 'WEEK:TOUR', ar: 'شوف الرئيسية: كل حاجة عنك في صفحة واحدة', en: 'Look at the home page', screen: 'home' }]
  if (teaches(coops)) {
    out.push({ key: 'WEEK:GROUPS', ar: 'افتح جروب وشوف طلابه وحضورهم', en: 'Open a group and see its students', screen: 'groups', auto: 'OPENED_GROUPS' })
    out.push({ key: 'WEEK:TODAY', ar: 'افتح «النهارده» وقت حصة وشوفها بتتسجّل', en: 'Open «Today» during a session', screen: 'today', auto: 'OPENED_TODAY' })
  }
  if (coops.includes('LICENCE') && canWrite(role)) out.push({ key: 'WEEK:FIRST', ar: 'سجّل أول حصة عملها مدرّسكم', en: 'Record your teacher’s first session', screen: 'today' })
  if (coops.includes('REFERRAL')) out.push({ key: 'WEEK:LINK', ar: 'خد اللينك وشاركه مع أول عيلة', en: 'Take the link and share it', screen: 'referral', auto: 'OPENED_REFERRAL' })
  if (coops.includes('SPONSOR')) out.push({ key: 'WEEK:SEATS', ar: 'شوف الأطفال اللي بتدعمهم وحضورهم', en: 'See the children you sponsor', screen: 'seats', auto: 'OPENED_SEATS' })
  if (coops.includes('EVENTS')) out.push({ key: 'WEEK:EVENTS', ar: 'شوف فعالياتك واقترح واحدة', en: 'See your events and propose one', screen: 'events' })
  if (managesPeople(role)) out.push({ key: 'WEEK:PEOPLE', ar: 'ضيف حساب لحد من عندك (زي منسق أو مدرّس فصل)', en: 'Add an account for one of your people', screen: 'people', auto: 'ADDED_PERSON' })
  return out
}

// ── S803: «the portal is asleep» ─────────────────────────────────────────────
export const SLEEP_DAYS = 14
/** Asleep = has portal accounts and none of them opened it for `days` (or ever, `days` after the first account). */
export function portalAsleep(o: { accounts: number; lastSeenAt: Date | null; firstAccountAt: Date | null; now: Date; days?: number }): { asleep: boolean; days: number | null } {
  if (!o.accounts) return { asleep: false, days: null }
  const from = o.lastSeenAt ?? o.firstAccountAt
  if (!from) return { asleep: false, days: null }
  const days = Math.floor((o.now.getTime() - from.getTime()) / 86_400_000)
  return { asleep: days >= (o.days ?? SLEEP_DAYS), days }
}
/** Tell us again only after another full period. */
export function sleepAlertDue(asleep: boolean, lastAlertAt: Date | null, now: Date, days = SLEEP_DAYS): boolean {
  return asleep && (!lastAlertAt || now.getTime() - lastAlertAt.getTime() >= days * 86_400_000)
}

// ── small helpers ────────────────────────────────────────────────────────────
/** A partner person never sees a family name in full when the rule says so; default = the full name of the child. */
export function childName(first: string, last: string | null | undefined): string {
  return `${first} ${last ?? ''}`.trim()
}
/** First name + the family initial («Ahmed M.»): for a body that is not where the child studies (a sponsor). */
export function shortChildName(first: string, last: string | null | undefined): string {
  const l = (last ?? '').trim()
  return l ? `${first} ${[...l][0]}.` : first
}
export function attendancePct(present: number, total: number): number | null {
  return total > 0 ? Math.round((present / total) * 100) : null
}
/** How our instructor is shown to the partner: «TechNova instructor» unless the partner's switch asks for the first name. */
export function trainerLabel(firstName: string | null | undefined, showFirstName: boolean): { en: string; ar: string } {
  return showFirstName && firstName ? { en: firstName, ar: firstName } : { en: 'TechNova instructor', ar: 'مدرب TechNova' }
}
export const ownTrainerLabel = (firstName: string) => ({ en: `Your teacher ${firstName}`, ar: `مدرّسكم: ${firstName}` })
export interface PartnerSwitches { /** W20: families from this partner's link see TechNova branches too */ showOurBranches?: boolean; showTrainerName?: boolean; official?: boolean; noNames?: boolean; seasonal?: boolean; cancelRule?: 'ASK' | 'DIRECT' | 'CLOSED'; sleepDays?: number
  /** S2411: this partner's own layer of the partner settings (only what differs from the company / its kind) */
  reports?: Layer['reports']; attendance?: Layer['attendance'] }
export function cleanSwitches(raw: unknown): PartnerSwitches {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const days = Number(o.sleepDays)
  return {
    showOurBranches: o.showOurBranches === true, showTrainerName: o.showTrainerName === true, official: o.official === true, noNames: o.noNames === true, seasonal: o.seasonal === true,
    cancelRule: o.cancelRule === 'DIRECT' || o.cancelRule === 'CLOSED' ? o.cancelRule : 'ASK',
    ...(Number.isFinite(days) && days >= 3 && days <= 90 && { sleepDays: Math.round(days) }),
    ...cleanLayer(o),
  }
}

// ── ش1 (owner 16/12): who pays for a programme, and whether its families get the automatic messages ──
/** FAMILY = families pay TechNova (invoices as at our branch) · BODY = the school / nursery pays (no family invoices) · FREE */
export const PAYERS = ['FAMILY', 'BODY', 'FREE', 'SCHOOL', 'EITHER'] as const
export type Payer = (typeof PAYERS)[number]
export const isPayer = (v: unknown): v is Payer => (PAYERS as readonly string[]).includes(v as string)
export const PAYER_LABELS: Record<Payer, { en: string; ar: string; hintAr: string }> = {
  FAMILY: { en: 'Families pay us', ar: 'الأهالي بيدفعوا لينا', hintAr: 'فواتير للأهالي زي فرعنا' },
  BODY: { en: 'The body pays', ar: 'الجهة بتدفع', hintAr: 'مفيش فواتير ولا تذكير للأهالي — الحساب على كشف الجهة' },
  FREE: { en: 'Free', ar: 'مجاناً', hintAr: 'مفيش فواتير خالص' },
  // schools part هـ (owner 16/12 answer 7): families may pay the body — or either side
  SCHOOL: { en: 'Families pay the body', ar: 'الأهالي بيدفعوا للجهة', hintAr: 'فاتورة «للتسجيل» بس: الجهة تعلّم «اتدفع» من البوابة، ومفيش تذكير ولا «متأخر» مننا' },
  EITHER: { en: 'Families pay us or the body', ar: 'الأهالي بيدفعوا لينا أو للجهة', hintAr: 'فواتير عادية، والجهة تقدر تعلّم دفعة اتدفعت عندها' },
}
/** schools part هـ: who the families of a programme pay — null = TechNova (copied onto the groups as ClassSection.payTo). */
export const payToOf = (payer: string | null | undefined): 'SCHOOL' | 'BOTH' | null => (payer === 'SCHOOL' ? 'SCHOOL' : payer === 'EITHER' ? 'BOTH' : null)
/** the shapes taught inside the body's own day / time: families get no «renew?», «we miss you», group rules or pickup screens */
export const QUIET_SHAPES: readonly string[] = ['IN_DAY', 'WORKSHOP', 'CAMP', 'EVENT', 'ADULTS', 'LICENCE']
export const familyMessagesByShape = (shape: string | null | undefined) => !QUIET_SHAPES.includes(shape ?? '')
/** The two flags copied onto every group of the programme (ClassSection.familyBilled / familyMessages). */
export function groupFlags(p: { payer?: string | null; shape?: string | null; familyMessages?: boolean | null } | null) {
  if (!p) return { familyBilled: true, familyMessages: true, payTo: null }
  return {
    familyBilled: !p.payer || p.payer === 'FAMILY' || p.payer === 'SCHOOL' || p.payer === 'EITHER',
    payTo: payToOf(p.payer),
    familyMessages: typeof p.familyMessages === 'boolean' ? p.familyMessages : familyMessagesByShape(p.shape),
  }
}
