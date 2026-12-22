/**
 * «Continue in a group» after a camp (owner 21/12: S1294 + S1621–S1630 + S1761–S1772) — engine. Pure rules: ./go-rules.ts.
 *
 * makeOffers()  at the closing: one row per child who came (SKIPPED with why, or OFFERED with when to send);
 * goSweep()     the daily job (+ the closing): send what is due (one message per family, one code per child), see who
 *               booked another way, remind, end the offer, then a call task in the CRM;
 * familyGo()    the family's cards: groups that fit (coach level > test result > the course's first level), book with one press;
 * goPanel()     the team's view of one event: its choices, the children, the coach's level and note, the numbers.
 * Booking is the normal booking (lib/bookings book()): the group's rules, the held seat and the invoice stay as they are.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { EventsError, eventFor, type Full } from './engine'
import type { Who } from '@/lib/places/server'
import { HOST_LIST } from './host-list'
import {
  cleanLayer, fillGo, goAddDays, goFunnel, goIsOn, mergeGo, namesOf, nextStep, offerText, sendAtOf, untilOf, whoGets,
  type GoLayer, type GoRow, type GoSettings, findChild, DEAD_BOOKING,
} from './go-rules'

const KEY = 'events.go'
const num = (v: unknown) => Number(v ?? 0)
const DAY = 86_400_000
const ageOn = (dob: string | null | undefined, day: string) => {
  if (!dob) return null
  const [y, m, d] = dob.slice(0, 10).split('-').map(Number)
  const [ty, tm, td] = day.split('-').map(Number)
  return ty - y - (tm < m || (tm === m && td < d) ? 1 : 0)
}

// ── settings ─────────────────────────────────────────────────────────────────

export async function goStore() {
  const raw = (await getSetting(KEY, {})) as { company?: unknown; campuses?: Record<string, unknown> }
  const campuses: Record<string, GoLayer> = {}
  for (const [k, v] of Object.entries(raw?.campuses ?? {})) campuses[k] = cleanLayer(v)
  return { company: cleanLayer(raw?.company), campuses }
}
export async function goSettingsFor(campusId: string | null, eventRaw?: unknown): Promise<{ s: GoSettings; own: boolean | null }> {
  const st = await goStore()
  const ev = cleanLayer(eventRaw)
  const own = eventRaw && typeof eventRaw === 'object' && typeof (eventRaw as { on?: unknown }).on === 'boolean' ? ((eventRaw as { on: boolean }).on) : null
  return { s: mergeGo(st.company, campusId ? st.campuses[campusId] ?? {} : {}, ev), own }
}
/** Company (campusId null) or one branch. Only the fields sent are kept; a branch layer with nothing left is removed. */
export async function saveGoLayer(userId: string, campusId: string | null, input: unknown) {
  const st = await goStore()
  const layer = cleanLayer(input)
  if (campusId) {
    if (!(await prisma.campus.findUnique({ where: { id: campusId }, select: { id: true } }))) throw new EventsError('NOT_FOUND', 'Branch not found · الفرع مش موجود', 404)
    if (Object.keys(layer).length) st.campuses[campusId] = layer
    else delete st.campuses[campusId]
  } else st.company = layer
  await setSetting(KEY, st, userId)
  return goStore()
}
export async function saveEventGo(user: Who, eventId: string, input: unknown) {
  const e = await eventFor(user, eventId)
  const layer = cleanLayer(input) as Record<string, unknown>
  const on = input && typeof input === 'object' && typeof (input as { on?: unknown }).on === 'boolean' ? (input as { on: boolean }).on : undefined
  const v = { ...layer, ...(on !== undefined ? { on } : {}) }
  await prisma.event.update({ where: { id: e.id }, data: { goOffer: Object.keys(v).length ? (v as Prisma.InputJsonValue) : Prisma.DbNull } })
  return goPanel(user, eventId)
}

// ── the closing ──────────────────────────────────────────────────────────────

/** One row per child who came. Rows the coach made before (NEW) keep the level and note. Returns how many get the offer. */
export async function makeOffers(e: Full, now = new Date()): Promise<number> {
  const { s, own } = await goSettingsFor(e.campusId, (e as { goOffer?: unknown }).goOffer)
  if (!goIsOn(s, e.kind, own)) return 0
  const today = cairoToday()
  const kids = await prisma.eventAttendee.findMany({
    where: { eventId: e.id, kind: 'CHILD', booking: { status: 'CONFIRMED' }, checkins: { some: {} } },
    select: { id: true, name: true, birthDate: true, studentId: true, memberId: true, checkins: { select: { dayId: true } }, booking: { select: { guardianId: true, contactPhone: true, channel: true } } },
  })
  if (!kids.length) return 0
  const have = new Map((await prisma.eventGoOffer.findMany({ where: { eventId: e.id }, select: { attendeeId: true, status: true } })).map((r) => [r.attendeeId, r.status]))
  const studentIds = kids.map((k) => k.studentId).filter((x): x is string => !!x)
  const [learning, students] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: 'ACTIVE', classSection: { kind: 'GROUP', status: 'ACTIVE' } }, select: { studentId: true } }),
    prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, dateOfBirth: true, campusId: true } }),
  ])
  const isStudent = new Set(learning.map((x) => x.studentId))
  const studentOf = new Map(students.map((x) => [x.id, x]))
  const sendAt = sendAtOf(s, today, now)
  let offered = 0
  for (const k of kids) {
    const st = have.get(k.id)
    if (st && st !== 'NEW') continue
    const dob = k.birthDate ?? (k.studentId ? studentOf.get(k.studentId)?.dateOfBirth?.toISOString().slice(0, 10) : null)
    const fit = whoGets({
      daysCame: new Set(k.checkins.map((c) => c.dayId)).size, age: ageOn(dob, today), isStudent: !!k.studentId && isStudent.has(k.studentId),
      fromSchool: k.booking.channel === HOST_LIST, hasFamily: !!(k.booking.guardianId || k.booking.contactPhone),
    }, s)
    const data = {
      guardianId: k.booking.guardianId, phone: k.booking.contactPhone || null, studentId: k.studentId, childName: k.name.slice(0, 120),
      personKey: k.studentId ? `s:${k.studentId}` : k.memberId ? `m:${k.memberId}` : null,
      campusId: (k.studentId ? studentOf.get(k.studentId)?.campusId : null) ?? e.campusId,
      status: fit.ok ? 'OFFERED' : 'SKIPPED', reason: 'why' in fit ? fit.why : null, sendAt: fit.ok ? sendAt : null,
    }
    if (st) await prisma.eventGoOffer.update({ where: { attendeeId: k.id }, data })
    else await prisma.eventGoOffer.create({ data: { ...data, eventId: e.id, attendeeId: k.id } }).catch(() => null)
    if (fit.ok) offered++
  }
  if (offered && s.send.when === 'CLOSE') await sendDue(now, e.id).catch((err) => console.warn('[EVENT_GO_SEND]', err))
  return offered
}

// ── sending ──────────────────────────────────────────────────────────────────

type Row = NonNullable<Awaited<ReturnType<typeof prisma.eventGoOffer.findFirst>>>
const familyKey = (r: Pick<Row, 'guardianId' | 'phone' | 'id'>) => r.guardianId ? `g:${r.guardianId}` : r.phone ? `p:${r.phone}` : `o:${r.id}`
const groupBy = <T>(l: T[], key: (x: T) => string) => { const m = new Map<string, T[]>(); for (const x of l) m.set(key(x), [...(m.get(key(x)) ?? []), x]); return m }
const origin = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/+$/, '')

/** Codes for the children who get a discount: one batch per event and sending, one code per child (a code is one use per mobile). */
async function codesFor(e: { id: string; createdById: string }, s: GoSettings, count: number, until: string): Promise<string[]> {
  if (!count || (s.offer.kind !== 'PERCENT' && s.offer.kind !== 'AMOUNT') || !(s.offer.value > 0)) return []
  const { createBatch } = await import('@/lib/site/codes-store')
  const made = await createBatch(e.createdById, {
    batch: `GO-${e.id.slice(-8).toUpperCase()}`, count, kind: s.offer.kind, value: s.offer.kind === 'PERCENT' ? Math.min(100, s.offer.value) : s.offer.value,
    duration: s.offer.months, scope: 'ANY', scopeIds: [], maxUses: 1, expiresAt: until, note: `EVENT_GO:${e.id}`, unlocks: false, partnerId: null, startLevelId: null,
  })
  // scenario 2: with the brothers' discount the bigger one wins (a code that is not stackable stands alone)
  await prisma.discountType.update({ where: { id: made.discountTypeId }, data: { stackable: false } }).catch(() => null)
  return made.codes
}

async function familyOfRow(r: Pick<Row, 'guardianId' | 'phone'>) {
  const g = r.guardianId ? await prisma.guardian.findUnique({ where: { id: r.guardianId }, select: { id: true, userId: true, firstName: true, phoneNumber: true } }) : null
  return { userId: g?.userId ?? null, phone: g?.phoneNumber ?? r.phone ?? null, parent: g?.firstName ?? '', hasAccount: !!g }
}

async function message(key: 'EVENT_GO_OFFER' | 'EVENT_GO_REMIND', rows: Row[], e: { id: string; titleAr: string; titleEn: string }, s: GoSettings) {
  const to = await familyOfRow(rows[0])
  if (!to.phone && !to.userId) return false
  const until = rows[0].until
  const link = to.hasAccount ? `${origin()}/dashboard/events?go=1` : s.groups.slug ? `${origin()}/register?course=${encodeURIComponent(s.groups.slug)}` : `${origin()}/register`
  const { ensureBuiltIns, sendTemplate } = await import('@/lib/messages/engine')
  await ensureBuiltIns()
  const out = await sendTemplate(key, { phone: to.phone ?? '', userId: to.userId }, {
    parent: to.parent, child: namesOf(rows.map((r) => r.childName.split(' ')[0]), true), event: e.titleAr,
    offer: offerText(s.offer, until, true), until: until ? `${until.slice(8, 10)}/${until.slice(5, 7)}` : '', link,
  }, { relatedType: 'EVENT_GO', relatedId: e.id, origin: origin() }).catch((err) => { console.warn('[EVENT_GO_MSG]', err); return [] })
  return out.length > 0
}

/** Sends the offers whose time came (one event, or all). Each row is claimed first, so two runs never send twice. */
export async function sendDue(now = new Date(), eventId?: string) {
  const due = await prisma.eventGoOffer.findMany({ where: { status: 'OFFERED', sentAt: null, sendAt: { lte: now }, ...(eventId ? { eventId } : {}) }, take: 500 })
  let sent = 0
  for (const [evId, rows] of groupBy(due, (r) => r.eventId)) {
    const e = await prisma.event.findUnique({ where: { id: evId }, select: { id: true, titleAr: true, titleEn: true, campusId: true, createdById: true, goOffer: true } })
    if (!e) continue
    const { s } = await goSettingsFor(e.campusId, e.goOffer)
    const today = cairoToday()
    const until = untilOf(s, today)
    const mine: Row[] = []
    for (const r of rows) {
      const c = await prisma.eventGoOffer.updateMany({ where: { id: r.id, sentAt: null, status: 'OFFERED' }, data: { sentAt: now, until } })
      if (c.count) mine.push({ ...r, sentAt: now, until })
    }
    const codes = await codesFor(e, s, mine.length, until).catch((err) => { console.warn('[EVENT_GO_CODES]', err); return [] as string[] })
    for (const [i, r] of mine.entries()) if (codes[i]) { await prisma.eventGoOffer.update({ where: { id: r.id }, data: { code: codes[i] } }); r.code = codes[i] }
    for (const fam of groupBy(mine, (r) => familyKey(r)).values()) if (await message('EVENT_GO_OFFER', fam, e, s)) sent += fam.length
  }
  return sent
}

/** Scenario 12 + the no-account family: a booking / a group made another way closes the offer (no reminder after it). */
async function seeElsewhere() {
  const open = await prisma.eventGoOffer.findMany({ where: { status: { in: ['OFFERED', 'EXPIRED'] }, sentAt: { not: null } }, take: 1000 })
  let moved = 0
  const { familyOf } = await import('@/lib/accounts/engine')
  for (const r of open) {
    const since = r.sentAt!
    // the child as the family has it now: a member may have become a student, a child without an account may have one
    const guardian = r.studentId ? null : r.guardianId ?? (r.phone ? (await prisma.guardian.findFirst({ where: { phoneNumber: r.phone }, select: { id: true } }))?.id ?? null : null)
    const child = guardian ? findChild(await familyOf(guardian), r) : null
    const studentId = r.studentId ?? child?.studentId ?? null
    const member = child?.memberId ?? null
    if (!studentId && !member) continue
    const enrol = studentId ? await prisma.studentEnrollment.findFirst({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] }, createdAt: { gte: since }, classSection: { kind: { in: ['GROUP', 'RECORDED'] } } }, select: { id: true } }) : null
    const booking = enrol ? null : await prisma.courseBooking.findFirst({
      where: {
        createdAt: { gte: since }, status: { notIn: ['CANCELLED', 'REJECTED', 'EXPIRED'] },
        OR: [
          ...(studentId ? [{ studentId }] : []),
          ...(member && guardian ? [{ guardianId: guardian, memberId: member }] : []),
        ],
      },
      select: { id: true },
    })
    if (!enrol && !booking) continue
    const c = await prisma.eventGoOffer.updateMany({ where: { id: r.id, status: r.status }, data: { status: 'ELSEWHERE', bookingId: booking?.id ?? null, bookedAt: new Date(), decidedAt: new Date() } })
    moved += c.count
  }
  return moved
}

/** A booking that ended (refused, cancelled, not paid in time) opens the offer again while its days last; the code came back with it. */
async function reopenDead(guardianId?: string) {
  const rows = await prisma.eventGoOffer.findMany({
    where: { status: { in: ['BOOKED', 'ELSEWHERE'] }, bookingId: { not: null }, bookedAt: { gte: new Date(Date.now() - 30 * DAY) }, ...(guardianId ? { guardianId } : {}) },
    select: { id: true, bookingId: true, status: true, until: true }, take: 1000,
  })
  if (!rows.length) return 0
  const dead = new Set((await prisma.courseBooking.findMany({ where: { id: { in: rows.map((r) => r.bookingId!) }, status: { in: DEAD_BOOKING } }, select: { id: true } })).map((b) => b.id))
  const today = cairoToday()
  let n = 0
  for (const r of rows.filter((x) => dead.has(x.bookingId!)))
    n += (await prisma.eventGoOffer.updateMany({ where: { id: r.id, status: r.status, bookingId: r.bookingId }, data: { status: r.until && today <= r.until ? 'OFFERED' : 'EXPIRED', bookingId: null, bookedAt: null, decidedAt: null } })).count
  return n
}

async function crmTask(rows: Row[], e: { id: string; slug: string; titleAr: string; campusId: string | null; managerUserId: string | null; createdById: string }, s: GoSettings, title: string) {
  const to = await familyOfRow(rows[0])
  const { touchContact } = await import('@/lib/crm/engine')
  const cid = await touchContact({ kind: 'FAMILY', name: rows[0].childName, phone: to.phone, guardianId: rows[0].guardianId, campusId: e.campusId, source: `EVENT:${e.slug}`, event: { kind: 'NOTE', refType: 'EVENT', refId: e.id, note: title } }).catch(() => null)
  if (!cid) return false
  const { assignee } = await import('./template-engine')
  const owner = s.crm.who === 'USER' && s.crm.userId ? s.crm.userId : await assignee(s.crm.who === 'MANAGER' ? 'MANAGER' : 'SECRETARY', e.campusId, e.managerUserId || e.createdById)
  await prisma.crmTask.create({ data: { contactId: cid, assignedToId: owner, title: title.slice(0, 200), dueAt: new Date() } })
  return true
}

let last = 0
/** The daily job (and the badge poll, at most every 10 minutes). */
export async function goSweep(now = new Date(), force = false) {
  if (!force && now.getTime() - last < 600_000) return { sent: 0, elsewhere: 0, reminded: 0, expired: 0, tasks: 0 }
  last = now.getTime()
  const sent = await sendDue(now)
  await reopenDead()
  const elsewhere = await seeElsewhere()
  const today = cairoToday()
  let reminded = 0, expired = 0, tasks = 0
  const rows = await prisma.eventGoOffer.findMany({ where: { OR: [{ status: 'OFFERED', sentAt: { not: null } }, { status: 'EXPIRED', crmAt: null }] }, take: 2000 })
  for (const [evId, list] of groupBy(rows, (r) => r.eventId)) {
    const e = await prisma.event.findUnique({ where: { id: evId }, select: { id: true, slug: true, titleAr: true, titleEn: true, campusId: true, managerUserId: true, createdById: true, goOffer: true } })
    if (!e) continue
    const { s } = await goSettingsFor(e.campusId, e.goOffer)
    const steps = groupBy(list, (r) => nextStep(r, s, now, today) ?? '')
    for (const fam of groupBy(steps.get('REMIND') ?? [], (r) => familyKey(r)).values()) {
      const c = await prisma.eventGoOffer.updateMany({ where: { id: { in: fam.map((r) => r.id) }, remindCount: fam[0].remindCount }, data: { remindCount: { increment: 1 }, remindedAt: now } })
      if (c.count && (await message('EVENT_GO_REMIND', fam, e, s))) reminded += fam.length
    }
    const ending = steps.get('EXPIRE') ?? []
    if (ending.length) expired += (await prisma.eventGoOffer.updateMany({ where: { id: { in: ending.map((r) => r.id) }, status: 'OFFERED' }, data: { status: 'EXPIRED' } })).count
    for (const fam of groupBy(steps.get('CRM') ?? [], (r) => familyKey(r)).values()) {
      const c = await prisma.eventGoOffer.updateMany({ where: { id: { in: fam.map((r) => r.id) }, crmAt: null }, data: { crmAt: now } })
      if (c.count && (await crmTask(fam, e, s, fillGo(s.crm.text, { child: namesOf(fam.map((r) => r.childName), true), event: e.titleAr })).catch((err) => { console.warn('[EVENT_GO_CRM]', err); return false }))) tasks++
    }
  }
  return { sent, elsewhere, reminded, expired, tasks }
}

// ── the family ───────────────────────────────────────────────────────────────

type Guardian = { id: string; userId: string; firstName: string; lastName: string; phoneNumber: string; city: string | null; partnerId: string | null }
const guardianOf = (id: string) => prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } }) as Promise<Guardian | null>

async function familyRows(g: Guardian, ids?: string[]) {
  return prisma.eventGoOffer.findMany({
    where: { ...(ids ? { id: { in: ids } } : {}), sentAt: { not: null }, OR: [{ guardianId: g.id }, { guardianId: null, phone: g.phoneNumber }] },
    orderBy: { createdAt: 'desc' }, take: 40,
  })
}

/** The groups one child may take: the level (coach > test > the course's first), the place rule, a free seat, starting soon. */
async function choicesFor(g: Guardian, r: Row, s: GoSettings) {
  const { familyOf, coursesFor } = await import('@/lib/accounts/engine')
  const person = findChild(await familyOf(g.id), r)
  if (!person) return { person: null, slug: s.groups.slug, level: null, groups: [], test: null, fit: 'NO_PERSON' as const }
  let levelId = r.coachLevelId
  let slug = s.groups.slug
  let test: { slug: string; done: boolean } | null = null
  if (s.groups.source === 'TEST' && s.groups.testSlug) {
    const path = (await (await import('@/lib/tests/path')).familyPaths(g.id, [person])).get(person.key)
    const done = path?.level ?? path?.track ?? null
    test = { slug: s.groups.testSlug, done: !!done }
    if (done && r.sentAt && done.finishedAt >= r.sentAt && !r.testedAt) await prisma.eventGoOffer.update({ where: { id: r.id }, data: { testedAt: done.finishedAt } }).catch(() => null)
    if (!levelId && path?.level?.levelId) levelId = path.level.levelId
    if (!slug && done?.courseSlug) slug = done.courseSlug
  }
  const { publicCatalog } = await import('@/lib/site/courses-store')
  const { courseLevels } = await import('@/lib/bookings/engine')
  const catalog = await publicCatalog()
  const level = levelId ? await prisma.level.findUnique({ where: { id: levelId }, select: { id: true, name: true, subjectId: true } }) : null
  const course = (level ? catalog.find((c) => c.slug === slug && c.courseIds.includes(level.subjectId)) ?? catalog.find((c) => c.courseIds.includes(level.subjectId)) : null) ?? catalog.find((c) => c.slug === slug) ?? null
  if (!course) return { person, slug, level: null, groups: [], test, fit: 'NO_COURSE' as const }
  const levels = await courseLevels(course)
  const lv = level && levels.some((l) => l.id === level.id) ? levels.find((l) => l.id === level.id)! : levels[0]
  if (!lv) return { person, slug: course.slug, level: null, groups: [], test, fit: 'NO_COURSE' as const }
  const fit = (await coursesFor(g.id, person)).courses.find((c) => c.slug === course.slug)?.fit ?? 'TOO_YOUNG'
  if (fit === 'ENROLLED') return { person, slug: course.slug, level: { id: lv.id, name: lv.name }, groups: [], test, fit: 'ENROLLED' as const }
  const { canBook } = await import('@/lib/accounts/rules')
  if (!canBook(fit as never) && !r.coachLevelId) return { person, slug: course.slug, level: { id: lv.id, name: lv.name }, groups: [], test, fit: 'NOT_SUITABLE' as const }

  const { bookableGroupPlaces, partnerOnlyFor } = await import('@/lib/partners/join')
  const { groupSeats } = await import('@/lib/groups/capacity')
  const { cyclePrice } = await import('@/lib/pricing/group-price')
  const latest = goAddDays(cairoToday(), s.groups.startWithinDays)
  const near = s.groups.place === 'BRANCH' ? [{ campusId: r.campusId ?? '-' }] : s.groups.place === 'BRANCH_ONLINE' ? [{ campusId: r.campusId ?? '-' }, { campus: { kind: 'ONLINE' } }] : null
  const rows = await prisma.classSection.findMany({
    where: {
      levelId: lv.id, status: 'ACTIVE', isActive: true, kind: 'GROUP',
      AND: [{ OR: bookableGroupPlaces(g.partnerId ?? null, await partnerOnlyFor(g.partnerId)) }, ...(near ? [{ OR: near }] : []), { OR: [{ startDate: null }, { startDate: { lte: new Date(`${latest}T23:59:59+02:00`) } }] }],
    },
    select: { id: true, className: true, sectionName: true, scheduleSlots: true, startDate: true, priceOverride: true, campus: { select: { id: true, name: true, kind: true } } },
    take: 40,
  })
  const full = await prisma.level.findUnique({ where: { id: lv.id } })
  const groups = []
  for (const x of rows) {
    const seats = await groupSeats(x.id)
    if (seats.full || seats.free === 0) continue
    const slots = Array.isArray(x.scheduleSlots) ? (x.scheduleSlots as { dayOfWeek: number; time: string }[]).filter((y) => typeof y?.dayOfWeek === 'number' && typeof y?.time === 'string') : []
    groups.push({
      id: x.id, name: [x.className, x.sectionName].filter(Boolean).join(' '), campusId: x.campus.id, campusName: x.campus.name, online: x.campus.kind === 'ONLINE',
      own: x.campus.id === r.campusId, slots, startDate: x.startDate ? x.startDate.toISOString().slice(0, 10) : null, free: seats.free,
      price: full ? await cyclePrice(full as never, x.campus.id, x.priceOverride) : null,
    })
  }
  // own branch first, then online; a group with known times before one without, then the soonest start
  groups.sort((a, b) => Number(b.own) - Number(a.own) || Number(b.online) - Number(a.online) || Number(b.slots.length > 0) - Number(a.slots.length > 0) || (a.startDate ?? '0000').localeCompare(b.startDate ?? '0000'))
  return { person, slug: course.slug, level: { id: lv.id, name: lv.name }, groups: groups.slice(0, s.groups.max), test, fit: 'OK' as const }
}

/** The family's cards (one per camp), with the groups of each child. Opening them counts as «opened». */
export async function familyGo(guardianId: string) {
  const g = await guardianOf(guardianId)
  if (!g) return []
  await goSweep().catch(() => null)
  // opened again, unless the child is in a group anyway (e.g. the group moved to its next month meanwhile)
  if (await reopenDead(g.id).catch(() => 0)) await seeElsewhere().catch(() => null)
  const all = await familyRows(g)
  const recent = Date.now() - 14 * DAY
  const rows = all.filter((r) => r.status === 'OFFERED' || ((r.status === 'BOOKED' || r.status === 'ELSEWHERE') && (r.bookedAt?.getTime() ?? 0) > recent))
  const unopened = rows.filter((r) => !r.openedAt && r.status === 'OFFERED').map((r) => r.id)
  if (unopened.length) await prisma.eventGoOffer.updateMany({ where: { id: { in: unopened }, openedAt: null }, data: { openedAt: new Date() } })
  const today = cairoToday()
  const cards = []
  for (const [evId, list] of groupBy(rows, (r) => r.eventId)) {
    const e = await prisma.event.findUnique({ where: { id: evId }, select: { id: true, slug: true, titleAr: true, titleEn: true, campusId: true, goOffer: true } })
    if (!e) continue
    const { s } = await goSettingsFor(e.campusId, e.goOffer)
    const atts = await prisma.eventAttendee.findMany({ where: { id: { in: list.map((r) => r.attendeeId) } }, select: { id: true, photos: true, certificateId: true, note: true, booking: { select: { photoConsent: true } } } })
    const children = []
    for (const r of list) {
      const a = atts.find((x) => x.id === r.attendeeId)
      const ch = r.status === 'OFFERED' ? await choicesFor(g, r, s) : null
      const lv = r.coachLevelId && s.coachLevelToFamily ? await prisma.level.findUnique({ where: { id: r.coachLevelId }, select: { name: true } }) : null
      const photos = Array.isArray(a?.photos) ? (a!.photos as { url?: string }[]).map((p) => p?.url).filter((u): u is string => typeof u === 'string') : []
      const booked = r.bookingId ? await prisma.courseBooking.findUnique({ where: { id: r.bookingId }, select: { status: true, classSectionId: true } }) : null
      const gname = booked?.classSectionId ? await prisma.classSection.findUnique({ where: { id: booked.classSectionId }, select: { className: true, sectionName: true } }) : null
      children.push({
        id: r.id, name: r.childName, status: r.status, until: r.until, live: !!r.until && today <= r.until, code: r.until && today <= r.until ? r.code : null,
        photo: s.card.photo && a?.booking.photoConsent !== false ? photos[0] ?? null : null,
        certificate: s.card.certificate && a?.certificateId ? `/verify?id=${a.certificateId}` : null,
        coachNote: s.card.coachNote ? r.coachNote ?? null : null, coachLevel: lv?.name ?? null,
        trialAsked: !!r.trialAt,
        booked: booked ? { status: booked.status, group: gname ? [gname.className, gname.sectionName].filter(Boolean).join(' ') : null } : null,
        choices: ch ? { fit: ch.fit, level: ch.level, groups: ch.groups, test: ch.test ? { done: ch.test.done, link: `/t/${ch.test.slug}?person=${encodeURIComponent(ch.person?.key ?? '')}&src=event-go&back=${encodeURIComponent('/dashboard/events?go=1')}` } : null, slug: ch.slug, person: !!ch.person } : null,
      })
    }
    const first = list[0]
    const names = namesOf(list.map((r) => r.childName.split(' ')[0]), true)
    const vars = { child: names, event: e.titleAr, offer: offerText(s.offer, first.until, true), until: first.until ?? '' }
    cards.push({ eventId: e.id, title: fillGo(s.card.title, vars), body: fillGo(s.card.body, vars), offer: { kind: s.offer.kind, text: offerText(s.offer, first.until, true) }, reasons: s.reasons, children })
  }
  return cards
}

/** Books one or more children of the family (brothers → the same group) with the normal booking. No group = the waiting list. */
export async function bookGo(guardianId: string, v: { ids: string[]; groupId?: string | null; campusId?: string | null }) {
  const g = await guardianOf(guardianId)
  if (!g) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  const rows = await familyRows(g, v.ids)
  if (!rows.length || rows.length !== v.ids.length) throw new EventsError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const { book, BookingError } = await import('@/lib/bookings/engine')
  const today = cairoToday()
  const out: { id: string; bookingId: string | null; status: string | null; inGroup: boolean }[] = []
  for (const r of rows) {
    if (r.status !== 'OFFERED' && r.status !== 'EXPIRED') throw new EventsError('STATE', 'This offer was answered already · العرض ده اترد عليه قبل كده', 409)
    const e = await prisma.event.findUnique({ where: { id: r.eventId }, select: { campusId: true, goOffer: true } })
    const { s } = await goSettingsFor(e?.campusId ?? null, e?.goOffer)
    const ch = await choicesFor(g, r, s)
    if (!ch.person || !ch.slug) throw new EventsError('NO_PERSON', 'Add the child to your family first · ضيف الطفل لعيلتك الأول', 409)
    if (ch.fit !== 'OK') throw new EventsError(ch.fit, ch.fit === 'ENROLLED' ? 'Already learning this course · بيتعلّم الكورس ده بالفعل' : 'No course suits this child here — we will call you · مفيش كورس مناسب للطفل هنا، هنكلّمكم', 409)
    const grp = v.groupId ? ch.groups.find((x) => x.id === v.groupId) : null
    if (v.groupId && !grp) throw new EventsError('NO_GROUP', 'This group is not free for this child any more · الجروب ده مبقاش متاح للطفل ده', 409)
    const code = r.code && r.until && today <= r.until ? r.code : null
    try {
      const b = await book(g, {
        person: ch.person.key, slug: ch.slug, mode: grp?.online ? 'ONLINE' : 'BRANCH', groupId: grp?.id ?? null,
        campusId: grp?.campusId ?? v.campusId ?? r.campusId, link: grp?.id ?? null, code, agree: true,
      } as never, { source: 'EVENT_GO' })
      const made = b as { id?: string; status?: string } | null
      const id = made?.id ?? null
      await prisma.eventGoOffer.update({ where: { id: r.id }, data: { status: 'BOOKED', bookingId: id, bookedAt: new Date(), decidedAt: new Date() } })
      out.push({ id: r.id, bookingId: id, status: made?.status ?? null, inGroup: !!grp })
    } catch (err) {
      if (err instanceof BookingError) throw new EventsError(err.code, err.message, err.status)
      throw err
    }
  }
  return out
}

/** «No, thank you» with a reason from the list: no reminder and no call after it (scenario 9). */
export async function declineGo(guardianId: string, v: { ids: string[]; reason: string; note?: string | null }) {
  const g = await guardianOf(guardianId)
  if (!g) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  const rows = await familyRows(g, v.ids)
  if (!rows.length) throw new EventsError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const e = await prisma.event.findUnique({ where: { id: rows[0].eventId }, select: { campusId: true, goOffer: true } })
  const { s } = await goSettingsFor(e?.campusId ?? null, e?.goOffer)
  if (!s.reasons.some((x) => x.key === v.reason)) throw new EventsError('BAD_REASON', 'Choose a reason · اختار سبب', 400)
  const c = await prisma.eventGoOffer.updateMany({ where: { id: { in: rows.map((r) => r.id) }, status: { in: ['OFFERED', 'EXPIRED'] } }, data: { status: 'DECLINED', reason: v.reason, reasonNote: v.note?.trim().slice(0, 200) || null, decidedAt: new Date() } })
  return { declined: c.count }
}

/** The offer is a free trial session: the desk is asked to book it (a call task now). */
/** The family asks for a trial session, or (call = true: no course to book here) for a call. Once per offer; trialAt = asked. */
export async function trialGo(guardianId: string, id: string, call = false) {
  const g = await guardianOf(guardianId)
  if (!g) throw new EventsError('NOT_FOUND', 'Not found · مش موجود', 404)
  const [r] = await familyRows(g, [id])
  if (!r || r.status !== 'OFFERED') throw new EventsError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  if (r.trialAt) return { asked: true }
  const c = await prisma.eventGoOffer.updateMany({ where: { id: r.id, trialAt: null }, data: { trialAt: new Date() } })
  if (c.count) {
    const e = await prisma.event.findUnique({ where: { id: r.eventId }, select: { id: true, slug: true, titleAr: true, campusId: true, managerUserId: true, createdById: true, goOffer: true } })
    if (e) { const { s } = await goSettingsFor(e.campusId, e.goOffer); await crmTask([r], e, s, call ? `📞 كلّم أهل ${r.childName}: محتاجين كورس مناسب (بعد «${e.titleAr}»)` : `🎯 احجز حصة تجريبية لـ ${r.childName} (بعد «${e.titleAr}»)`).catch(() => null) }
  }
  return { asked: true }
}

// ── the team ─────────────────────────────────────────────────────────────────

/** Coach's level / note for one child (before or after the closing). */
export async function setCoach(user: Who, eventId: string, attendeeId: string, v: { levelId?: string | null; note?: string | null }) {
  await eventFor(user, eventId)
  const a = await prisma.eventAttendee.findFirst({ where: { id: attendeeId, eventId, kind: 'CHILD' }, select: { id: true, name: true, studentId: true, booking: { select: { guardianId: true, contactPhone: true } } } })
  if (!a) throw new EventsError('NOT_FOUND', 'Child not found · الطفل مش موجود', 404)
  if (v.levelId && !(await prisma.level.findUnique({ where: { id: v.levelId }, select: { id: true } }))) throw new EventsError('NOT_FOUND', 'Level not found · المستوى مش موجود', 404)
  const data = { ...(v.levelId !== undefined ? { coachLevelId: v.levelId || null } : {}), ...(v.note !== undefined ? { coachNote: v.note?.trim().slice(0, 300) || null } : {}) }
  await prisma.eventGoOffer.upsert({
    where: { attendeeId },
    update: data,
    create: { ...data, eventId, attendeeId, childName: a.name.slice(0, 120), studentId: a.studentId, guardianId: a.booking.guardianId, phone: a.booking.contactPhone || null, status: 'NEW' },
  })
  return { ok: true }
}

/** «Send now»: a closed event whose offers wait for their day go at once (and the ones never made are made). */
export async function sendNow(user: Who, eventId: string) {
  const e = await eventFor(user, eventId)
  if (e.status !== 'DONE') throw new EventsError('STATE', 'Close the event first · اقفل الفعالية الأول', 409)
  await makeOffers(e)
  await prisma.eventGoOffer.updateMany({ where: { eventId, status: 'OFFERED', sentAt: null }, data: { sendAt: new Date() } })
  return { sent: await sendDue(new Date(), eventId) }
}

async function goRows(eventId: string, s: GoSettings): Promise<(GoRow & { studentId: string | null; bookingStudent: string | null })[]> {
  const rows = await prisma.eventGoOffer.findMany({ where: { eventId } })
  const bookings = await prisma.courseBooking.findMany({ where: { id: { in: rows.map((r) => r.bookingId).filter((x): x is string => !!x) } }, select: { id: true, status: true, studentId: true, classSectionId: true } })
  const byId = new Map(bookings.map((b) => [b.id, b]))
  const out = []
  for (const r of rows) {
    const b = r.bookingId ? byId.get(r.bookingId) : null
    const sid = b?.studentId ?? r.studentId
    const done = r.status === 'BOOKED' || r.status === 'ELSEWHERE'
    const paid = done && (b ? b.status === 'CONFIRMED' : !!sid && (await prisma.studentEnrollment.count({ where: { studentId: sid, status: 'ACTIVE', createdAt: { gte: r.sentAt ?? r.createdAt } } })) > 0)
    const old = done && r.bookedAt && Date.now() - r.bookedAt.getTime() >= s.report.retentionDays * DAY
    const kept = !old ? null : !!sid && (await prisma.studentEnrollment.count({ where: { studentId: sid, status: 'ACTIVE' } })) > 0
    out.push({ status: r.status, reason: r.reason, sentAt: r.sentAt, openedAt: r.openedAt, testedAt: r.testedAt, bookedAt: r.bookedAt, paid, kept, queue: done && !!b && !b.classSectionId, studentId: r.studentId, bookingStudent: sid ?? null })
  }
  return out
}

/** S1622–S1626: the funnel, the money the groups brought in their first 3 months, the reasons, and earlier camps beside it. */
export async function goReport(e: { id: string; kind: string; campusId: string | null; goOffer?: unknown }) {
  const { s } = await goSettingsFor(e.campusId, e.goOffer)
  const rows = await goRows(e.id, s)
  const f = goFunnel(rows, rows.length)
  let groupsMoney = 0
  for (const r of rows.filter((x) => (x.status === 'BOOKED' || x.status === 'ELSEWHERE') && x.bookingStudent && x.bookedAt)) {
    const a = await prisma.feeInvoice.aggregate({ where: { studentId: r.bookingStudent!, classSectionId: { not: null }, createdAt: { gte: new Date(r.bookedAt!.getTime() - DAY), lte: new Date(r.bookedAt!.getTime() + 90 * DAY) } }, _sum: { paidAmount: true, refundedAmount: true } })
    groupsMoney += num(a._sum.paidAmount) - num(a._sum.refundedAmount)
  }
  const earlier = s.report.compare ? await prisma.event.findMany({ where: { kind: e.kind, status: 'DONE', id: { not: e.id }, closedAt: { not: null } }, orderBy: { closedAt: 'desc' }, take: 30, select: { id: true, titleAr: true, titleEn: true, closedAt: true } }) : []
  const compare = []
  for (const x of earlier) {
    const r = await prisma.eventGoOffer.findMany({ where: { eventId: x.id }, select: { status: true, bookingId: true } })
    if (!r.length) continue
    const inQueue = new Set((await prisma.courseBooking.findMany({ where: { id: { in: r.map((y) => y.bookingId).filter((y): y is string => !!y) }, classSectionId: null }, select: { id: true } })).map((y) => y.id))
    const cont = r.filter((y) => (y.status === 'BOOKED' || y.status === 'ELSEWHERE') && !(y.bookingId && inQueue.has(y.bookingId))).length
    compare.push({ id: x.id, titleAr: x.titleAr, titleEn: x.titleEn, day: x.closedAt!.toISOString().slice(0, 10), came: r.length, continued: cont, rate: Math.round((cont / r.length) * 100) })
    if (compare.length >= s.report.compare) break
  }
  return { ...f, groupsMoney: Math.round(groupsMoney * 100) / 100, compare, windowDays: s.report.windowDays, retentionDays: s.report.retentionDays }
}

/** The event's «continue in a group» tab. */
export async function goPanel(user: Who, eventId: string) {
  const e = await eventFor(user, eventId)
  const st = await goStore()
  const own = (e as { goOffer?: unknown }).goOffer
  const { s, own: on } = await goSettingsFor(e.campusId, own)
  const kids = await prisma.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, select: { id: true, name: true, studentId: true, checkins: { select: { dayId: true } } }, orderBy: { name: 'asc' } })
  const offers = new Map((await prisma.eventGoOffer.findMany({ where: { eventId } })).map((r) => [r.attendeeId, r]))
  const { publicCatalog } = await import('@/lib/site/courses-store')
  const { courseLevels } = await import('@/lib/bookings/engine')
  const catalog = await publicCatalog()
  const course = catalog.find((c) => c.slug === s.groups.slug) ?? null
  const levels = course ? (await courseLevels(course)).map((l) => ({ id: l.id, name: l.name })) : []
  const tests = await prisma.testDef.findMany({ where: { status: 'PUBLISHED' }, select: { slug: true, titleAr: true, titleEn: true, kind: true }, orderBy: { createdAt: 'desc' }, take: 50 })
  const bookingIds = [...offers.values()].map((o) => o.bookingId).filter((x): x is string => !!x)
  const bks = await prisma.courseBooking.findMany({ where: { id: { in: bookingIds } }, select: { id: true, status: true, classSectionId: true } })
  const gnames = new Map((await prisma.classSection.findMany({ where: { id: { in: bks.map((b) => b.classSectionId).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true } })).map((g) => [g.id, [g.className, g.sectionName].filter(Boolean).join(' ')]))
  const groupOf = new Map(bks.map((b) => [b.id, { status: b.status, group: b.classSectionId ? gnames.get(b.classSectionId) ?? null : null }]))
  return {
    on: goIsOn(s, e.kind, on), ownSwitch: on, kind: e.kind, closed: e.status === 'DONE',
    settings: s, layers: { company: st.company, campus: e.campusId ? st.campuses[e.campusId] ?? {} : {}, event: cleanLayer(own) },
    courses: catalog.map((c) => ({ slug: c.slug, title: c.title.ar || c.title.en || c.slug })), levels, tests: tests.map((t) => ({ slug: t.slug, title: t.titleAr || t.titleEn, kind: t.kind })),
    offerText: offerText(s.offer, null, true),
    children: kids.map((k) => {
      const o = offers.get(k.id)
      return {
        attendeeId: k.id, name: k.name, days: new Set(k.checkins.map((c) => c.dayId)).size, status: o?.status ?? null, reason: o?.reason ?? null,
        coachLevelId: o?.coachLevelId ?? null, coachNote: o?.coachNote ?? null, until: o?.until ?? null, sentAt: o?.sentAt ?? null, openedAt: o?.openedAt ?? null,
        remindCount: o?.remindCount ?? 0, crmAt: o?.crmAt ?? null, trialAt: o?.trialAt ?? null, code: o?.code ?? null,
        booking: o?.bookingId ? groupOf.get(o.bookingId) ?? null : null,
      }
    }),
    report: e.status === 'DONE' ? await goReport(e as never) : null,
  }
}
