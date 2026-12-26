/**
 * Item 6 batch 6-6 (owner 1/12): the tests engine (server). Staff build «choose a track» / «placement» tests; families or
 * children take them on the phone without signing in; grading happens HERE (the browser never gets points or right answers);
 * the result goes on the family's CRM file (event TEST_DONE) and gives a share card (S128) + the best groups with seats (S129).
 */
import { randomBytes } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { canonPhone } from '@/lib/forms/rules'
import {
  checkTest, levelOutcome, levelState, nextLevelQuestion, outcomeSchema, questionSchema, scoreTrack, settingsSchema, stripQuestion, whoAnswers,
  type Answers, type TestKind, type TestOutcome, type TestQuestion, type TestSettings,
} from './rules'
import { TEST_TEMPLATES } from './templates'
import { NOVA_DRAFTS } from './nova-drafts'
import { courseByAge, trackIs } from './pair'
import { z } from 'zod'

export class TestError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

type Row = Awaited<ReturnType<typeof prisma.testDef.findFirst>>
function parse(t: NonNullable<Row>) {
  return {
    ...t,
    kind: t.kind as TestKind,
    questions: z.array(questionSchema).catch([]).parse(t.questions) as TestQuestion[],
    outcomes: z.array(outcomeSchema).catch([]).parse(t.outcomes) as TestOutcome[],
    settings: settingsSchema.catch(settingsSchema.parse({})).parse(t.settings ?? {}) as TestSettings,
  }
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'test'

// ── staff ────────────────────────────────────────────────────────────────────

export async function listTests() {
  const rows = await prisma.testDef.findMany({ orderBy: { updatedAt: 'desc' } })
  const counts = await prisma.testAttempt.groupBy({ by: ['testId'], where: { finishedAt: { not: null } }, _count: { _all: true } })
  return rows.map((r) => ({ id: r.id, kind: r.kind, slug: r.slug, titleEn: r.titleEn, titleAr: r.titleAr, status: r.status, updatedAt: r.updatedAt, finished: counts.find((c) => c.testId === r.id)?._count._all ?? 0 }))
}

export async function getTest(id: string) {
  const t = await prisma.testDef.findUnique({ where: { id } })
  if (!t) throw new TestError('NOT_FOUND', 'Not found · مش موجود', 404)
  const p = parse(t)
  return { ...p, problems: checkTest(p.kind, p.questions, p.outcomes) }
}

export async function createTest(userId: string, kind: TestKind) {
  const tpl = TEST_TEMPLATES[kind]
  let slug = slugify(`${kind === 'TRACK' ? 'track' : 'placement'}-${Date.now().toString(36).slice(-4)}`)
  while (await prisma.testDef.findUnique({ where: { slug } })) slug = `${slug}-x`
  const t = await prisma.testDef.create({ data: { kind, slug, titleEn: tpl.titleEn, titleAr: tpl.titleAr, introEn: tpl.introEn, introAr: tpl.introAr, questions: tpl.questions as object, outcomes: tpl.outcomes as object, settings: settingsSchema.parse(tpl.settings) as object, createdById: userId } })
  return t.id
}

/** A first draft of a real test, tied to its track's page and levels (owner 13/12). Always a draft: staff read it, then publish. */
export async function createFromDraft(userId: string, key: string) {
  const d = NOVA_DRAFTS[key]
  if (!d) throw new TestError('NOT_FOUND', 'Not found · مش موجود', 404)
  let outcomes = d.outcomes
  if (d.track) {
    const same = (await prisma.track.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { createdAt: 'asc' } })).filter((t) => trackIs(t.name, d.track!))
    // two tracks of the same name: the one families can open (it has a page) is the one the test is for
    const paged = same.length > 1 ? await prisma.courseListing.findFirst({ where: { refType: 'TRACK', refId: { in: same.map((t) => t.id) }, show: true }, select: { refId: true } }) : null
    const track = same.find((t) => t.id === paged?.refId) ?? same[0]
    if (!track) throw new TestError('INVALID', 'Add the track of this test first · ضيف التراك بتاع الاختبار ده الأول')
    const levels = await prisma.level.findMany({ where: { isActive: true, subject: { trackId: track.id, isActive: true } }, orderBy: [{ subject: { trackOrder: 'asc' } }, { order: 'asc' }], select: { id: true } })
    const page = await prisma.courseListing.findUnique({ where: { refType_refId: { refType: 'TRACK', refId: track.id } }, select: { slug: true } })
    outcomes = outcomes.map((o, i) => ({ ...o, courseSlug: page?.slug ?? null, levelId: levels[d.levels[i] - 1]?.id ?? null }))
  }
  let slug = d.kind === 'TRACK' ? 'find-your-path' : `${key}-level`
  while (await prisma.testDef.findUnique({ where: { slug } })) slug = `${slug}-x`
  const t = await prisma.testDef.create({ data: { kind: d.kind, slug, titleEn: d.nameEn, titleAr: d.nameAr, introEn: d.introEn, introAr: d.introAr, questions: d.questions as object, outcomes: outcomes as object, settings: settingsSchema.parse(d.settings) as object, createdById: userId } })
  return t.id
}

export const updateSchema = z.object({
  titleEn: z.string().trim().max(160).optional(), titleAr: z.string().trim().min(2).max(160).optional(),
  introEn: z.string().max(2000).nullish(), introAr: z.string().max(2000).nullish(),
  slug: z.string().trim().min(3).max(60).regex(/^[a-z0-9-]+$/).optional(),
  questions: z.array(questionSchema).max(60).optional(),
  outcomes: z.array(outcomeSchema).max(12).optional(),
  settings: settingsSchema.partial().optional(),
})

export async function updateTest(id: string, v: z.infer<typeof updateSchema>) {
  const t = await getTest(id)
  if (v.slug && v.slug !== t.slug && (await prisma.testDef.findUnique({ where: { slug: v.slug } }))) throw new TestError('INVALID', 'This link is taken · اللينك ده متاخد')
  const ids = new Set<string>()
  for (const q of v.questions ?? []) { if (ids.has(q.id)) throw new TestError('INVALID', 'Two questions have the same id · سؤالين ليهم نفس الرقم'); ids.add(q.id) }
  await prisma.testDef.update({
    where: { id },
    data: {
      ...(v.titleEn !== undefined ? { titleEn: v.titleEn } : {}), ...(v.titleAr !== undefined ? { titleAr: v.titleAr } : {}),
      ...(v.introEn !== undefined ? { introEn: v.introEn } : {}), ...(v.introAr !== undefined ? { introAr: v.introAr } : {}),
      ...(v.slug ? { slug: v.slug } : {}),
      ...(v.questions ? { questions: v.questions as object } : {}), ...(v.outcomes ? { outcomes: v.outcomes as object } : {}),
      ...(v.settings ? { settings: settingsSchema.parse({ ...t.settings, ...v.settings }) as object } : {}),
    },
  })
  return getTest(id)
}

/** two age ranges (null = no limit) share at least one age */
export const agesOverlap = (a: { minAge?: number | null; maxAge?: number | null }, b: { minAge?: number | null; maxAge?: number | null }) =>
  (a.minAge ?? 0) <= (b.maxAge ?? 200) && (b.minAge ?? 0) <= (a.maxAge ?? 200)

export async function setStatus(id: string, status: 'PUBLISHED' | 'CLOSED' | 'DRAFT', opts: { replace?: boolean } = {}) {
  const t = await getTest(id)
  if (status === 'PUBLISHED' && t.problems.length) throw new TestError('INVALID', `${t.problems[0].en} · ${t.problems[0].ar}`)
  // S934 (owner 15/12): the newest published track test is the one the register uses — publishing a second one for the same ages
  // replaces the old one there, so the person is asked first (the screen sends replace: true after «yes»)
  if (status === 'PUBLISHED' && t.kind === 'TRACK' && !opts.replace) {
    const others = (await prisma.testDef.findMany({ where: { kind: 'TRACK', status: 'PUBLISHED', id: { not: id } }, select: { titleEn: true, titleAr: true, settings: true } }))
      .filter((o) => agesOverlap(settingsSchema.catch(settingsSchema.parse({})).parse(o.settings ?? {}), t.settings))
    if (others.length) throw new TestError('OTHER_MAIN', `This becomes the main track test in registration instead of «${others[0].titleEn}» · ده هيبقى اختبار المسار الأساسي في التسجيل بدل «${others[0].titleAr}»`, 409)
  }
  await prisma.testDef.update({ where: { id }, data: { status } })
  return { status }
}

export async function deleteTest(id: string) {
  if (await prisma.testAttempt.count({ where: { testId: id } })) throw new TestError('INVALID', 'People took it: close it instead · فيه ناس عملته: اقفله بدل ما تمسحه')
  await prisma.testDef.delete({ where: { id } })
}

/** Who took it, their result, and how many got each result. */
export async function testResults(id: string) {
  const t = await getTest(id)
  // the numbers count EVERY try; only the list is capped
  const [rows, started, finished, grouped] = await Promise.all([
    prisma.testAttempt.findMany({ where: { testId: id }, orderBy: { createdAt: 'desc' }, take: 300 }),
    prisma.testAttempt.count({ where: { testId: id } }),
    prisma.testAttempt.count({ where: { testId: id, finishedAt: { not: null } } }),
    prisma.testAttempt.groupBy({ by: ['outcomeKey'], where: { testId: id, outcomeKey: { not: null } }, _count: { _all: true } }),
  ])
  const n = new Map(grouped.map((g) => [g.outcomeKey, g._count._all]))
  const byOutcome = t.outcomes.map((o) => ({ key: o.key, titleEn: o.titleEn, titleAr: o.titleAr, count: n.get(o.key) ?? 0 }))
  return {
    started, finished, byOutcome, shown: rows.length,
    rows: rows.map((r) => ({ id: r.id, name: r.name, childName: r.childName, phone: r.phone, age: r.age, outcomeKey: r.outcomeKey, finishedAt: r.finishedAt, createdAt: r.createdAt, source: r.source, shareToken: r.finishedAt ? r.shareToken : null })),
  }
}

// ── the family / child ───────────────────────────────────────────────────────

async function liveTest(slug: string) {
  const t = await prisma.testDef.findUnique({ where: { slug } })
  if (!t || t.status !== 'PUBLISHED') throw new TestError('NOT_FOUND', 'This test is not open · الاختبار ده مش متاح', 404)
  return parse(t)
}

export async function publicTest(slug: string) {
  const t = await liveTest(slug)
  return {
    kind: t.kind, slug: t.slug, titleEn: t.titleEn, titleAr: t.titleAr, introEn: t.introEn, introAr: t.introAr,
    settings: { answeredBy: t.settings.answeredBy, childFromAge: t.settings.childFromAge, minAge: t.settings.minAge ?? null, maxAge: t.settings.maxAge ?? null, askPhone: t.settings.askPhone },
    count: Math.min(t.questions.length, t.settings.maxQuestions),
  }
}

export const startSchema = z.object({
  name: z.string().trim().max(120).nullish(), childName: z.string().trim().max(80).nullish(),
  phone: z.string().trim().max(30).nullish(), age: z.number().int().min(2).max(90).nullish(),
  source: z.string().trim().max(40).nullish(), website: z.string().max(200).optional(),
  /** د3: a signed-in family takes it FOR one of its children (the result is kept on the child) */
  person: z.string().trim().max(60).nullish(),
  /** S1331: the secret link of an event guest's passport (the child is found by the server) */
  gp: z.string().trim().max(40).nullish(),
})

export async function startTest(slug: string, v: z.infer<typeof startSchema>, ctx: { ip?: string | null; guardianId?: string | null }) {
  const t = await liveTest(slug)
  const s = t.settings
  // د3: for one child of the signed-in family — the name, the age and the family's mobile come from the account
  let personKey: string | null = null
  if (v.person) {
    if (!ctx.guardianId) throw new TestError('INVALID', 'Sign in first · ادخل على حسابك الأول', 403)
    const { familyPerson } = await import('./path')
    const p = await familyPerson(ctx.guardianId, v.person)
    if (!p) throw new TestError('INVALID', 'This child is not in your family · الطفل ده مش في عيلتك', 403)
    personKey = p.key
    v = { ...v, childName: v.childName || p.firstName, age: v.age ?? p.age ?? null }
    if (!v.phone) v = { ...v, phone: (await prisma.guardian.findUnique({ where: { id: ctx.guardianId }, select: { phoneNumber: true } }))?.phoneNumber ?? null }
  }
  if (v.age != null && ((s.minAge != null && v.age < s.minAge) || (s.maxAge != null && v.age > s.maxAge))) throw new TestError('AGE', `This test is for ages ${s.minAge ?? ''}–${s.maxAge ?? ''} · الاختبار ده لسن ${s.minAge ?? ''}–${s.maxAge ?? ''}`)
  const phone = v.phone ? canonPhone(v.phone) : null
  if (v.phone && !phone) throw new TestError('INVALID', 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  const token = randomBytes(15).toString('base64url')
  const order = t.kind === 'TRACK' ? t.questions.slice(0, s.maxQuestions).map((q) => q.id) : []
  await prisma.testAttempt.create({ data: { testId: t.id, name: v.name || null, childName: v.childName || null, phone, age: v.age ?? null, guardianId: ctx.guardianId ?? null, personKey, answers: {}, asked: order, source: v.source || null, ip: ctx.ip ?? null, shareToken: token } })
  return { token, who: whoAnswers(s, v.age ?? null), ...(await nextFor(t, {}, order)) }
}

type LiveTest = Awaited<ReturnType<typeof liveTest>>
async function nextFor(t: LiveTest, answers: Answers, order: string[]) {
  if (t.kind === 'TRACK') return { questions: order.map((id) => stripQuestion(t.questions.find((q) => q.id === id)!)), question: null, done: false, step: 0, total: order.length }
  const q = nextLevelQuestion(t.questions, t.settings, answers, t.questions.map((x) => x.id))
  return { questions: null, question: q ? stripQuestion(q) : null, done: !q, step: Object.keys(answers).length + 1, total: Math.min(t.questions.length, t.settings.maxQuestions) }
}

async function attemptOf(token: string) {
  const a = await prisma.testAttempt.findUnique({ where: { shareToken: token } })
  if (!a) throw new TestError('NOT_FOUND', 'Not found · مش موجود', 404)
  const t = await prisma.testDef.findUnique({ where: { id: a.testId } })
  if (!t) throw new TestError('NOT_FOUND', 'Not found · مش موجود', 404)
  return { a, t: parse(t) }
}

/** LEVEL: one answer at a time — only the question the engine asked is accepted; returns the next one or done. */
export async function answerLevel(token: string, questionId: string, optionId: string) {
  const { a, t } = await attemptOf(token)
  if (a.finishedAt) throw new TestError('INVALID', 'Already finished · خلص قبل كده')
  if (t.kind !== 'LEVEL') throw new TestError('INVALID', 'Send all answers at the end · ابعت الإجابات في الآخر')
  const answers = { ...(a.answers as Answers) }
  const expected = nextLevelQuestion(t.questions, t.settings, answers, t.questions.map((q) => q.id))
  if (!expected || expected.id !== questionId) throw new TestError('INVALID', 'Not this question · مش السؤال ده')
  if (!expected.options.some((o) => o.id === optionId)) throw new TestError('INVALID', 'Choose an answer · اختار إجابة')
  answers[questionId] = optionId
  const asked = [...((a.asked as string[]) ?? []), questionId]
  await prisma.testAttempt.update({ where: { id: a.id }, data: { answers, asked } })
  const next = await nextFor(t, answers, asked)
  if (next.done) return { ...(await finish(a.id, t, answers)), done: true as const }
  return next
}

/** TRACK: all answers at once; LEVEL: called when the engine says done. Grades, saves, tells the CRM. */
export async function finishTrack(token: string, answers: Answers) {
  const { a, t } = await attemptOf(token)
  if (a.finishedAt) return resultOf(token)
  if (t.kind !== 'TRACK') throw new TestError('INVALID', 'Answer one by one · جاوب سؤال سؤال')
  const order = (a.asked as string[]) ?? []
  const clean: Answers = {}
  for (const id of order) {
    const q = t.questions.find((x) => x.id === id)
    if (q && q.options.some((o) => o.id === answers[id])) clean[id] = answers[id]
  }
  if (Object.keys(clean).length < order.length) throw new TestError('INVALID', 'Answer every question · جاوب كل الأسئلة')
  return finish(a.id, t, clean)
}

async function finish(attemptId: string, t: LiveTest, answers: Answers) {
  let outcome: TestOutcome | null
  let scores: Record<string, number | null>
  if (t.kind === 'TRACK') { const r = scoreTrack(t.questions, t.outcomes, answers); outcome = r.outcome; scores = r.scores }
  else { const st = levelState(t.questions, t.settings, answers, t.questions.map((q) => q.id)); outcome = levelOutcome(t.outcomes, t.questions, st.passedLevel); scores = { passedLevel: st.passedLevel } }
  const a = await prisma.testAttempt.update({ where: { id: attemptId }, data: { answers, scores: scores as object, outcomeKey: outcome?.key ?? null, finishedAt: new Date() } })
  // the family's CRM file (6-4): the test moves the journey («chosen») and the 🔥
  if (a.phone) {
    try {
      const { touchContact } = await import('@/lib/crm/engine')
      await touchContact({ kind: 'FAMILY', name: a.name, phone: a.phone, guardianId: a.guardianId, source: a.source || `TEST:${t.slug}`, children: a.childName ? [{ firstName: a.childName }] : undefined, event: { kind: 'TEST_DONE', refType: 'TEST', refId: a.id, note: `${t.titleAr} → ${outcome?.titleAr ?? '—'}` } })
    } catch (e) { console.warn('[TEST_CRM]', e) }
  }
  // د3: a level result that differs from the child's group → the team is told (never moved by itself)
  if (t.kind === 'LEVEL' && a.personKey) await (await import('./path')).checkLevelResult(a, t.titleAr, outcome).catch((e) => console.warn('[PATH_LEVEL]', e))
  // S2059: a test taken from the family account → the family keeps the result card in its notifications (both parents)
  if (a.guardianId && a.shareToken) {
    const child = a.childName || a.name || ''
    await (await import('@/lib/notifications/events')).notifyGuardian(a.guardianId, 'TEST_RESULT', {
      title: `${child ? `${child}: ` : ''}${t.titleEn || t.titleAr} — the result`, titleAr: `${child ? `${child}: ` : ''}نتيجة ${t.titleAr}`,
      message: outcome ? (outcome.titleEn || outcome.titleAr) : 'The result is ready', messageAr: outcome ? outcome.titleAr : 'النتيجة جاهزة',
      relatedId: a.shareToken,
    }).catch(() => false)
  }
  return resultOf(a.shareToken!)
}

/** The result card (also the share page /t/r/<token>): no answers, no phone — the outcome, the first name, the age. */
export async function resultOf(token: string) {
  const { a, t } = await attemptOf(token)
  if (!a.finishedAt) throw new TestError('NOT_FINISHED', 'Not finished yet · لسه ماخلصش', 404)
  const o = t.outcomes.find((x) => x.key === a.outcomeKey) ?? null
  // S428: the family's referral code goes on the shared card (friends register with it)
  const refCode = a.guardianId ? await (await import('@/lib/referrals/engine')).shareableReferralCode(a.guardianId) : null
  // 13/12: the two tests are one — after «which track?» the same child goes on to «which level?» of that course
  const courseSlug = o?.courseSlug ?? (t.kind === 'TRACK' ? courseByAge(await (await import('./path')).trackPages(), a.age) : null)
  const nextTest = a.personKey && t.kind === 'TRACK' ? await (await import('@/lib/accounts/journey')).levelTestOf(courseSlug, a.age).catch(() => null) : null
  return {
    nextTest, refCode, forChild: !!a.personKey,
    done: true as const, token, kind: t.kind, slug: t.slug, testTitleEn: t.titleEn, testTitleAr: t.titleAr, resultMode: t.settings.resultMode,
    childName: a.childName, age: a.age,
    outcome: o ? { key: o.key, titleEn: o.titleEn, titleAr: o.titleAr, textEn: o.textEn, textAr: o.textAr, imageUrl: o.imageUrl ?? null, emoji: o.emoji ?? null, courseSlug } : null,
  }
}

/** S129: the best groups with seats for this age (+ the outcome's course), via the registration engine. */
export async function resultSuggestions(token: string, campusId?: string | null, viewerUserId?: string | null) {
  const r = await resultOf(token)
  if (r.age == null) return { top: [] }
  const { suggest } = await import('@/lib/register/engine')
  // final test 14/12 (B24): the child's own family gets the same answer the registration gives (it showed a group he cannot
  // book). The link is shared with friends: anybody else gets the answer by age only, never what this child learns in now.
  const a = await prisma.testAttempt.findUnique({ where: { shareToken: token }, select: { guardianId: true, personKey: true } })
  const own = !!a?.guardianId && !!viewerUserId && (await prisma.guardian.count({ where: { id: a.guardianId, userId: viewerUserId } })) > 0
  const child = own && a?.guardianId && a.personKey ? { guardianId: a.guardianId, person: a.personKey, byCity: true } : { age: r.age }
  const slug = r.outcome?.courseSlug ?? null
  const s = await suggest({ ...child, slug, campusId: campusId ?? null }).catch(() => null)
  return { top: s?.top ?? [], branches: s?.branches ?? [], enrolled: !!slug && !!s?.enrolled.some((c) => c.slug === slug) }
}

/** The first published «choose a track» test (for «not sure? take the test» on the registration page). */
export async function defaultTest(kind: TestKind) {
  const t = await prisma.testDef.findFirst({ where: { kind, status: 'PUBLISHED' }, orderBy: { updatedAt: 'desc' }, select: { slug: true, titleEn: true, titleAr: true } })
  return t
}
