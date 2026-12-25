/**
 * Events batch 3 (owner 19/12, docs/design-events.md §16 + §20) — PURE rules of the marketing kit: the channels and their
 * links, the texts per audience (S1268-S1269), the seats line that changes by itself (S1272), the posting plan (S1271), the one
 * offer a booking gets, the questions (S1274), and who is told about an event and how often (S1280, S1293).
 * Tests: tests/event-marketing-rules.test.ts. Engines: ./marketing.ts, ./invites.ts. No price is ever written in a text or a design.
 */
import { realDay } from '@/lib/validation/day'
import { z } from 'zod'

// ── channels and versions ───────────────────────────────────────────────────

export const CHANNELS = ['FB', 'IG', 'WA', 'TT', 'PRINT', 'SCHOOL'] as const
export const CHANNEL_NAME: Record<string, { en: string; ar: string; icon: string }> = {
  FB: { en: 'Facebook', ar: 'فيسبوك', icon: '📘' }, IG: { en: 'Instagram', ar: 'إنستجرام', icon: '📸' }, WA: { en: 'WhatsApp', ar: 'واتساب', icon: '💬' },
  TT: { en: 'TikTok', ar: 'تيك توك', icon: '🎵' }, PRINT: { en: 'Printed', ar: 'المطبوعات', icon: '🖨️' }, SCHOOL: { en: 'Schools', ar: 'المدارس', icon: '🏫' },
}
export type Variant = 'A' | 'B'
/** A channel the team may add: a built-in one, our own (X-<name>) or a partner (PARTNER:<id>). REF:<family code>, GP:<child code> and PORTAL are made by the system. */
export const CHANNEL_RE = /^(FB|IG|WA|TT|PRINT|SCHOOL|X-[a-z0-9-]{1,24}|PARTNER:[a-z0-9]{10,30})$/
export const ownChannel = (name: string) => `X-${name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24)}`
/** What the link carries in ?src= and the booking keeps in `channel`: the channel, with «.B» for the second version. */
export const srcOf = (channel: string, variant: Variant = 'A') => (variant === 'B' ? `${channel}.B` : channel)
export function readSrc(src: string | null | undefined): { channel: string; variant: Variant } | null {
  const s = (src ?? '').trim()
  if (!s || s.length > 40 || !/^[\w\-.:]+$/.test(s)) return null
  return s.endsWith('.B') ? { channel: s.slice(0, -2), variant: 'B' } : { channel: s, variant: 'A' }
}

// ── what is kept on the event ───────────────────────────────────────────────

export const AUDIENCE_KEYS = ['PARENTS', 'TEENS', 'SCHOOLS', 'TOURISTS'] as const
export type AudienceKey = (typeof AUDIENCE_KEYS)[number]
/** the moments that bring an event to the right child (S1293) */
export const MOMENTS = ['LEVEL_DONE', 'AT_RISK', 'WIN_BACK', 'WAITING', 'BIRTHDAY', 'NOT_CONTINUING', 'DAY_OFF'] as const
export type Moment = (typeof MOMENTS)[number]

const t = (n: number) => z.string().trim().max(n)
const pct = z.number().int().min(0).max(50)
const ownText = z.object({ short: t(600).optional(), long: t(3000).optional() })
export const marketingSchema = z.object({
  /** the team's own words; a missing one is written by the system */
  texts: z.object({ PARENTS: ownText.optional(), TEENS: ownText.optional(), SCHOOLS: ownText.optional(), TOURISTS: ownText.optional() }).optional(),
  headlineAr: t(90).optional(),
  headlineEn: t(90).optional(),
  /** S1257: a second version — another headline and / or an offer for who comes by its links */
  versionB: z.object({ on: z.boolean(), headlineAr: t(90).optional(), headlineEn: t(90).optional(), offerPct: pct.optional() }).optional(),
  tags: z.array(t(40)).max(15).optional(),
  reel: t(1500).optional(),
  earlyPct: pct.optional(),
  earlyUntil: realDay().nullish(),
  /** null = the company's setting */
  friendPct: pct.nullish(),
  winBackPct: pct.optional(),
  /** children's photos of past events chosen for the page and the designs: <attendeeId>:<n> (shown only while the family agrees) */
  photos: z.array(z.string().regex(/^[a-z0-9]{10,40}:\d{1,2}$/)).max(8).optional(),
  faq: z.array(z.object({ qAr: t(200).min(3), aAr: t(1000).min(1), qEn: t(200).optional(), aEn: t(1000).optional() })).max(15).optional(),
  moments: z.array(z.enum(MOMENTS)).max(MOMENTS.length).optional(),
  /** the «now» strip on the family's pages (S1298); missing = on */
  bar: z.boolean().optional(),
  /** S1294: the lesson that opens for our students who came */
  lesson: z.object({ levelId: z.string().max(40), number: z.number().int().min(1).max(200) }).nullish(),
})
export type Marketing = z.infer<typeof marketingSchema>
export function marketingOf(raw: unknown): Marketing {
  const r = marketingSchema.safeParse(raw ?? {})
  if (r.success) return r.data
  // one bad old field never hides the rest
  const out: Record<string, unknown> = {}
  for (const [k, s] of Object.entries(marketingSchema.shape)) {
    const v = (s as z.ZodTypeAny).safeParse((raw as Record<string, unknown> | null)?.[k])
    if (v.success && v.data !== undefined) out[k] = v.data
  }
  return out as Marketing
}

// ── company settings ────────────────────────────────────────────────────────

export interface MarketingSettings {
  /** make the posting tasks when an event is published */
  posts: boolean
  /** «only N seats left» starts here */
  seatsAt: number
  /** the strip shows this many days before the event */
  barDays: number
  /** one family gets at most this many invitations in 7 days */
  weeklyMax: number
  /** a friend's discount on the event itself (0 = none) */
  friendPct: number
  rules: Record<Moment, boolean>
}
export const MARKETING_DEFAULTS: MarketingSettings = {
  posts: true, seatsAt: 5, barDays: 7, weeklyMax: 2, friendPct: 0,
  rules: { LEVEL_DONE: true, AT_RISK: true, WIN_BACK: true, WAITING: true, BIRTHDAY: true, NOT_CONTINUING: true, DAY_OFF: true },
}
const on = z.boolean()
export const marketingSettingsSchema = z.object({
  posts: on, seatsAt: z.number().int().min(1).max(50), barDays: z.number().int().min(1).max(30), weeklyMax: z.number().int().min(1).max(7), friendPct: pct,
  rules: z.object({ LEVEL_DONE: on, AT_RISK: on, WIN_BACK: on, WAITING: on, BIRTHDAY: on, NOT_CONTINUING: on, DAY_OFF: on }),
})
/** A saved value that no longer passes falls back to its default, the others stay. */
export function cleanMarketingSettings(raw: unknown): MarketingSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const rules = { ...MARKETING_DEFAULTS.rules }
  for (const m of MOMENTS) { const v = (r.rules as Record<string, unknown> | undefined)?.[m]; if (typeof v === 'boolean') rules[m] = v }
  const out: Record<string, unknown> = { ...MARKETING_DEFAULTS }
  for (const [k, s] of Object.entries(marketingSettingsSchema.shape)) {
    const v = (s as z.ZodTypeAny).safeParse(r[k])
    if (v.success) out[k] = v.data
  }
  return { ...(out as unknown as MarketingSettings), rules }
}

// ── the seats line (S1272) ──────────────────────────────────────────────────

/** Arabic counting: مكان واحد · مكانين · 3 أماكن · 11 مكان */
export const seatsAr = (n: number) => (n === 1 ? 'مكان واحد' : n === 2 ? 'مكانين' : n <= 10 ? `${n} أماكن` : `${n} مكان`)
export type SeatState = 'OPEN' | 'FEW' | 'FULL' | 'WAIT'
export function seatState(left: number | null, seatsAt: number, waitingList: boolean): SeatState {
  if (left === null) return 'OPEN'
  if (left <= 0) return waitingList ? 'WAIT' : 'FULL'
  return left <= seatsAt ? 'FEW' : 'OPEN'
}
export function seatsLine(left: number | null, seatsAt: number, waitingList: boolean): { en: string; ar: string } | null {
  switch (seatState(left, seatsAt, waitingList)) {
    case 'FEW': return { en: left === 1 ? 'Only 1 seat left' : `Only ${left} seats left`, ar: `باقي ${seatsAr(left!)} بس` }
    case 'WAIT': return { en: 'Full — join the waiting list', ar: 'كملت — ادخل قائمة الانتظار' }
    case 'FULL': return { en: 'Fully booked', ar: 'كملت' }
    default: return null
  }
}

// ── offers: one per booking, the biggest ────────────────────────────────────

export type OfferWhy = 'EARLY' | 'FRIEND' | 'WIN_BACK' | 'VERSION_B'
export const earlyOn = (m: Marketing, today: string) => !!(m.earlyPct && m.earlyUntil && today <= m.earlyUntil)
export function bestOffer(m: Marketing, f: { today: string; friendPct: number; winBackPct: number; variant: Variant }): { pct: number; why: OfferWhy } | null {
  const all: { pct: number; why: OfferWhy }[] = [
    { pct: earlyOn(m, f.today) ? m.earlyPct! : 0, why: 'EARLY' },
    { pct: f.friendPct, why: 'FRIEND' },
    { pct: f.winBackPct, why: 'WIN_BACK' },
    { pct: f.variant === 'B' && m.versionB?.on ? m.versionB.offerPct ?? 0 : 0, why: 'VERSION_B' },
  ]
  return all.filter((x) => x.pct > 0).sort((a, b) => b.pct - a.pct)[0] ?? null
}
export const cut = (amount: number, p: number) => Math.round(amount * (100 - p)) / 100

// ── the posting plan (S1271) ────────────────────────────────────────────────

export const POSTS = ['ANNOUNCE', 'REMIND', 'LAST_SEATS', 'TOMORROW', 'LIVE', 'RECAP'] as const
export type PostKind = (typeof POSTS)[number] | 'SEATS' | 'EARLY'
export const POST_NAME: Record<PostKind, { en: string; ar: string }> = {
  ANNOUNCE: { en: 'Announce the event', ar: 'إعلان الفعالية' }, REMIND: { en: 'Reminder post', ar: 'بوست تذكير' }, LAST_SEATS: { en: '«Last seats» post', ar: 'بوست «آخر أماكن»' },
  TOMORROW: { en: '«It is tomorrow» post', ar: 'بوست «بكرة»' }, LIVE: { en: 'Story / live from the event', ar: 'ستوري / لايف من الفعالية' }, RECAP: { en: 'Photos and a thank-you after it', ar: 'ملخص وصور وشكر بعدها' },
  SEATS: { en: 'Few seats left: post it now', ar: 'الأماكن قرّبت تخلص: انشرها دلوقتي' }, EARLY: { en: 'The early offer ends soon: post it', ar: 'خصم الحجز المبكر قرّب يخلص: انشره' },
}
const BEFORE: Record<(typeof POSTS)[number], number> = { ANNOUNCE: 14, REMIND: 7, LAST_SEATS: 3, TOMORROW: 1, LIVE: 0, RECAP: 0 }
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
/** Published late: the announcement is today, and the posts whose day passed (or is the announcement's day) are left out. */
export function postPlan(first: string, last: string, today: string): { kind: (typeof POSTS)[number]; due: string }[] {
  const announce = addDays(first, -BEFORE.ANNOUNCE) < today ? today : addDays(first, -BEFORE.ANNOUNCE)
  return POSTS.map((kind) => ({ kind, due: kind === 'ANNOUNCE' ? announce : kind === 'RECAP' ? addDays(last, 1) : addDays(first, -BEFORE[kind]) }))
    .filter((p) => p.kind === 'ANNOUNCE' || p.due > announce || (p.kind === 'LIVE' && p.due >= today))
}

// ── texts (S1269) ───────────────────────────────────────────────────────────

interface Ages { ageFrom: number | null; ageTo: number | null }
export interface Facts extends Ages {
  kind: string; titleAr: string; titleEn: string; aboutAr: string | null; aboutEn: string | null
  whenAr: string; whenEn: string; placeAr: string; placeEn: string
  seats: { en: string; ar: string } | null; early: { pct: number; until: string } | null
}
export const agesAr = (f: Ages) => (f.ageFrom && f.ageTo ? `من ${f.ageFrom} لـ ${f.ageTo} سنة` : f.ageFrom ? `من ${f.ageFrom} سنين وطالع` : f.ageTo ? `لحد ${f.ageTo} سنة` : '')
export const agesEn = (f: Ages) => (f.ageFrom && f.ageTo ? `Ages ${f.ageFrom}–${f.ageTo}` : f.ageFrom ? `Ages ${f.ageFrom}+` : f.ageTo ? `Up to age ${f.ageTo}` : '')
export const dayMonth = (d: string, ar: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })
const clip = (s: string, n: number) => { const x = s.split(/\n/)[0].trim(); return x.length > n ? `${x.slice(0, n - 1).trimEnd()}…` : x }
const join = (...xs: (string | false | null | undefined)[]) => xs.filter((x) => x !== false && x !== null && x !== undefined).join('\n').replace(/\n{3,}/g, '\n\n')

const OPENING: Record<AudienceKey, string> = {
  PARENTS: 'ابنك بيحب يفك ويركّب ويسأل «ليه؟»… ده يومه! 🤖',
  TEENS: 'جاهز تبني حاجة بإيدك وتشغّلها قدام صحابك؟ ⚡',
  SCHOOLS: 'السادة إدارة المدرسة، تحية طيبة من TechNova 👋',
  TOURISTS: 'On holiday in Hurghada with the kids? Give them a day they will talk about at home 🤖',
}
const ASK: Record<AudienceKey, string> = { PARENTS: 'احجزوا من هنا 👇', TEENS: 'احجز مكانك 👇', SCHOOLS: 'التفاصيل وحجز الطلاب من هنا 👇', TOURISTS: 'Book here 👇' }
const WHY: Record<AudienceKey, string> = {
  PARENTS: '✅ تجربة عملية بإيديهم، مش محاضرة\n✅ فريق TechNova معاهم طول الوقت\n✅ الطفل بيتسلّم بكود استلام بس',
  TEENS: '✅ هتشتغل بإيدك من أول دقيقة\n✅ تيجي لوحدك أو مع صحابك',
  SCHOOLS: '✅ نشاط عملي مناسب لسن الطلاب\n✅ فريق متخصص ومسؤول عن الطلاب طول الوقت\n✅ نقدر ننسّق يوم خاص لطلاب المدرسة',
  TOURISTS: '✅ Hands-on: they do it themselves\n✅ Our team is with them all the time\n✅ Children are handed over only with a pickup code',
}

/** A ready text without any price. The link is the last line, so WhatsApp shows the page. */
export function textFor(a: AudienceKey, size: 'short' | 'long', f: Facts, link: string, headline?: { en?: string; ar?: string }, post?: PostKind): string {
  const ar = a !== 'TOURISTS'
  const title = ar ? headline?.ar || f.titleAr : headline?.en || f.titleEn
  if (post === 'RECAP') return join(ar ? '💙 شكرًا لكل اللي كانوا معانا!' : '💙 Thank you to everyone who came!', title, ar ? 'استنّونا في الفعالية الجاية 👇' : 'See you at the next one 👇', link)
  const place = ar ? f.placeAr : f.placeEn
  const ages = ar ? agesAr(f) : agesEn(f)
  const facts = [`📅 ${ar ? f.whenAr : f.whenEn}`, place && `📍 ${place}`, ages && `👧👦 ${ages}`].filter(Boolean) as string[]
  const offers = [
    f.seats && `🔥 ${ar ? f.seats.ar : f.seats.en}`,
    f.early && (ar ? `🎁 خصم ${f.early.pct}% للي يحجز لحد ${dayMonth(f.early.until, true)}` : `🎁 ${f.early.pct}% off if you book by ${dayMonth(f.early.until, false)}`),
  ].filter(Boolean) as string[]
  const lead = post === 'TOMORROW' ? (ar ? '⏰ بكرة!' : '⏰ Tomorrow!') : null
  if (size === 'short') return join(lead, `✨ ${title}`, ...facts, ...offers, ASK[a], link)
  const about = (ar ? f.aboutAr : f.aboutEn)?.trim()
  return join(lead, OPENING[a], '', `✨ ${title}`, about ? clip(about, 400) : null, '', ...facts, '', WHY[a], '', ...offers, offers.length ? '' : null, ASK[a], link)
}

const BASE_TAGS = { ar: ['TechNova', 'الغردقة', 'روبوتيكس', 'برمجة_للأطفال'], en: ['TechNova', 'Hurghada', 'Robotics', 'KidsCoding'] }
const KIND_TAG: Record<string, [string, string]> = {
  WORKSHOP: ['ورشة', 'Workshop'], CAMP: ['معسكر', 'KidsCamp'], COMPETITION: ['مسابقة', 'Competition'], OPEN_DAY: ['يوم_مفتوح', 'OpenDay'], TRIP: ['رحلة', 'Trip'],
  TALK: ['لقاء_أولياء_الأمور', 'ParentsTalk'], ONLINE: ['أونلاين', 'Online'],
}
export function tagsFor(kind: string, ar: boolean, own: string[] = []): string {
  const k = KIND_TAG[kind]?.[ar ? 0 : 1]
  const clean = (x: string) => x.replace(/^#+/, '').trim().replace(/\s+/g, '_')
  return [...new Set([...(ar ? BASE_TAGS.ar : BASE_TAGS.en), ...(k ? [k] : []), ...own.map(clean).filter(Boolean)])].map((x) => `#${x}`).join(' ')
}

// ── questions (S1274) ───────────────────────────────────────────────────────

export interface Faq { qEn: string; qAr: string; aEn: string; aAr: string }
/** The questions every family asks, answered from the event itself; the team's own come first. */
export function faqFor(e: Ages & { cancelHours: number; waitingList: boolean; photoRule: string; online: boolean; certificate: boolean; paid: boolean }, own: Marketing['faq'] = []): Faq[] {
  const out: Faq[] = own.map((x) => ({ qAr: x.qAr, aAr: x.aAr, qEn: x.qEn || x.qAr, aEn: x.aEn || x.aAr }))
  if (e.ageFrom || e.ageTo) out.push({ qAr: 'الفعالية لأي سن؟', aAr: `${agesAr(e)}. السن بيتحسب يوم الفعالية.`, qEn: 'What ages is it for?', aEn: `${agesEn(e)}, counted on the day of the event.` })
  if (e.online) out.push({ qAr: 'هندخل إزاي؟', aAr: 'لينك الدخول بيوصلكم بعد ما الحجز يتأكد.', qEn: 'How do we join?', aEn: 'The link reaches you after the booking is confirmed.' })
  else {
    out.push({ qAr: 'نجيب معانا إيه؟', aAr: 'التذكرة على الموبايل. ولو فيه حاجة زيادة هنبلّغكم قبلها.', qEn: 'What do we bring?', aEn: 'The ticket on your phone. If anything else is needed we tell you before.' })
    out.push({ qAr: 'هتسلّموا الطفل لمين؟', aAr: 'للي معاه كود الاستلام بس، وهو في التذكرة.', qEn: 'Who can pick the child up?', aEn: 'Only who has the pickup code, which is on the ticket.' })
  }
  out.push({
    qAr: 'لو مش هنقدر نيجي؟', aAr: `تقدروا تلغوا من صفحة الفعاليات لحد ${e.cancelHours} ساعة قبلها${e.paid ? '، واللي اتدفع بيرجع المحفظة' : ''}.`,
    qEn: 'What if we cannot come?', aEn: `Cancel from the events page until ${e.cancelHours} hours before${e.paid ? '; what you paid goes back to your wallet' : ''}.`,
  })
  if (e.waitingList) out.push({ qAr: 'لو كملت؟', aAr: 'بتدخلوا قائمة الانتظار، وأول ما مكان يفضى ويبقى ليكم بنبلّغكم.', qEn: 'What if it is full?', aEn: 'You join the waiting list, and we tell you when a seat is yours.' })
  if (e.certificate) out.push({ qAr: 'فيه شهادة؟', aAr: 'أيوه، شهادة مشاركة لكل طفل حضر.', qEn: 'Is there a certificate?', aEn: 'Yes, a participation certificate for every child who came.' })
  if (e.photoRule === 'ASK') out.push({ qAr: 'هتصوّروا الأولاد؟', aAr: 'بنسألكم وقت الحجز، ومن غير موافقتكم مابننشرش صورة لابنكم.', qEn: 'Will you take photos?', aEn: 'We ask when you book; without your yes we publish no photo of your child.' })
  if (e.photoRule === 'TERMS') out.push({ qAr: 'هتصوّروا الأولاد؟', aAr: 'أيوه، التصوير جزء من شروط الفعالية اللي بتوافقوا عليها قبل الحجز.', qEn: 'Will you take photos?', aEn: 'Yes, photos are part of the event terms you agree to before booking.' })
  return out
}

// ── the right event for the right child (S1293) and how often (S1280) ───────

/** A first suggestion; the team decides per event. */
export function suggestMoments(kind: string): Moment[] {
  switch (kind) {
    case 'COMPETITION': return ['LEVEL_DONE']
    case 'WORKSHOP': return ['WAITING', 'WIN_BACK', 'AT_RISK']
    case 'OPEN_DAY': return ['LEVEL_DONE', 'AT_RISK', 'WIN_BACK', 'WAITING', 'NOT_CONTINUING']
    case 'CAMP': return ['DAY_OFF', 'WIN_BACK']
    case 'TRIP': return ['DAY_OFF', 'AT_RISK', 'NOT_CONTINUING']
    case 'ONLINE': return ['WAITING']
    default: return []
  }
}
/** A family gets one message a run: the most important moment wins. */
const RANK: Moment[] = ['NOT_CONTINUING', 'AT_RISK', 'DAY_OFF', 'LEVEL_DONE', 'WIN_BACK', 'WAITING', 'BIRTHDAY']
export const byImportance = (a: Moment, b: Moment) => RANK.indexOf(a) - RANK.indexOf(b)
export const mayTell = (f: { muted: boolean; last7: number; max: number; toldThis: boolean; booked: boolean }) => !f.muted && !f.toldThis && !f.booked && f.last7 < f.max

export const MOMENT_NAME: Record<Moment, { en: string; ar: string }> = {
  LEVEL_DONE: { en: 'Finished a level', ar: 'خلّص مستوى' },
  AT_RISK: { en: 'The family may leave (attendance is falling)', ar: 'العيلة في خطر (الحضور بيقل)' },
  WIN_BACK: { en: 'An old family, away for a month or more', ar: 'عيلة قديمة غايبة من شهر أو أكتر' },
  WAITING: { en: 'On the waiting list', ar: 'مستني في قائمة الانتظار' },
  BIRTHDAY: { en: 'Birthday next month', ar: 'عيد ميلاده الشهر الجاي' },
  NOT_CONTINUING: { en: 'Said «not continuing»', ar: 'قالوا «مش هنكمّل»' },
  DAY_OFF: { en: 'A holiday or a cancelled session', ar: 'أجازة أو حصة اتلغت' },
}
/** What the family reads (never «you are at risk»). */
export function inviteText(m: Moment | 'NEW', child: string, f: { titleEn: string; titleAr: string; whenEn: string; whenAr: string; pct: number }): { title: string; message: string; titleAr: string; messageAr: string } {
  const line: Record<Moment | 'NEW', [string, string]> = {
    NEW: [`New event for ${child}`, `فعالية جديدة لـ${child}`],
    LEVEL_DONE: [`${child} finished a level. Time to celebrate`, `${child} خلّص مستوى. وقت نحتفل`],
    AT_RISK: [`A fun day for ${child}`, `يوم ممتع لـ${child}`],
    WIN_BACK: [`We miss ${child}`, `${child} وحشنا`],
    WAITING: [`While ${child} waits for a place`, `لحد ما مكان ${child} يجهز`],
    BIRTHDAY: [`${child}'s birthday is coming`, `عيد ميلاد ${child} قرّب`],
    NOT_CONTINUING: [`One more nice day for ${child}`, `يوم حلو كمان لـ${child}`],
    DAY_OFF: [`A day off? Something fun for ${child}`, `أجازة؟ عندنا حاجة ممتعة لـ${child}`],
  }
  return {
    title: `${line[m][0]}: ${f.titleEn}`, message: `${f.whenEn}.${f.pct ? ` ${f.pct}% off for you.` : ''} Book from the events page.`,
    titleAr: `${line[m][1]}: ${f.titleAr}`, messageAr: `${f.whenAr}.${f.pct ? ` وليكم خصم ${f.pct}%.` : ''} احجزوا من صفحة الفعاليات.`,
  }
}

// ── results (S1276) ─────────────────────────────────────────────────────────

const r2 = (n: number) => Math.round(n * 100) / 100
export interface LinkRow { channel: string; variant: Variant; label: string | null; code: string; opens: number; views: number; cost: number }
export interface BookRow { channel: string | null; status: string; children: number; paid: number }
interface Sum { bookings: number; children: number; income: number }
export interface Result extends LinkRow, Sum { perBooking: number | null; rate: number | null }
export interface Results { rows: Result[]; friends: Sum; portal: Sum; direct: Sum & { views: number }; total: Sum & { views: number; cost: number; perBooking: number | null } }
/** A waiting booking counts (the marketing brought it); a cancelled one does not. Friends' invitations and the family's own page are counted apart; the rest = direct. */
export function results(links: LinkRow[], bookings: BookRow[], directViews: number): Results {
  const ok = bookings.filter((r) => r.status !== 'CANCELLED')
  const sum = (xs: BookRow[]): Sum => ({ bookings: xs.length, children: xs.reduce((s, x) => s + x.children, 0), income: r2(xs.reduce((s, x) => s + x.paid, 0)) })
  const known = new Set(links.map((l) => srcOf(l.channel, l.variant)))
  const rows = links.map((l) => {
    const s = sum(ok.filter((r) => r.channel === srcOf(l.channel, l.variant)))
    return { ...l, ...s, perBooking: l.cost > 0 && s.bookings ? r2(l.cost / s.bookings) : null, rate: l.views ? Math.min(100, Math.round((s.bookings / l.views) * 100)) : null }
  }).sort((a, b) => b.bookings - a.bookings || b.views - a.views)
  const rest = ok.filter((r) => !r.channel || !known.has(r.channel))
  const isFriend = (r: BookRow) => /^(REF|GP):/.test(r.channel ?? ''), isPortal = (r: BookRow) => r.channel === 'PORTAL'
  const all = sum(ok)
  const cost = r2(links.reduce((s, l) => s + l.cost, 0))
  return {
    rows, friends: sum(rest.filter(isFriend)), portal: sum(rest.filter(isPortal)), direct: { views: directViews, ...sum(rest.filter((r) => !isFriend(r) && !isPortal(r))) },
    total: { views: directViews + links.reduce((s, l) => s + l.views, 0), ...all, cost, perBooking: cost > 0 && all.bookings ? r2(cost / all.bookings) : null },
  }
}
/** The better version, said only when there is enough to say it (30 page views each and a clear gap). */
export function abWinner(rows: Result[]): { better: Variant | 'SAME' | 'WAIT'; a: { views: number; bookings: number }; b: { views: number; bookings: number } } {
  const s = (v: Variant) => rows.filter((r) => r.variant === v).reduce((x, r) => ({ views: x.views + r.views, bookings: x.bookings + r.bookings }), { views: 0, bookings: 0 })
  const a = s('A'), b = s('B')
  if (a.views < 30 || b.views < 30) return { better: 'WAIT', a, b }
  const ra = a.bookings / a.views, rb = b.bookings / b.views, p = Math.min(1, (a.bookings + b.bookings) / (a.views + b.views))
  const se = Math.sqrt(p * (1 - p) * (1 / a.views + 1 / b.views))
  return { better: se > 0 && Math.abs(ra - rb) / se >= 1.64 ? (ra > rb ? 'A' : 'B') : 'SAME', a, b }
}
