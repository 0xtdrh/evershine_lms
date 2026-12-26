/**
 * S2792 (owner 26/12): «بيانات التمرين» — one button in the TRAINING copy only (TRAINING_MODE=1) that fills the new screens with
 * made-up data: the switched-off parts, a course with a lesson plan and an exam, a group with three of the copy's own (fake)
 * children, two family packages, five kits, three pay deals and an advance. Everything goes through the same doors the screens
 * use, so every rule applies. Each step runs once (AppSetting `training.seed` keeps what it made); a failed step can run again.
 */
import { createHash } from 'crypto'
import { gzipSync } from 'zlib'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { callRoute } from '@/lib/api/call-route'
import { withNamedLock } from '@/lib/db/named-lock'
import { planSchema, type PlanInput } from '@/lib/lesson-plan/rules'
import { STEPS, type SeedStep } from './seed-steps'

export interface SeedCtx { user: { id: string; role: string }; origin: string; cookie: string }
type Done = { at: string; note: string; ids?: Record<string, string> }
export type SeedState = Partial<Record<SeedStep, Done>>
const KEY = 'training.seed'
export class SeedError extends Error {}
const stop = (m: string): never => { throw new SeedError(m) }

export const seedState = () => getSetting<SeedState>(KEY, {})

const EXAM_HTML = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>امتحان التمرين</title><style>
body{font-family:Tahoma,Arial,sans-serif;margin:0;padding:20px;background:#fff;color:#0f172a}section{max-width:560px;margin:0 auto 24px}
.qtext{font-size:18px;font-weight:700;margin:0 0 10px}button{display:block;width:100%;min-height:48px;margin:8px 0;padding:10px 14px;border:1px solid #cbd5e1;border-radius:12px;background:#f8fafc;color:#0f172a;font-size:16px;text-align:start}
</style></head><body>${[
  ['1. أنهي طرف في اللمبة LED لازم يتوصل بالموجب؟', 'الطرف الطويل', 'الطرف القصير', 'أي طرف'],
  ['2. ليه بنحط مقاومة مع اللمبة؟', 'عشان التيار مايحرقهاش', 'عشان تنوّر بلون تاني', 'عشان تدوّر الموتور'],
  ['3. أول حاجة بنعملها لو الدايرة سخنت؟', 'نفصل الكهربا', 'نزوّد بطارية', 'نكمّل عادي'],
].map(([q, right, ...wrong], i) => { const o = [[right, 1], [wrong[0], 0], [wrong[1], 0]]; return `<section><p class="qtext">${q}</p>${[...o.slice(i), ...o.slice(0, i)].map(([t, ok]) => `<button data-ok="${ok}">${t}</button>`).join('')}</section>` }).join('')}</body></html>`

const PLAN: PlanInput = {
  objective: 'الطفل يوصّل لمبة LED ببطارية ومقاومة، ويعرف ليه المقاومة مهمة.', perTeam: 2, newPiece: true,
  materials: [{ item: 'كيت أول روبوت', count: 1, per: 'TEAM' }, { item: 'لمبة LED زيادة', count: 2, per: 'TEAM' }], setup: ['وزّع كيت على كل فريق', 'اتأكد إن البطاريات مشحونة'],
  safety: ['البطارية متتوصلش غير بعد ما المدرب يشوف الدايرة'],
  pieceTest: { piece: 'لمبة LED', program: 'وصّلها ببطارية 3 فولت لوحدها', expect: 'تنوّر', ifNot: 'اقلب الطرفين' },
  bug: { problem: 'اللمبة مش بتنوّر', cause: 'الطرفين معكوسين', fix: 'الطرف الطويل على الموجب' },
  challenges: { basic: 'لمبة واحدة تنوّر', harder: 'لمبتين مع بعض', extra: 'إشارة مرور صغيرة' },
  parentMessage: 'النهارده عملنا أول دايرة كهربا بلمبة LED.', next: 'امتحان صغير على اللي اتعلمناه',
  parts: [
    { id: 'p1', type: 'HOOK', title: 'مين يقدر ينوّر اللمبة؟', minutes: 5, need: 'SHOULD', teacher: 'اعرض اللمبة وهي بتنوّر واسأل: إيه اللي بيشغّلها؟' },
    { id: 'p2', type: 'LEARN', title: 'الموجب والسالب', minutes: 10, need: 'MUST', teacher: 'ارسم الدايرة على السبورة خطوة خطوة.' },
    { id: 'p3', type: 'TEST', title: 'اختبار اللمبة لوحدها', minutes: 5, need: 'MUST', teacher: 'كل فريق يجرّب لمبته الأول.' },
    { id: 'p4', type: 'BUILD', title: 'نوصّل الدايرة', minutes: 25, need: 'MUST', safety: true, teacher: 'عدّي على كل فريق قبل ما يوصّل البطارية.', points: ['المقاومة في مكانها', 'الطرف الطويل على الموجب'] },
    { id: 'p5', type: 'DEBUG', title: 'نصلّح دايرة فيها غلطة', minutes: 10, need: 'SHOULD', teacher: 'ادّيهم دايرة معكوسة وسيبهم يلاقوا الغلطة.' },
    { id: 'p6', type: 'EXIT', title: 'سؤال قبل ما نمشي', minutes: 5, need: 'OPTIONAL', teacher: 'ليه حطينا المقاومة؟' },
  ],
}

/** The place of the exercise: the open own branch with the most children. */
async function place(): Promise<string> {
  const all = await prisma.campus.findMany({ where: { kind: 'MAIN', isActive: true }, select: { id: true, _count: { select: { students: true } } } })
  return all.sort((a, b) => b._count.students - a._count.students)[0]?.id ?? stop('No open branch · مفيش فرع مفتوح')
}
const need = (s: SeedState, step: SeedStep, id: string): string => s[step]?.ids?.[id] ?? stop('Run the step before it first · اعمل الخطوة اللي قبلها الأول')

const run: Record<SeedStep, (c: SeedCtx, s: SeedState) => Promise<{ note: string; ids?: Record<string, string> }>> = {
  async MODULES({ user }) {
    const { saveModules } = await import('@/lib/platform/settings')
    await saveModules({ lms: true, inventory: true, gamification: true, novaDaily: true, passport: true, treasury: true }, user.id)
    return { note: 'المنصة التعليمية، الكيتات، التحفيز، Nova Daily، الجواز، والخزنة مفتوحين' }
  },

  async LESSON({ user, origin, cookie }) {
    const { importRow } = await import('@/lib/data-exchange/datasets')
    const l = await importRow('courseStructure', { user, origin, cookie }, { track: 'تمرين', course: 'تمرين — أول روبوت', courseCode: 'TRAIN-ROBOT', level: 'Level 1', order: 1, sessions: 4, months: 1, pricing: 'MONTHLY', price: 800 })
    if ('reason' in l) return stop(l.reason)
    const levelId = String(l.id)
    const have = await prisma.curriculumEdition.findFirst({ where: { levelId, status: 'PUBLISHED' }, select: { id: true } })
    if (!have) {
      const buf = Buffer.from(EXAM_HTML, 'utf8'), sha256 = createHash('sha256').update(buf).digest('hex')
      const file = (await prisma.lessonHtmlFile.findFirst({ where: { sha256 }, select: { id: true } }))
        ?? (await prisma.lessonHtmlFile.create({ data: { name: 'امتحان التمرين.html', bytes: buf.length, sha256, gz: gzipSync(buf, { level: 9 }), questions: 3, createdById: user.id }, select: { id: true } }))
      const cur = await import('@/lib/curriculum/engine'), v = await cur.viewerFor(user)
      const text = (ar: string) => ({ type: 'TEXT', audience: 'BOTH', titleAr: 'اللي هنعمله', titleEn: 'What we do', data: { textAr: ar, textEn: '' } })
      const ed = await cur.importEdition(v, levelId, {
        format: cur.EXPORT_FORMAT, notes: 'بيانات تمرين', sessions: [
          { titleAr: 'أول دايرة: لمبة تنوّر', titleEn: 'First circuit: an LED', durationMin: 60, missionAr: 'خلّي اللمبة تنوّر!', blocks: [text('هنوصّل لمبة LED ببطارية ومقاومة.')] },
          { titleAr: 'امتحان صغير', titleEn: 'A small exam', durationMin: 60, blocks: [{ type: 'HTML', audience: 'BOTH', titleAr: '3 أسئلة', titleEn: '3 questions', data: { fileId: file.id, name: 'امتحان التمرين.html', bytes: buf.length } }] },
          { titleAr: 'إشارة مرور', titleEn: 'Traffic light', durationMin: 60, blocks: [text('3 لمبات: أحمر وأصفر وأخضر.')] },
          { titleAr: 'مشروعي', titleEn: 'My project', durationMin: 60, blocks: [text('كل فريق يعرض مشروعه.')] },
        ] as never,
      })
      if (!ed.ok) return stop(ed.message)
      const rows = await prisma.curriculumSession.findMany({ where: { editionId: ed.value.id }, orderBy: { number: 'asc' }, select: { id: true } })
      const plans = await import('@/lib/lesson-plan/engine')
      const saved = await plans.savePlan(rows[0].id, planSchema.parse(PLAN))
      if (saved.problems.length) return stop(saved.problems[0].ar)
      await (await import('@/lib/exam/engine')).saveWork(rows[1].id, { kind: 'EXAM', minutes: 15 })
      const out = await cur.changeEditionStatus(v, ed.value.id, 'publish')
      if (!out.ok) return stop(out.message)
    }
    return { note: 'كورس «تمرين — أول روبوت»: حصة 1 بخطة كاملة، وحصة 2 امتحان 3 أسئلة', ids: { levelId } }
  },

  async GROUP({ user, origin, cookie }, s) {
    const levelId = need(s, 'LESSON', 'levelId'), campusId = await place()
    const post = async (h: unknown, path: string, method: string, body: unknown, id?: string) => callRoute(h as never, origin, cookie, path, method, body, id ? { id } : {})
    let g = await prisma.classSection.findFirst({ where: { levelId, status: 'ACTIVE' }, select: { id: true } })
    if (!g) {
      const { importRow } = await import('@/lib/data-exchange/datasets')
      const wd = (n: number) => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][new Date(Date.parse(`${cairoToday()}T00:00:00Z`) + n * 86_400_000).getUTCDay()]
      const r = await importRow('groups', { user, origin, cookie }, { campus: campusId, name: 'تمرين — أول روبوت', section: 'أ', level: levelId, maxStudents: 8, schedule: `${wd(0)} 19:30, ${wd(3)} 19:30` })
      if ('reason' in r) return stop(r.reason)
      g = { id: String(r.id) }
      await prisma.classSection.update({ where: { id: g.id }, data: { lessonUnlockMode: 'ALL' } }) // the children may open every lesson at once: it is an exercise
    }
    const gid = g.id
    let teacher = (await prisma.subjectOffering.findFirst({ where: { classSectionId: gid, teacherId: { not: null } }, select: { teacherId: true } }))?.teacherId ?? ''
    if (!teacher) {
      const { POST } = await import('@/app/api/groups/[id]/instructor/route')
      const some = await prisma.teacher.findMany({ where: { isActive: true, partnerId: null, user: { isActive: true } }, orderBy: [{ createdAt: 'asc' }], take: 12, select: { id: true } })
      for (const t of some) if ((await post(POST, `/api/groups/${gid}/instructor`, 'POST', { teacherId: t.id, force: true }, gid)).ok) { teacher = t.id; break }
    }
    const { POST: ADD } = await import('@/app/api/groups/[id]/students/route')
    let kids = await prisma.studentEnrollment.count({ where: { classSectionId: gid, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never } } })
    const pool = await prisma.student.findMany({ where: { campusId, user: { isActive: true }, enrollments: { none: { classSectionId: gid } } }, orderBy: { createdAt: 'asc' }, take: 15, select: { id: true } })
    for (const k of pool) { if (kids >= 3) break; if ((await post(ADD, `/api/groups/${gid}/students`, 'POST', { studentId: k.id, goAhead: true }, gid)).ok) kids++ }
    if (!kids) return stop('No child could be added · ماقدرتش أضيف ولا طفل')
    return { note: `جروب «تمرين — أول روبوت أ»: ${kids} أطفال${teacher ? ' ومدرب' : '، واختار له مدرب بنفسك'}، ومعاده النهارده 19:30`, ids: { groupId: gid } }
  },

  async PACKAGES({ user }, s) {
    const levelId = need(s, 'LESSON', 'levelId'), { TEMPLATES, packageSchema } = await import('@/lib/family-packages/rules'), e = await import('@/lib/family-packages/engine')
    for (const [i, t] of TEMPLATES.entries()) {
      const nameAr = `${t.nameAr} (تمرين)`
      const old = await prisma.familyPackage.findFirst({ where: { nameAr }, select: { id: true, status: true } })
      const id = old?.id ?? (await e.createPackage(packageSchema.parse({ ...t, name: `${t.name} (training)`, nameAr, scopeType: 'LEVEL', scopeId: levelId, monthly: [800, 1300][i] ?? 1000 }), user.id)).id
      if (old?.status !== 'PUBLISHED') await e.setPackageStatus(id, 'PUBLISHED')
    }
    return { note: 'باقتين على كورس التمرين بس: بيسك 800 وبلس 1300' }
  },

  async KITS({ user }, s) {
    const levelId = need(s, 'LESSON', 'levelId'), campusId = await place(), e = await import('@/lib/inventory/engine'), { itemSchema, unitsCreateSchema, needSchema } = await import('@/lib/inventory/rules')
    const places = await (await import('@/lib/places/server')).loadPlaces(user as never)
    const code = 'TRAIN-KIT'
    const item = (await prisma.invItem.findUnique({ where: { code }, select: { id: true } }))
      ?? (await e.saveItem(itemSchema.parse({ code, nameAr: 'كيت أول روبوت (تمرين)', nameEn: 'First robot kit (training)', form: 'UNIT', category: 'KIT', unitCost: 900, rentMonthly: 150, deposit: 500, minStock: 2 }), user.id))
    const have = await prisma.invUnit.count({ where: { itemId: item.id } })
    if (have < 5) await e.createUnits(unitsCreateSchema.parse({ itemId: item.id, campusId, count: 5 - have, label: 'كيت', shelf: 'الرف 1' }), user, places)
    await e.saveNeed(needSchema.parse({ levelId, sessionNo: 0, itemId: item.id, qty: 1, perStudents: 2 }), user.id)
    const units = await prisma.invUnit.findMany({ where: { itemId: item.id }, orderBy: { code: 'asc' }, select: { code: true } })
    return { note: `5 كيتات على الرف، أكوادها من ${units[0]?.code} لـ ${units[units.length - 1]?.code}` }
  },

  async PAYROLL({ user }) {
    const e = await import('@/lib/payroll/engine'), { dealSchema } = await import('@/lib/payroll/rules'), campusId = await place()
    const { people, deals } = await e.dealsList(user), busy = new Set(deals.map((d) => d.userId)), from = `${cairoToday().slice(0, 7)}-01`
    const role = new Map((await prisma.user.findMany({ where: { id: { in: people.map((p) => p.id) }, isActive: true }, select: { id: true, role: true } })).map((u) => [u.id, String(u.role)]))
    const want: [string, unknown[]][] = [
      ['SECRETARY', [{ id: 'a', type: 'FIXED', amount: 5000 }, { id: 'b', type: 'ALLOWANCE', amount: 300, label: 'مواصلات' }]],
      ['MARKETING', [{ id: 'a', type: 'FIXED', amount: 3000 }, { id: 'b', type: 'STUDENT', amount: 100 }]],
      ['BRANCH_MANAGER', [{ id: 'a', type: 'FIXED', amount: 7000 }, { id: 'b', type: 'TARGET', amount: 1000, metric: 'SESSIONS', target: 20, placeIds: [campusId] }]],
    ]
    const names: string[] = []
    let first = ''
    for (const [r, pieces] of want) {
      const p = people.find((x) => role.get(x.id) === r && !busy.has(x.id) && x.id !== user.id)
      if (!p) continue
      await e.writeDeal(user, dealSchema.parse({ userId: p.id, fromDate: from, pieces, note: 'اتفاق تمرين' }))
      names.push(p.name); first ||= p.id
    }
    if (first && !(await prisma.staffAdvance.count({ where: { userId: first } }))) {
      const cash = await prisma.paymentMethod.findFirst({ where: { isActive: true }, orderBy: { sortOrder: 'asc' }, select: { name: true } })
      if (cash) await e.writeAdvance(user, { userId: first, amount: 1000, months: 2, startYm: cairoToday().slice(0, 7), method: cash.name, note: 'سلفة تمرين' })
    }
    return { note: names.length ? `اتفاقات لـ ${names.join('، ')}، وسلفة 1000 على شهرين لـ ${names[0]}` : 'كل الموظفين عندهم اتفاقات قبل كده' }
  },
}

/** One step, once. Steps after LESSON wait for it. */
export async function runSeedStep(step: SeedStep, ctx: SeedCtx): Promise<SeedState> {
  return withNamedLock('tn-training-seed', async () => {
    const s = await seedState()
    if (s[step]) return s
    const r = await run[step](ctx, s)
    const next: SeedState = { ...s, [step]: { at: new Date().toISOString(), note: r.note, ...(r.ids && { ids: r.ids }) } }
    await setSetting(KEY, next, ctx.user.id)
    return next
  }, () => stop('It is running now · شغال دلوقتي، استنى شوية'))
}
export const seedSteps = STEPS
