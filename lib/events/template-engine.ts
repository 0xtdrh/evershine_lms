/**
 * Event templates — the engine (batch 2, docs/design-events.md S1224–S1267). Rules: ./template-rules.ts.
 * A template is never tied to its events: «make the event» copies its pieces / safety list into the event (Event.plan /
 * Event.safety), so editing the template (version + 1) never changes an event already made.
 */
import { isRealDay } from '@/lib/validation/day'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import type { Who } from '@/lib/places/server'
import { marketingOf } from './marketing-rules'
import { EventsError, createEvent, eventFor, inviteFamilies, publishEvent } from './engine'
import { EVENT_KINDS, sortDays } from './rules'
import {
  bandsOf, minutesOf, chooseScore, completeness, costing, daysBetween, isAnnouncement, missingOf, nextKey, nextSeasonStart, prepDates, runSheet,
  templateSchema, type AgeBand, type ChooseInput, type Piece, type TemplateInput, type TemplateStats,
} from './template-rules'
import { dayPlanOf } from './special-input'
import { READY_DAYS, templateDays } from './template-rules'

const num = (d: unknown) => (d == null ? 0 : Number(d))
const may = (user: Who, action: 'create' | 'update' | 'approve') => checkPermission(user.role as never, 'events', action)
type Row = Awaited<ReturnType<typeof prisma.eventTemplate.findFirst>> & {}

/** The stored row → the template input shape (body + columns). */
export function inputOf(t: Row): TemplateInput {
  const b = (t.body ?? {}) as Partial<TemplateInput>
  return templateSchema.parse({
    key: t.key, kind: t.kind, titleEn: t.titleEn, titleAr: t.titleAr, summaryEn: t.summaryEn, summaryAr: t.summaryAr, goal: t.goal, season: t.season,
    ageFrom: t.ageFrom, ageTo: t.ageTo, seats: t.seats, price: t.price == null ? null : num(t.price), certificate: t.certificate, stamp: t.stamp,
    pieces: b.pieces ?? [], planB: b.planB ?? [], safety: b.safety ?? [], costs: b.costs ?? undefined, kit: b.kit ?? [], prep: b.prep ?? [],
    days: b.days ?? (t.builtIn ? READY_DAYS[t.key] : undefined) ?? 1, dayGoals: b.dayGoals ?? [],
  })
}

function columns(v: TemplateInput) {
  return {
    kind: v.kind, titleEn: v.titleEn, titleAr: v.titleAr, summaryEn: v.summaryEn || null, summaryAr: v.summaryAr || null, goal: v.goal, season: v.season,
    ageFrom: v.ageFrom ?? null, ageTo: v.ageTo ?? null, seats: v.seats ?? null, price: v.price ?? null, certificate: v.certificate, stamp: v.stamp,
    body: { pieces: v.pieces, planB: v.planB, safety: v.safety, costs: v.costs, kit: v.kit, prep: v.prep, days: v.days, dayGoals: v.dayGoals },
  }
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'template'

async function freeKey(want: string) {
  const taken = (await prisma.eventTemplate.findMany({ where: { key: { startsWith: want.replace(/-\d+$/, '') } }, select: { key: true } })).map((k) => k.key)
  return taken.includes(want) ? nextKey(want, taken) : want
}

async function rowFor(id: string) {
  const t = await prisma.eventTemplate.findUnique({ where: { id } })
  if (!t) throw new EventsError('NOT_FOUND', 'Template not found · القالب مش موجود', 404)
  return t
}

/** Numbers of each template (S1225): events made, children who came, income, rating, families who joined a group after. */
export async function templateStats(ids: string[]): Promise<Map<string, TemplateStats & { bookings: number; income: number }>> {
  const out = new Map<string, TemplateStats & { bookings: number; income: number }>()
  if (!ids.length) return out
  const events = await prisma.event.findMany({ where: { templateId: { in: ids }, status: { not: 'CANCELLED' } }, select: { id: true, templateId: true, days: { select: { date: true } } } })
  for (const id of ids) out.set(id, { events: 0, rating: null, joinedAfter: 0, came: 0, bookings: 0, income: 0 })
  if (!events.length) return out
  const eIds = events.map((e) => e.id)
  const { eventIncome } = await import('./engine')
  const [bookings, came] = await Promise.all([
    prisma.eventBooking.findMany({ where: { eventId: { in: eIds }, status: 'CONFIRMED' }, select: { eventId: true, rating: true } }),
    prisma.eventAttendee.findMany({ where: { eventId: { in: eIds }, kind: 'CHILD', booking: { status: 'CONFIRMED' }, checkins: { some: {} } }, select: { eventId: true, studentId: true } }),
  ])
  const first = new Map(events.map((e) => [e.id, e.days.map((d) => d.date).sort()[0] ?? '9999']))
  const studentIds = came.map((c) => c.studentId).filter(Boolean) as string[]
  const joins = studentIds.length ? await prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds } }, select: { studentId: true, createdAt: true } }) : []
  const ratings = new Map<string, number[]>()
  for (const e of events) {
    const s = out.get(e.templateId!)!
    s.events++
    s.income += await eventIncome(e.id)
    for (const b of bookings.filter((x) => x.eventId === e.id)) {
      s.bookings++
      if (b.rating != null) ratings.set(e.templateId!, [...(ratings.get(e.templateId!) ?? []), b.rating])
    }
    for (const c of came.filter((x) => x.eventId === e.id)) {
      s.came++
      // joined a group after the event (a first enrolment dated after its first day)
      if (c.studentId && joins.some((j) => j.studentId === c.studentId && j.createdAt.toISOString().slice(0, 10) > first.get(e.id)!)) s.joinedAfter++
    }
  }
  for (const [id, r] of ratings) out.get(id)!.rating = Math.round((r.reduce((a, b) => a + b, 0) / r.length) * 10) / 10
  return out
}

function view(t: Row, stats?: TemplateStats & { bookings: number; income: number }) {
  const v = inputOf(t)
  const c = costing(v.costs, v.seats, v.price)
  return {
    id: t.id, partnerOk: t.partnerOk, key: t.key, kind: t.kind, status: t.status, version: t.version, builtIn: t.builtIn, title: { en: t.titleEn, ar: t.titleAr },
    summary: { en: t.summaryEn, ar: t.summaryAr }, goal: t.goal, season: t.season, ageFrom: t.ageFrom, ageTo: t.ageTo, seats: t.seats,
    minutes: Math.max(...bandsOf(v.pieces).map((b) => v.pieces.filter((p) => p.band === 'ALL' || p.band === b).reduce((s, p) => s + p.minutes, 0)), 0),
    bands: bandsOf(v.pieces), costing: c, completeness: completeness(v), missing: missingOf(v),
    stats: stats ?? { events: 0, rating: null, joinedAfter: 0, came: 0, bookings: 0, income: 0 }, updatedAt: t.updatedAt,
  }
}

export async function listTemplates(user: Who, q: { status?: string | null; search?: string | null } = {}) {
  await seedTemplates(user.id)
  const rows = await prisma.eventTemplate.findMany({
    where: { ...(q.status ? { status: q.status } : { status: { not: 'ARCHIVED' } }), ...(q.search ? { OR: [{ titleAr: { contains: q.search } }, { titleEn: { contains: q.search } }] } : {}) },
    orderBy: [{ status: 'asc' }, { titleAr: 'asc' }],
  })
  const stats = await templateStats(rows.map((r) => r.id))
  return rows.map((r) => view(r, stats.get(r.id)))
}

export async function templateDetail(id: string) {
  const t = await rowFor(id)
  const stats = (await templateStats([id])).get(id)
  const votes = await pieceVotes(id)
  return { ...view(t, stats), input: inputOf(t), lessons: (t.lessons ?? []) as { at: string; eventId: string; by: string; text: string }[], votes, approvedAt: t.approvedAt }
}

/** S1262: how many children liked each piece most, over every event made from this template. */
async function pieceVotes(templateId: string) {
  const events = await prisma.event.findMany({ where: { templateId }, select: { id: true } })
  if (!events.length) return {}
  const rows = await prisma.eventPieceVote.groupBy({ by: ['pieceId'], where: { eventId: { in: events.map((e) => e.id) } }, _count: { _all: true } })
  return Object.fromEntries(rows.map((r) => [r.pieceId, r._count._all]))
}

/** New or edited. A manager's edit keeps it approved; anybody else's edit of an approved template sends it back to draft (S1261). */
export async function saveTemplate(user: Who, id: string | null, input: unknown) {
  const v = templateSchema.parse(input)
  if (!(EVENT_KINDS as readonly string[]).includes(v.kind)) throw new EventsError('INVALID', 'Unknown kind · نوع مش معروف', 400)
  if (!id) {
    const t = await prisma.eventTemplate.create({ data: { ...columns(v), key: await freeKey(v.key ?? slug(v.titleEn)), createdById: user.id } })
    return { id: t.id }
  }
  const t = await rowFor(id)
  const keepApproved = t.status === 'APPROVED' && may(user, 'approve')
  await prisma.eventTemplate.update({ where: { id }, data: { ...columns(v), version: t.version + 1, ...(t.status === 'APPROVED' && !keepApproved ? { status: 'DRAFT', approvedBy: null, approvedAt: null } : {}) } })
  return { id }
}

export async function copyTemplate(user: Who, id: string) {
  const t = await rowFor(id)
  const v = inputOf(t)
  const c = await prisma.eventTemplate.create({ data: { ...columns({ ...v, titleEn: `${v.titleEn} (copy)`.slice(0, 120), titleAr: `${v.titleAr} (نسخة)`.slice(0, 120) }), key: await freeKey(nextKey(t.key, [t.key])), copiedFrom: t.id, createdById: user.id } })
  return { id: c.id }
}

/** S1235: partners may pick this template when they propose an event from their portal. */
export async function offerTemplate(user: Who, id: string, on: boolean) {
  if (!may(user, 'approve')) throw new EventsError('FORBIDDEN', 'A manager decides what partners see · المدير هو اللي بيحدد الشركا يشوفوا إيه', 403)
  await rowFor(id)
  await prisma.eventTemplate.update({ where: { id }, data: { partnerOk: on } })
  return { partnerOk: on }
}

export async function setTemplateStatus(user: Who, id: string, status: 'APPROVED' | 'DRAFT' | 'ARCHIVED') {
  if (status === 'APPROVED' && !may(user, 'approve')) throw new EventsError('FORBIDDEN', 'A manager approves templates · المدير هو اللي بيعتمد القوالب', 403)
  const t = await rowFor(id)
  // hunt 18/12: only a manager takes an approved template back to draft or archives it
  if (t.status === 'APPROVED' && status !== 'APPROVED' && !may(user, 'approve')) throw new EventsError('FORBIDDEN', 'A manager changes an approved template · المدير هو اللي بيغيّر القالب المعتمد', 403)
  if (status === 'APPROVED') {
    const miss = missingOf(inputOf(t)).filter((m) => m === 'pieces' || m === 'safety' || m === 'price')
    if (miss.length) throw new EventsError('INCOMPLETE', 'Add the pieces, the safety list and the price first · ضيف القطع وقائمة الأمان والسعر الأول', 409)
  }
  await prisma.eventTemplate.update({ where: { id }, data: { status, ...(status === 'APPROVED' ? { approvedBy: user.id, approvedAt: new Date() } : { approvedBy: null, approvedAt: null }) } })
  return { status }
}

/** S1256: the texts, the questions, the tags and the moments go with the template; what belonged to one date (offers' days, photos, the test) does not. */
function kitForTemplate(raw: unknown) {
  const { texts, headlineAr, headlineEn, tags, reel, friendPct, winBackPct, faq, moments } = marketingOf(raw)
  const out = Object.fromEntries(Object.entries({ texts, headlineAr, headlineEn, tags, reel, friendPct, winBackPct, faq, moments }).filter(([, v]) => v !== undefined))
  return Object.keys(out).length ? (out as object) : undefined
}

/** S1224: a good event → a new draft template (its pieces if it was made from one). */
export async function saveEventAsTemplate(user: Who, eventId: string) {
  const e = await eventFor(user, eventId)
  const days = sortDays(e.days)
  const minutes = (() => { const [a, b] = [days[0].start, days[0].end].map((x) => { const [h, m] = x.split(':').map(Number); return h * 60 + m }); return Math.max(30, b - a) })()
  const base = e.templateId ? await prisma.eventTemplate.findUnique({ where: { id: e.templateId } }) : null
  const from = base ? inputOf(base) : null
  const child = e.prices.find((p) => p.who === 'CHILD' && p.group === 'ANY') ?? e.prices.find((p) => p.who === 'CHILD')
  const v = templateSchema.parse({
    kind: e.kind, titleEn: e.titleEn, titleAr: e.titleAr, summaryEn: e.descriptionEn, summaryAr: e.descriptionAr, ageFrom: e.ageFrom, ageTo: e.ageTo, seats: e.maxSeats,
    price: child ? num(child.amount) : null, certificate: e.certificate, stamp: e.stamp,
    pieces: (e.plan as Piece[] | null) ?? from?.pieces ?? [{ id: 'p1', kind: 'ACTIVITY', title: { en: e.titleEn, ar: e.titleAr }, minutes, band: 'ALL', who: 'INSTRUCTOR' }],
    safety: (e.safety as TemplateInput['safety'] | null) ?? from?.safety ?? [], planB: from?.planB ?? [], costs: from?.costs, kit: from?.kit ?? [], prep: from?.prep ?? [],
    goal: from?.goal, season: from?.season,
  })
  const t = await prisma.eventTemplate.create({ data: { ...columns(v), key: await freeKey(slug(e.titleEn)), copiedFrom: base?.id ?? null, createdById: user.id, marketing: kitForTemplate(e.marketing), lessons: e.lessons ? [{ at: new Date().toISOString(), eventId: e.id, by: user.id, text: e.lessons }] : undefined } })
  return { id: t.id }
}

/** S1238 «help me choose». */
export async function chooseTemplates(q: ChooseInput) {
  const rows = await prisma.eventTemplate.findMany({ where: { status: { not: 'ARCHIVED' } } })
  const stats = await templateStats(rows.map((r) => r.id))
  return rows.map((r) => {
    const v = view(r, stats.get(r.id))
    return { ...v, score: chooseScore({ goal: r.goal, ageFrom: r.ageFrom, ageTo: r.ageTo, status: r.status, costPerChild: v.costing.costPerChild }, v.stats, q) }
  }).filter((r) => r.score != null).sort((a, b) => b.score! - a.score!).slice(0, 5)
}

// ─── «make it and announce it» (S1267) ──────────────────────────────────────────────────────────────────────────────

export interface MakeInput {
  date: string; start: string; placeKind: 'BRANCH' | 'PARTNER' | 'ONLINE' | 'OUTSIDE'; campusId?: string | null; address?: string | null; onlineUrl?: string | null
  seats?: number | null; price?: number | null; managerUserId?: string | null; audience?: 'OURS' | 'FAMILIES' | 'ANYONE'; publish?: boolean; invite?: boolean
}

/** hunt 18/12: the first person of that role who works in the event's place (online / outside: anyone of the role); else the manager. */
export async function assignee(role: string, campusId: string | null, managerId: string) {
  if (role === 'MANAGER') return managerId
  const list = await prisma.user.findMany({ where: { isActive: true, role: (role === 'INSTRUCTOR' ? 'TEACHER' : role) as never }, select: { id: true, role: true }, orderBy: { createdAt: 'asc' }, take: 40 }).catch(() => [])
  if (!campusId) return list[0]?.id ?? managerId
  const { allowsCampus, loadPlaces } = await import('@/lib/places/server')
  for (const u of list) if (allowsCampus(await loadPlaces({ id: u.id, role: u.role } as never), campusId)) return u.id
  return managerId
}

/** What will be made — shown before anything is saved; `blockers` stop it, `warnings` do not. */
export async function makePreview(user: Who, templateId: string, i: MakeInput) {
  const t = await rowFor(templateId)
  const v = inputOf(t)
  const today = cairoToday()
  const blockers: string[] = []
  const warnings: string[] = []
  if (!isRealDay(i.date ?? '') || !/^\d{2}:\d{2}$/.test(i.start ?? '')) blockers.push('Pick the day and the time · اختار اليوم والميعاد')
  else if (i.date < today) blockers.push('The day has passed · اليوم ده عدّى')
  if ((i.placeKind === 'BRANCH' || i.placeKind === 'PARTNER') && !i.campusId) blockers.push('Choose the place · اختار المكان')
  if (i.placeKind === 'OUTSIDE' && !i.address) blockers.push('Write the address · اكتب العنوان')
  if (!v.pieces.length) blockers.push('The template has no pieces · القالب مفيهوش فقرات')
  // e2e 18/12: an event made from a template ends the same day (a start too late makes the pieces cross midnight)
  else if (/^\d{2}:\d{2}$/.test(i.start ?? '')) {
    const [h, m] = i.start.split(':').map(Number)
    if (h * 60 + m + Math.max(...bandsOf(v.pieces).map((b) => minutesOf(v.pieces, b as never))) > 23 * 60 + 59) blockers.push('With its pieces the event ends after midnight: choose an earlier time · بالفقرات الفعالية هتخلص بعد نص الليل، اختار ميعاد أبدر')
  }
  if (t.status !== 'APPROVED') warnings.push('This template is not approved yet · القالب ده لسه مش معتمد')
  const minutes = Math.max(30, ...bandsOf(v.pieces).map((b) => runSheet(v.pieces, i.start || '00:00', b).reduce((s, p) => s + p.minutes, 0)))
  const end = runSheet([{ id: 'x', kind: 'ACTIVITY', title: { en: '', ar: '' }, minutes, band: 'ALL', who: 'ANY' }], i.start || '00:00')[0].to
  const c = costing(v.costs, i.seats ?? v.seats, i.price ?? v.price)
  const manager = i.managerUserId || user.id
  const prep = []
  // S1387: one announcement task, not two
  const posts = (await (await import('./marketing')).marketingSettings()).posts
  const mine = v.prep.filter((p) => !posts || !isAnnouncement(p))
  if (blockers.length === 0) for (const p of prepDates(mine, i.date, today)) {
    prep.push({ title: p.title, due: p.due, late: p.late, role: p.role, assigneeId: await assignee(p.role, i.campusId ?? null, manager) })
    if (p.late) warnings.push(`«${p.title.ar}» should have been done ${p.daysBefore} days before; it is due today · «${p.title.ar}» كان المفروض قبلها بـ${p.daysBefore} يوم، هتبقى النهارده`)
  }
  if (!blockers.length && i.campusId) {
    const same = await prisma.event.count({ where: { campusId: i.campusId, status: { in: ['DRAFT', 'PUBLISHED'] }, days: { some: { date: { in: templateDays(i.date, '00:00', '00:01', v).map((d) => d.date) } } } } })
    if (same) warnings.push('Another event is at this place on the same day · فيه فعالية تانية في نفس المكان في نفس اليوم')
  }
  const names = await (await import('@/lib/contacts/contact-log')).staffNames([...new Set(prep.map((p) => p.assigneeId))])
  return {
    blockers, warnings,
    /** S1407: what our past events of this kind say about the day, the time and the price */
    advice: await (await import('./best-time')).bestTime(v.kind, i.campusId ?? null),
    event: { title: { en: v.titleEn, ar: v.titleAr }, kind: v.kind, date: i.date, start: i.start, end, days: blockers.length ? [] : templateDays(i.date, i.start, end, v).map((d) => ({ date: d.date, isShow: d.isShow })), seats: i.seats ?? v.seats ?? null, ageFrom: v.ageFrom, ageTo: v.ageTo, price: c.price, certificate: v.certificate, stamp: v.stamp },
    costing: c, pieces: v.pieces.length, safety: v.safety.length, kit: v.kit,
    prep: prep.map((p) => ({ ...p, assignee: names.get(p.assigneeId) ?? '' })),
    posts: posts && !blockers.length, publish: !!i.publish, invite: !!(i.publish && i.invite),
  }
}

export async function makeFromTemplate(user: Who, templateId: string, i: MakeInput) {
  const p = await makePreview(user, templateId, i)
  if (p.blockers.length) throw new EventsError('BLOCKED', p.blockers.join(' · '), 409)
  const t = await rowFor(templateId)
  const v = inputOf(t)
  const manager = i.managerUserId || user.id
  const made = await createEvent(user, {
    kind: v.kind, titleEn: v.titleEn, titleAr: v.titleAr, descriptionEn: v.summaryEn, descriptionAr: v.summaryAr,
    placeKind: i.placeKind, campusId: i.campusId ?? null, address: i.address ?? null, onlineUrl: i.onlineUrl || null, audience: i.audience ?? 'ANYONE',
    ageFrom: v.ageFrom, ageTo: v.ageTo, maxSeats: p.event.seats, certificate: v.certificate, stamp: v.stamp, managerUserId: manager,
    days: templateDays(i.date, i.start, p.event.end, v),
    prices: p.costing.price > 0 ? [{ who: 'CHILD', group: 'ANY', amount: p.costing.price }] : [],
  })
  await prisma.event.update({ where: { id: made.id }, data: { templateId: t.id, templateVer: t.version, sourceKey: `TEMPLATE:${t.id}`, plan: v.pieces, safety: v.safety.length ? v.safety : undefined, marketing: (t.marketing as object | null) ?? undefined } })
  let tasks = 0
  for (const [n, task] of p.prep.entries()) {
    try {
      await prisma.workTask.create({ data: {
        title: `${task.title.ar} — ${v.titleAr}`.slice(0, 200), assigneeId: task.assigneeId, createdById: user.id, dueDate: task.due,
        sourceKey: `EVENT_PREP:${made.id}:${n}`, campusId: i.campusId ?? null, href: `/dashboard/events?id=${made.id}`,
      } })
      tasks++
    } catch (err) { console.warn('[EVENT_PREP_TASK]', err) }
  }
  let invited: { children: number } | null = null
  if (i.publish) {
    await publishEvent(user, made.id)
    if (i.invite) invited = await inviteFamilies(user, made.id).catch(() => null)
  }
  return { id: made.id, slug: made.slug, tasks, published: !!i.publish, invited: invited?.children ?? 0 }
}

// ─── on the day ────────────────────────────────────────────────────────────────────────────────────────────────────

/** S1263: the run sheet of an event, per age copy, with who runs each piece. */
export async function runSheetFor(user: Who, eventId: string, date?: string | null) {
  const e = await eventFor(user, eventId)
  const days = sortDays(e.days)
  const day = days.find((d) => d.date === date) ?? days.find((d) => d.date >= cairoToday()) ?? days.at(-1)!
  // batch 5: a camp's day runs its own pieces; a day without its own plan runs the event's
  const own = dayPlanOf(day.plan)
  const pieces = own?.pieces.length ? own.pieces : (e.plan as Piece[] | null) ?? []
  const bands = bandsOf(pieces)
  const votes = await prisma.eventPieceVote.groupBy({ by: ['pieceId'], where: { eventId }, _count: { _all: true } })
  return {
    id: e.id, title: { en: e.titleEn, ar: e.titleAr }, date: day.date, start: day.start, bands, goal: own?.goal ?? null, isShow: day.isShow,
    days: days.map((d) => ({ date: d.date, isShow: d.isShow })),
    sheets: Object.fromEntries(bands.map((b) => [b, runSheet(pieces, day.start, b as AgeBand)])),
    safety: ((e.safety as TemplateInput['safety'] | null) ?? []), safetyDoneAt: e.safetyDoneAt,
    votes: Object.fromEntries(votes.map((x) => [x.pieceId, x._count._all])),
  }
}

/** S1254: the safety list is ticked by the person in charge before the door opens. */
export async function tickSafety(user: Who, eventId: string, ticked: number) {
  const e = await eventFor(user, eventId)
  const list = (e.safety as unknown[] | null) ?? []
  if (!list.length) return { done: true }
  if (ticked !== list.length) throw new EventsError('SAFETY', 'Tick every line of the safety list · علّم على كل سطر في قائمة الأمان', 409)
  await prisma.event.update({ where: { id: eventId }, data: { safetyDoneAt: new Date(), safetyDoneBy: user.id } })
  return { done: true }
}

/** S1262: one tap at the exit «what did you like most?». */
export async function votePiece(user: Who, eventId: string, pieceId: string) {
  const e = await eventFor(user, eventId)
  const all = [...((e.plan as Piece[] | null) ?? []), ...e.days.flatMap((d) => dayPlanOf(d.plan)?.pieces ?? [])]
  if (!all.some((p) => p.id === pieceId)) throw new EventsError('NOT_FOUND', 'Piece not found · الفقرة مش موجودة', 404)
  await prisma.eventPieceVote.create({ data: { eventId, pieceId } })
  return { ok: true }
}

/** S1242: «what we learned» — on the event, and on its template for next time. */
export async function addLessons(user: Who, eventId: string, text: string) {
  const e = await eventFor(user, eventId)
  const clean = text.trim().slice(0, 2000)
  if (clean.length < 3) throw new EventsError('INVALID', 'Write a few words · اكتب كلمتين', 400)
  await prisma.event.update({ where: { id: eventId }, data: { lessons: clean } })
  if (e.templateId) {
    const t = await prisma.eventTemplate.findUnique({ where: { id: e.templateId }, select: { lessons: true } })
    const list = ((t?.lessons ?? []) as { eventId: string }[]).filter((l) => l.eventId !== eventId)
    await prisma.eventTemplate.update({ where: { id: e.templateId }, data: { lessons: [...list, { at: new Date().toISOString(), eventId, by: user.id, text: clean }].slice(-30) } })
  }
  return { saved: true }
}

/** S1258: seasons coming in 30 days whose template was not used for an event in that season yet (today task). */
export async function seasonsDue(today = cairoToday()) {
  const rows = await prisma.eventTemplate.findMany({ where: { status: 'APPROVED', season: { not: 'ANY' } }, select: { id: true, titleAr: true, titleEn: true, season: true } })
  const out = []
  for (const r of rows) {
    const start = nextSeasonStart(r.season as never, today)
    if (!start || daysBetween(today, start) > 30) continue
    const used = await prisma.event.count({ where: { templateId: r.id, status: { not: 'CANCELLED' }, days: { some: { date: { gte: today } } } } })
    if (!used) out.push({ id: r.id, title: { en: r.titleEn, ar: r.titleAr }, season: r.season, start, inDays: daysBetween(today, start) })
  }
  return out
}

/** The ready templates (S1223) are written once. */
async function seedTemplates(userId: string) {
  // the setting keeps the keys already planted (a template the team deleted never comes back; new ready ones arrive once).
  // `true` = the first 25 (before 18/12 batch 2)
  const { getSetting, setSetting } = await import('@/lib/settings/app-settings')
  const { READY_TEMPLATES } = await import('./ready-templates')
  const was = await getSetting<boolean | string[]>('events.templatesSeeded', false)
  const done = new Set(Array.isArray(was) ? was : was === true ? READY_TEMPLATES.slice(0, 25).map((r) => r.key!) : [])
  const todo = READY_TEMPLATES.filter((r) => !done.has(r.key!))
  if (!todo.length) return
  // two people opening the list for the first time together must not clash on the key (20/12: it answered 500)
  const data = todo.map((r) => { const v = templateSchema.parse(r); return { ...columns(v), key: v.key!, builtIn: true, createdById: userId } })
  // the database may still stop one of them (a deadlock, P2034): nothing was saved by it, so it asks again
  for (let n = 1; ; n++) {
    try { await prisma.eventTemplate.createMany({ data, skipDuplicates: true }); break } catch (err) {
      if ((err as { code?: string }).code !== 'P2034' || n === 5) throw err
      await new Promise((ok) => setTimeout(ok, 60 * n + Math.random() * 60))
    }
  }
  await setSetting('events.templatesSeeded', READY_TEMPLATES.map((r) => r.key!), userId).catch(() => undefined)
}
