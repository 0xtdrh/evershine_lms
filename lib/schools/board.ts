/**
 * Schools board (S1293, S1726–S1731, S1743–S1750, S1781–S1792 — owner 21/12): one row per school from «interested» to «working
 * partner». Server-only. Rules: ./board-rules.ts. Design: docs/design-schools-board.md.
 * - One school = its CRM files (kind SCHOOL, same name) + its partner (school / nursery). Nothing is counted twice or stored.
 * - A family belongs to the FIRST school that reached it (workshop / code / join link), and only when it was new to us then.
 * - Who sees what: every place = all; else the schools of my branches or the ones given to me. Money = Super Admin / Admin only.
 */
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { realDay } from '@/lib/validation/day'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces, type Places } from '@/lib/places/server'
import { contractState, daysLeft } from '@/lib/partners/rules'
import { CrmError, touchContact } from '@/lib/crm/engine'
import { schoolKey } from './rules'
import { withDesks } from './desk'
import {
  DEFAULT_BOARD, EMPTY_DESK, badTimeSchema, deskFor, bestMonth, boardSettingsSchema, firstTouch, needsWorkshop, nextStepOf, readBadTimes, resultOf, stageOf, stateOf, stayed, worthOf,
  type BadTime, type BoardSettings, type Life, type SchoolFacts, type SchoolStage, type SchoolState, type Step, type Touch, type Worth,
} from './board-rules'

type User = { id: string; role: string }
const KEY = 'schools.board'
const DAY = 86_400_000
const num = (v: unknown) => Number(v ?? 0)
const ymd = (d: Date) => d.toISOString().slice(0, 10)
const daysAgo = (d: Date | null | undefined, now: Date) => (d ? Math.max(0, Math.floor((now.getTime() - d.getTime()) / DAY)) : null)
const dayMs = (day: string) => Date.parse(`${day}T00:00:00Z`)
/** Cairo is at most 3 hours ahead of UTC: a family that enrolled on the day of the workshop counts for it. */
const DAY_SLACK = 3 * 3_600_000

export const boardSettings = async (): Promise<BoardSettings> => { const r = boardSettingsSchema.safeParse(await getSetting(KEY, DEFAULT_BOARD)); return r.success ? r.data : DEFAULT_BOARD }
export async function saveBoardSettings(userId: string, patch: unknown) {
  const next = boardSettingsSchema.parse({ ...(await boardSettings()), ...(patch as object) })
  await setSetting(KEY, next, userId)
  return next
}

export const seesMoney = (role: string) => role === 'SUPER_ADMIN' || role === 'ADMIN'
/** A free or prepaid code is money: only whoever may open the codes page (discounts:read) reads it or links its group here. */
const FREE_KINDS = ['FREE', 'PREPAID']
export const codesFor = <C extends { kind: string }>(role: string, codes: C[]): C[] => (checkPermission(role as never, 'discounts', 'read') ? codes : codes.filter((c) => !FREE_KINDS.includes(c.kind)))
export const seesPartnerFile = (user: User, partner: { accountManagerId: string | null } | null) => !!partner && (checkPermission(user.role as never, 'partners', 'read') || partner.accountManagerId === user.id)
/** True = the school also has a file in a branch that is not his: moving it would take the file away from that branch. */
export const anotherBranch = (files: { campusId: string | null; ownerId: string | null }[], userId: string, p: { all: boolean; campusIds: string[] }) => !p.all && files.some((c) => c.campusId && c.ownerId !== userId && !p.campusIds.includes(c.campusId))

// ── which schools there are ─────────────────────────────────────────────────

const contactSelect = { id: true, name: true, orgName: true, phone: true, email: true, campusId: true, ownerId: true, status: true, firstContactAt: true, lastContactAt: true, partnerId: true, createdAt: true } as const
type Contact = Prisma.CrmContactGetPayload<{ select: typeof contactSelect }>
const partnerSelect = {
  id: true, name: true, kind: true, isActive: true, leadCampusId: true, accountManagerId: true, contactName: true, contactPhone: true, createdAt: true,
  places: { select: { id: true, name: true } }, contracts: { select: { startDate: true, endDate: true, alertDaysBefore: true } },
} as const
type PartnerRow = Prisma.PartnerGetPayload<{ select: typeof partnerSelect }>
type Desk = Prisma.SchoolDeskGetPayload<object>

/** One school: `id` is what the address uses (c_<contact> or p_<partner>, stable: the oldest file). */
interface Base { id: string; name: string; contacts: Contact[]; partner: PartnerRow | null; desk: Desk | null; /** settings of files that joined it: moved into `desk` at the next save */ otherDesks: string[]; /** codes of those files that are not counted: the school has others */ otherCodes: string[] }

async function allSchools(): Promise<Base[]> {
  const [contacts, partners, desks] = await Promise.all([
    prisma.crmContact.findMany({ where: { kind: 'SCHOOL' }, select: contactSelect, orderBy: { createdAt: 'asc' } }),
    prisma.partner.findMany({ where: { OR: [{ kind: { in: ['SCHOOL', 'NURSERY'] } }] }, select: partnerSelect, orderBy: { createdAt: 'asc' } }),
    prisma.schoolDesk.findMany(),
  ])
  // a school file whose partner has another kind (a centre, …) is still that school's partner
  const missing = [...new Set(contacts.map((c) => c.partnerId).filter((x): x is string => !!x && !partners.some((p) => p.id === x)))]
  if (missing.length) partners.push(...await prisma.partner.findMany({ where: { id: { in: missing } }, select: partnerSelect }))
  const keyOf = (name: string, id: string) => schoolKey(name) || id
  const byKey = new Map<string, { contacts: Contact[]; partner: PartnerRow | null }>()
  const keyOfPartner = new Map<string, string>()
  for (const p of partners) {
    // two partners are never one school, whatever their names
    const k = byKey.has(keyOf(p.name, p.id)) ? p.id : keyOf(p.name, p.id)
    keyOfPartner.set(p.id, k); byKey.set(k, { contacts: [], partner: p })
  }
  for (const c of contacts) {
    const k = (c.partnerId && keyOfPartner.get(c.partnerId)) || keyOf(c.orgName || c.name, c.id)
    const row = byKey.get(k) ?? { contacts: [], partner: null }
    row.contacts.push(c); byKey.set(k, row)
  }
  const here = new Set(partners.map((p) => p.id))
  return [...byKey.values()].map((r) => { const own = deskFor(desks, r.partner?.id ?? null, r.contacts.map((c) => c.id), here); return {
    id: r.contacts.length ? `c_${r.contacts[0].id}` : `p_${r.partner!.id}`,
    name: r.partner?.name ?? r.contacts[0].orgName ?? r.contacts[0].name, ...r,
    desk: own.desk, otherDesks: own.others, otherCodes: own.otherCodes,
  } })
}

/** My schools: every place = all of them; else the ones of my branches or given to me (a school with no branch waits for the management). */
function mine(s: Base, user: User, p: Places): boolean {
  if (p.all) return true
  if (s.contacts.some((c) => c.ownerId === user.id || (c.campusId && p.campusIds.includes(c.campusId)))) return true
  return !!s.partner && (s.partner.accountManagerId === user.id || (!!s.partner.leadCampusId && p.campusIds.includes(s.partner.leadCampusId)) || s.partner.places.some((x) => p.campusIds.includes(x.id)))
}

const campusOf = (s: Base) => s.partner?.leadCampusId ?? s.contacts.find((c) => c.campusId)?.campusId ?? null
const ownerOf = (s: Base) => s.partner?.accountManagerId ?? s.contacts.find((c) => c.ownerId)?.ownerId ?? null
const idList = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

// ── the numbers ─────────────────────────────────────────────────────────────

const eventInclude = { days: true, team: true, host: { select: { name: true, kind: true, crmContactId: true, partnerId: true } }, partners: { select: { partnerId: true } } } as const
type EventRow = Prisma.EventGetPayload<{ include: typeof eventInclude }>

export interface Workshop { id: string; title: { en: string; ar: string }; date: string; done: boolean; booked: number; came: number; income: number | null; cost: number | null }
interface Child { key: string; name: string; booked: boolean; paid: boolean; life: Life | null; income: number }
interface Numbers { workshops: Workshop[]; events: EventRow[]; came: number; usedCode: number; codes: { code: string; kind: string; uses: number; maxUses: number | null; expiresAt: string | null; isActive: boolean }[]; children: Child[] }

/** Everything the families did, for every school at once (a family that two schools reached goes to the first one). */
async function numbersOf(schools: Base[], today: string): Promise<Map<string, Numbers>> {
  const contactIds = schools.flatMap((s) => s.contacts.map((c) => c.id)), partnerIds = schools.flatMap((s) => (s.partner ? [s.partner.id] : []))
  const linked = schools.flatMap((s) => idList(s.desk?.eventIds)), batches = schools.map((s) => s.desk?.codeBatch).filter((x): x is string => !!x)
  const [events, codes, joined] = await Promise.all([
    prisma.event.findMany({
      where: { status: { in: ['PUBLISHED', 'DONE'] }, OR: [{ id: { in: linked } }, { host: { is: { OR: [{ kind: 'SCHOOL' }, { crmContactId: { in: contactIds } }, { partnerId: { in: partnerIds } }] } } }, { partners: { some: { partnerId: { in: partnerIds } } } }] },
      include: eventInclude,
    }),
    prisma.enrolmentCode.findMany({ where: { OR: [{ batch: { in: batches } }, { partnerId: { in: partnerIds } }] }, select: { id: true, code: true, kind: true, batch: true, partnerId: true, uses: true, maxUses: true, expiresAt: true, isActive: true } }),
    prisma.guardian.findMany({ where: { partnerId: { in: partnerIds } }, select: { id: true, partnerId: true, createdAt: true } }),
  ])
  const eventsOf = (s: Base) => events.filter((e) => idList(s.desk?.eventIds).includes(e.id)
    || (s.partner && (e.host?.partnerId === s.partner.id || e.partners.some((p) => p.partnerId === s.partner!.id)))
    || (e.host && (e.host.crmContactId ? s.contacts.some((c) => c.id === e.host!.crmContactId) : e.host.kind === 'SCHOOL' && !e.host.partnerId && schoolKey(e.host.name) !== '' && schoolKey(e.host.name) === schoolKey(s.name))))
  const codesOf = (s: Base) => codes.filter((c) => (s.desk?.codeBatch && c.batch === s.desk.codeBatch) || (s.partner && c.partnerId === s.partner.id))

  const eventId = { in: events.map((e) => e.id) }
  const [people, uses] = await Promise.all([
    events.length ? prisma.eventAttendee.findMany({ where: { eventId, kind: 'CHILD', booking: { status: 'CONFIRMED' } }, select: { eventId: true, studentId: true, booking: { select: { guardianId: true, contactPhone: true } }, checkins: { select: { at: true }, take: 1 } } }) : [],
    codes.length ? prisma.enrolmentCodeUse.findMany({ where: { codeId: { in: codes.map((c) => c.id) } }, select: { codeId: true, phone: true, createdAt: true } }) : [],
  ])
  // families by account, by mobile, or by the child that is our student
  const phones = [...new Set([...people.map((a) => a.booking.contactPhone), ...uses.map((u) => u.phone)])], studentIds = [...new Set(people.map((a) => a.studentId).filter((x): x is string => !!x))]
  const [byPhone, byStudent] = await Promise.all([
    phones.length ? prisma.guardian.findMany({ where: { phoneNumber: { in: phones } }, select: { id: true, phoneNumber: true } }) : [],
    studentIds.length ? prisma.guardian.findMany({ where: { students: { some: { id: { in: studentIds } } } }, select: { id: true, students: { select: { id: true } } } }) : [],
  ])
  const phoneMap = new Map<string, string>(byPhone.map((g): [string, string] => [g.phoneNumber, g.id])), studentMap = new Map<string, string>(byStudent.flatMap((g) => g.students.map((s): [string, string] => [s.id, g.id])))
  const touches: Touch[] = []
  for (const s of schools) {
    const evs = eventsOf(s), cs = codesOf(s)
    for (const a of people) {
      const e = a.checkins.length ? evs.find((x) => x.id === a.eventId) : null
      const g = e && (a.booking.guardianId ?? phoneMap.get(a.booking.contactPhone) ?? (a.studentId ? studentMap.get(a.studentId) : null))
      if (e && g) touches.push({ school: s.id, family: g, at: dayMs([...e.days].sort((x, y) => x.date.localeCompare(y.date))[0].date) - DAY_SLACK })
    }
    for (const u of uses) { const g = cs.some((c) => c.id === u.codeId) ? phoneMap.get(u.phone) : null; if (g) touches.push({ school: s.id, family: g, at: dayMs(ymd(u.createdAt)) - DAY_SLACK }) }
    if (s.partner) for (const g of joined) if (g.partnerId === s.partner.id) touches.push({ school: s.id, family: g.id, at: dayMs(ymd(g.createdAt)) - DAY_SLACK })
  }
  const first = firstTouch(touches)
  const kids = await childrenOf(first)
  const out = new Map<string, Numbers>()
  for (const s of schools) {
    const evs = eventsOf(s), cs = codesOf(s)
    const workshops = evs.map((e) => {
      const days = [...e.days].sort((a, b) => a.date.localeCompare(b.date)), there = people.filter((a) => a.eventId === e.id)
      return { id: e.id, title: { en: e.titleEn, ar: e.titleAr }, date: days[0]?.date ?? '', done: (days[days.length - 1]?.date ?? '') < today, booked: there.length, came: there.filter((a) => a.checkins.length).length, income: null, cost: null }
    }).filter((w) => w.date).sort((a, b) => b.date.localeCompare(a.date))
    out.set(s.id, {
      workshops, events: evs, came: workshops.reduce((n, w) => n + w.came, 0), usedCode: new Set(uses.filter((u) => cs.some((c) => c.id === u.codeId)).map((u) => u.phone)).size,
      codes: cs.map((c) => ({ code: c.code, kind: c.kind, uses: c.uses, maxUses: c.maxUses, expiresAt: c.expiresAt ? ymd(c.expiresAt) : null, isActive: c.isActive })),
      children: kids.filter((k) => k.school === s.id),
    })
  }
  return out
}

/** The children of the reached families: booked, paid, still learning. A child who learned with us before is not the school's. */
async function childrenOf(first: Map<string, Touch>): Promise<(Child & { school: string })[]> {
  const guardianIds = [...first.keys()]
  if (!guardianIds.length) return []
  const [families, bookings] = await Promise.all([
    prisma.guardian.findMany({ where: { id: { in: guardianIds } }, select: { id: true, students: { select: { id: true, firstName: true } } } }),
    prisma.courseBooking.findMany({ where: { guardianId: { in: guardianIds }, status: { notIn: ['CANCELLED', 'REJECTED', 'EXPIRED'] } }, select: { guardianId: true, studentId: true, memberId: true, createdAt: true } }),
  ])
  const ids = [...new Set(families.flatMap((f) => f.students.map((s) => s.id)))]
  const [enrolments, payments, refunds] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { studentId: { in: ids } }, select: { studentId: true, createdAt: true, status: true, classSection: { select: { status: true } } } }),
    prisma.feePayment.findMany({ where: { studentId: { in: ids }, status: 'COMPLETED' }, select: { studentId: true, amount: true, invoiceId: true, createdAt: true } }),
    prisma.refund.findMany({ where: { studentId: { in: ids }, status: 'APPROVED' }, select: { studentId: true, amount: true, invoiceId: true, createdAt: true } }),
  ])
  // an event's ticket is the event's income, not the child's course
  const invoiceIds = [...new Set(payments.map((p) => p.invoiceId))]
  const tickets = new Set((invoiceIds.length ? await prisma.eventBooking.findMany({ where: { invoiceId: { in: invoiceIds } }, select: { invoiceId: true } }) : []).map((b) => b.invoiceId))
  const out: (Child & { school: string })[] = [], seen = new Set<string>()
  for (const f of families) {
    const t = first.get(f.id)!
    for (const s of f.students) {
      if (seen.has(s.id)) continue // a child of two parents counts once
      seen.add(s.id)
      const mineE = enrolments.filter((e) => e.studentId === s.id), start = mineE.length ? Math.min(...mineE.map((e) => e.createdAt.getTime())) : null
      if (start != null && start < t.at) continue
      const pays = payments.filter((p) => p.studentId === s.id && p.createdAt.getTime() >= t.at && !tickets.has(p.invoiceId))
      const back = refunds.filter((r) => r.studentId === s.id && r.createdAt.getTime() >= t.at && !tickets.has(r.invoiceId)).reduce((n, r) => n + num(r.amount), 0)
      const income = pays.reduce((n, p) => n + num(p.amount), 0) - back
      const booked = start != null || bookings.some((b) => b.studentId === s.id && b.createdAt.getTime() >= t.at)
      if (booked) out.push({ school: t.school, key: s.id, name: s.firstName, booked, paid: income > 0, life: start == null ? null : { start, active: mineE.some((e) => e.status === 'ACTIVE' && e.classSection.status === 'ACTIVE') }, income })
    }
    // booked, not a student yet (waiting for the branch / the payment)
    for (const b of bookings) if (b.guardianId === f.id && !b.studentId && b.createdAt.getTime() >= t.at && !seen.has(`m_${b.memberId}`)) { seen.add(`m_${b.memberId}`); out.push({ school: t.school, key: `m_${b.memberId}`, name: '', booked: true, paid: false, life: null, income: 0 }) }
  }
  return out
}

/** The money of a school's workshops, counted like the event page does. */
async function workshopMoney(n: Numbers) {
  const { accountFor } = await import('@/lib/events/money')
  for (const e of n.events) {
    const w = n.workshops.find((x) => x.id === e.id)
    if (!w) continue
    const a = await accountFor(e as never, w.came)
    w.income = a.income; w.cost = a.cost
  }
}

// ── the rows ────────────────────────────────────────────────────────────────

export interface BoardRow {
  id: string; name: string; contactId: string | null; partnerId: string | null; contactName: string | null; phone: string | null
  campusId: string | null; campus: string | null; owner: string | null
  stage: SchoolStage; state: SchoolState; step: Step; worth: Worth | null; needsWorkshop: boolean
  workshops: number; nextWorkshop: string | null; lastWorkshop: string | null
  came: number; usedCode: number; booked: number; paid: number; stayed: number; stayedOf: number
  target: number | null; hasCode: boolean
  partner: { groups: number; children: number; happyPct: number | null; faces: number; contractDaysLeft: number | null } | null
  money: { income: number; cost: number; net: number; perPaying: number | null } | null
  /** the same school in the students' list: our students from it, and the ones who wait */
  ours: number; waiting: number
}
interface Loaded { rows: BoardRow[]; full: Map<string, { base: Base; n: Numbers; facts: SchoolFacts; bad: BadTime[] }>; settings: BoardSettings; today: string }

async function load(user: User, p: Places, only?: string): Promise<Loaded> {
  const settings = await boardSettings(), now = new Date(), today = cairoToday()
  const everyone = await allSchools()
  const visible = everyone.filter((s) => mine(s, user, p) && (!only || s.id === only || s.contacts.some((c) => `c_${c.id}` === only) || (s.partner && `p_${s.partner.id}` === only)))
  if (!visible.length) return { rows: [], full: new Map(), settings, today }
  // the numbers need every school (a family goes to the first that reached it), the rest only the visible ones
  const numbers = await numbersOf(everyone, today)
  const contactIds = visible.flatMap((s) => s.contacts.map((c) => c.id)), partnerIds = visible.flatMap((s) => (s.partner ? [s.partner.id] : []))
  const placeIds = visible.flatMap((s) => s.partner?.places.map((x) => x.id) ?? []), schoolIds = visible.map((s) => s.desk?.schoolId).filter((x): x is string => !!x)
  const [quotes, deals, acts, groups, ours, waiting, campuses, owners] = await Promise.all([
    prisma.crmQuote.findMany({ where: { contactId: { in: contactIds }, status: { not: 'DRAFT' } }, orderBy: { createdAt: 'desc' }, select: { contactId: true, status: true, sentAt: true, createdAt: true, validUntil: true } }),
    prisma.crmOpportunity.findMany({ where: { contactId: { in: contactIds }, status: 'WON' }, select: { contactId: true } }),
    prisma.partnerActivity.groupBy({ by: ['partnerId'], where: { partnerId: { in: partnerIds } }, _max: { happenedAt: true } }),
    placeIds.length ? prisma.classSection.findMany({ where: { campusId: { in: placeIds }, status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' } }, select: { id: true, campusId: true, unnamedHeadcount: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } } }) : [],
    schoolIds.length ? prisma.student.groupBy({ by: ['schoolId'], where: { schoolId: { in: schoolIds }, isActive: true }, _count: { _all: true } }) : [],
    schoolIds.length ? prisma.waitingListEntry.findMany({ where: { status: 'WAITING', student: { schoolId: { in: schoolIds } } }, select: { studentId: true, student: { select: { schoolId: true } } }, distinct: ['studentId'] }) : [],
    prisma.campus.findMany({ select: { id: true, name: true } }),
    import('@/lib/contacts/contact-log').then((m) => m.staffNames([...new Set(visible.map(ownerOf).filter((x): x is string => !!x))])),
  ])
  const { placeMarks } = await import('@/lib/session-marks/engine')
  const withMoney = seesMoney(user.role), rows: BoardRow[] = [], full: Loaded['full'] = new Map()
  for (const s of visible) {
    const n = numbers.get(s.id)!, ids = s.contacts.map((c) => c.id)
    const upcoming = n.workshops.filter((w) => !w.done).map((w) => w.date).sort()[0] ?? null, last = n.workshops.find((w) => w.done)?.date ?? null
    const q = quotes.find((x) => ids.includes(x.contactId)), mineG = groups.filter((g) => s.partner?.places.some((x) => x.id === g.campusId))
    const lastContact = [...s.contacts.map((c) => c.lastContactAt), acts.find((a) => a.partnerId === s.partner?.id)?._max.happenedAt ?? null].filter((x): x is Date => !!x).sort((a, b) => b.getTime() - a.getTime())[0] ?? null
    const signed = s.partner?.contracts.filter((c) => ['ACTIVE', 'ENDING_SOON', 'OPEN_ENDED', 'ENDED'].includes(contractState(c, now))) ?? []
    const live = signed.filter((c) => contractState(c, now) !== 'ENDED'), ends = (live.length ? live : signed).map((c) => daysLeft(c.endDate, now))
    const facts: SchoolFacts = {
      crm: s.contacts.length ? (s.contacts.find((c) => ['OPEN', 'WON'].includes(c.status)) ?? s.contacts[0]).status : null,
      contacted: s.contacts.some((c) => c.firstContactAt) || !!lastContact, lastContactDays: daysAgo(lastContact, now),
      ageDays: Math.max(0, ...[...s.contacts.map((c) => c.createdAt), ...(s.partner ? [s.partner.createdAt] : [])].map((d) => daysAgo(d, now)!)),
      workshops: { done: n.workshops.filter((w) => w.done).length, next: upcoming, lastDaysAgo: last ? Math.round((dayMs(today) - dayMs(last)) / DAY) : null },
      hasCode: n.codes.some((c) => c.isActive && (!c.expiresAt || c.expiresAt >= today)), came: n.came, usedCode: n.usedCode, booked: n.children.length, paid: n.children.filter((c) => c.paid).length,
      offer: q ? { status: q.status === 'ACCEPTED' ? 'ACCEPTED' : q.status === 'DECLINED' ? 'DECLINED' : 'SENT', days: daysAgo(q.sentAt ?? q.createdAt, now)!, validUntil: q.validUntil ? ymd(q.validUntil) : null } : null,
      dealWon: deals.some((d) => ids.includes(d.contactId)),
      // no end date on any running contract = it does not end
      partner: s.partner ? { active: s.partner.isActive, signed: signed.length > 0, activeGroups: mineG.length, contractDaysLeft: ends.length && ends.every((d) => d != null) ? Math.max(...(ends as number[])) : null } : null,
    }
    const bad = readBadTimes(s.desk?.badTimes), quietUntil = s.desk?.quietUntil ?? null, stay = stayed(n.children.flatMap((c) => (c.life ? [c.life] : [])), now.getTime())
    if (withMoney) await workshopMoney(n)
    const faces = mineG.length ? await placeMarks({ groupIds: mineG.map((g) => g.id) }, new Date(now.getTime() - 30 * DAY), now) : null
    const campusId = campusOf(s), owner = ownerOf(s)
    rows.push({
      id: s.id, name: s.name, contactId: s.contacts[0]?.id ?? null, partnerId: s.partner?.id ?? null,
      contactName: s.contacts[0]?.name ?? s.partner?.contactName ?? null, phone: s.contacts[0]?.phone ?? s.partner?.contactPhone ?? null,
      campusId, campus: campuses.find((c) => c.id === campusId)?.name ?? null, owner: owner ? owners.get(owner) ?? null : null,
      stage: stageOf(facts), state: stateOf(facts), step: nextStepOf(facts, settings, today, bad, quietUntil), worth: worthOf(facts, settings), needsWorkshop: needsWorkshop(facts, settings, today, bad, quietUntil),
      workshops: facts.workshops.done, nextWorkshop: upcoming, lastWorkshop: last, came: n.came, usedCode: n.usedCode, booked: facts.booked, paid: facts.paid, stayed: stay.stayed, stayedOf: stay.of,
      target: s.desk?.target ?? null, hasCode: facts.hasCode,
      partner: s.partner ? { groups: mineG.length, children: mineG.reduce((t, g) => t + (g.unnamedHeadcount ?? g._count.enrollments), 0), happyPct: faces?.happyPct ?? null, faces: faces?.faces ?? 0, contractDaysLeft: facts.partner!.contractDaysLeft } : null,
      money: withMoney ? resultOf(n.children.reduce((t, c) => t + c.income, 0) + n.workshops.reduce((t, w) => t + num(w.income), 0), n.workshops.reduce((t, w) => t + num(w.cost), 0), facts.paid) : null,
      ours: ours.find((o) => o.schoolId === s.desk?.schoolId)?._count._all ?? 0, waiting: waiting.filter((w) => s.desk?.schoolId && w.student.schoolId === s.desk.schoolId).length,
    })
    full.set(s.id, { base: s, n, facts, bad })
  }
  return { rows, full, settings, today }
}

/** S1726 / S1729: the board. */
export async function schoolsBoard(user: User) {
  const p = await loadPlaces(user)
  const { rows, full, settings } = await load(user, p)
  const open = rows.filter((r) => r.state === 'OPEN')
  const done = [...new Map([...full.values()].flatMap((x) => x.n.workshops.filter((w) => w.done).map((w) => [w.id, w] as const))).values()]
  const sum = (k: 'came' | 'usedCode' | 'booked' | 'paid' | 'stayed' | 'stayedOf') => rows.reduce((t, r) => t + r[k], 0)
  return {
    rows: rows.sort((a, b) => Number(b.step.urgent) - Number(a.step.urgent) || b.paid - a.paid || b.came - a.came || a.name.localeCompare(b.name, 'ar')),
    settings, money: seesMoney(user.role),
    totals: { schools: open.length, came: sum('came'), usedCode: sum('usedCode'), booked: sum('booked'), paid: sum('paid'), stayed: sum('stayed'), stayedOf: sum('stayedOf'), worth: rows.filter((r) => r.worth?.level === 'YES').length, needWorkshop: rows.filter((r) => r.needsWorkshop).length, working: open.filter((r) => r.stage === 'WORKING').length },
    bestMonth: bestMonth(done), noBranch: p.all ? rows.filter((r) => r.state === 'OPEN' && !r.campusId).length : 0,
  }
}

async function oneSchool(user: User, id: string) {
  const { rows, full, settings, today } = await load(user, await loadPlaces(user), id)
  const row = rows[0], more = row && full.get(row.id)
  if (!row || !more) throw new CrmError('NOT_FOUND', 'School not found · المدرسة مش موجودة')
  return { row, more, settings, today }
}

/** S1743: one school — its people, workshops, children (first names, never the families' money), codes, last contacts. */
export async function schoolPage(user: User, id: string) {
  const { row, more: { base, n, bad }, settings } = await oneSchool(user, id)
  const ids = base.contacts.map((c) => c.id), partnerId = base.partner?.id
  // the partner's own file (talks, terms, its people's mobiles) belongs to the partners page: its readers + the one in charge of this partner
  const partnerFile = seesPartnerFile(user, base.partner) ? partnerId : undefined
  const [events, acts, people, school, desk] = await Promise.all([
    prisma.crmEvent.findMany({ where: { contactId: { in: ids } }, orderBy: { at: 'desc' }, take: 15, select: { id: true, kind: true, outcome: true, note: true, at: true } }),
    partnerFile ? prisma.partnerActivity.findMany({ where: { partnerId: partnerFile }, orderBy: { happenedAt: 'desc' }, take: 10, select: { id: true, kind: true, summary: true, happenedAt: true } }) : [],
    partnerFile ? prisma.partnerContact.findMany({ where: { partnerId: partnerFile }, orderBy: [{ isPrimary: 'desc' }, { name: 'asc' }], select: { id: true, name: true, role: true, jobTitle: true, phone: true } }) : [],
    base.desk?.schoolId ? prisma.school.findUnique({ where: { id: base.desk.schoolId }, select: { id: true, name: true } }) : null,
    Promise.resolve(base.desk),
  ])
  const codesHidden = !!desk?.codeBatch && (await hiddenCodes(user, desk.codeBatch))
  const codesOwn = !!desk?.codeBatch && !!base.partner && (await prisma.enrolmentCode.count({ where: { batch: desk.codeBatch, partnerId: base.partner.id } })) > 0
  return {
    row, settings, money: seesMoney(user.role),
    people: [...base.contacts.map((c) => ({ id: c.id, name: c.name, role: null as string | null, phone: c.phone, href: `/dashboard/crm/${c.id}` as string | null })), ...people.map((c) => ({ id: c.id, name: c.name, role: c.jobTitle || c.role, phone: c.phone, href: null }))]
      .filter((x, i, all) => all.findIndex((y) => y.name === x.name && y.phone === x.phone) === i),
    workshops: n.workshops, codes: codesFor(user.role, n.codes),
    children: n.children.map((c) => ({ name: c.name, paid: c.paid, active: !!c.life?.active, started: c.life ? ymd(new Date(c.life.start)) : null })),
    log: [...events.map((e) => ({ id: e.id, kind: e.kind, outcome: e.outcome, text: e.note, at: e.at })), ...acts.map((a) => ({ id: a.id, kind: a.kind, outcome: null, text: a.summary, at: a.happenedAt }))].sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, 20),
    desk: { schoolId: school?.id ?? null, school: school?.name ?? null, codeBatch: desk?.codeBatch ?? null, target: desk?.target ?? null, badTimes: bad, quietUntil: desk?.quietUntil ?? null, eventIds: idList(desk?.eventIds), otherCodes: base.otherCodes, codesHidden, codesOwn },
  }
}

// ── what staff set ──────────────────────────────────────────────────────────

/** codes this person may not see (free ones); a group with no codes left is not hidden */
async function hiddenCodes(user: User, batch: string): Promise<boolean> {
  const row = await prisma.enrolmentCode.findFirst({ where: { batch }, select: { kind: true } })
  return !!row && !codesFor(user.role, [row]).length
}
const CODES_FIRST = 'It has codes already: unlink them first · المدرسة ليها أكواد متربطة: فك ربطها الأول'
const day = realDay()
export const deskSchema = z.object({
  target: z.number().int().min(1).max(5000).nullable().optional(),
  badTimes: z.array(badTimeSchema).max(12).optional(),
  quietUntil: day.nullable().optional(),
  schoolId: z.string().max(40).nullable().optional(),
  codeBatch: z.string().trim().max(40).nullable().optional(),
  addEventId: z.string().max(40).optional(),
  removeEventId: z.string().max(40).optional(),
  campusId: z.string().max(40).nullable().optional(),
  ownerId: z.string().max(40).nullable().optional(),
}).strict()

/** the settings rows that belong to a school on the board */
const onBoard = async () => new Set((await allSchools()).flatMap((s) => [...(s.desk ? [s.desk.id] : []), ...s.otherDesks]))

export async function saveDesk(user: User, id: string, input: unknown) {
  const v = deskSchema.parse(input)
  await withDesks(() => saveOnce(user, id, v))
  return schoolPage(user, id)
}

async function saveOnce(user: User, id: string, v: z.infer<typeof deskSchema>) {
  const { more: { base } } = await oneSchool(user, id)
  const p = await loadPlaces(user)
  const bad = (m: string): never => { throw new CrmError('INVALID', m) }
  // the branch / person in charge: on the CRM file (and on the partner, which only the management changes)
  if (v.campusId !== undefined || v.ownerId !== undefined) {
    if (!['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'].includes(user.role)) bad('A manager chooses who is in charge · المدير هو اللي بيحدد المسؤول')
    if (v.campusId && !p.all && !p.campusIds.includes(v.campusId)) bad('Choose one of your branches · اختار فرع من فروعك')
    if (v.campusId === null && !p.all) bad('Choose one of your branches · اختار فرع من فروعك')
    if (v.campusId && !(await prisma.campus.count({ where: { id: v.campusId, isActive: true } }))) bad('Branch not found · الفرع مش موجود')
    if (anotherBranch(base.contacts, user.id, p)) bad('Another branch has a file for this school too: ask the management · فيه فرع تاني ليه ملف للمدرسة دي كمان: كلّم الإدارة')
    if (v.ownerId) {
      const { visibleUserIds } = await import('@/lib/places/server')
      const seen = await visibleUserIds(user)
      const u = await prisma.user.findFirst({ where: { id: v.ownerId, isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'MARKETING'] as never[] } }, select: { id: true } })
      if (!u || (seen && !seen.includes(v.ownerId))) bad('Choose somebody from your team · اختار حد من فريقك')
    }
    const put = { ...(v.campusId !== undefined && { campusId: v.campusId }), ...(v.ownerId !== undefined && { ownerId: v.ownerId }) }
    if (base.contacts.length) await prisma.crmContact.updateMany({ where: { id: { in: base.contacts.map((c) => c.id) } }, data: put })
    if (base.partner) {
      if (seesMoney(user.role)) {
        await prisma.partner.update({ where: { id: base.partner.id }, data: { ...(v.campusId !== undefined && { leadCampusId: v.campusId }), ...(v.ownerId !== undefined && { accountManagerId: v.ownerId }) } })
        ;(await import('@/lib/places/server')).forgetAllPlaces() // the branch in charge sees the partner's places
      } else if (!base.contacts.length) bad('The management changes this on the partner’s page · الإدارة بتغيّرها من صفحة الشريك')
    }
  }
  // S2714: a partner that is not a school any more left the board: what it had is not «taken», and goes to whoever links it now
  const seen = v.schoolId || v.codeBatch || v.addEventId ? await onBoard() : new Set<string>()
  const left = async (where: Prisma.SchoolDeskWhereInput, data: Prisma.SchoolDeskUncheckedUpdateManyInput) => { await prisma.schoolDesk.updateMany({ where: { ...where, id: { notIn: [...seen] } }, data }) }
  const mineDesks = [...(base.desk ? [base.desk.id] : []), ...base.otherDesks]
  if (v.schoolId && v.schoolId !== base.desk?.schoolId) {
    if (!(await prisma.school.count({ where: { id: v.schoolId } }))) bad('School not found · المدرسة مش موجودة')
    // its students are counted for one school only
    if (await prisma.schoolDesk.count({ where: { schoolId: v.schoolId, id: { in: [...seen], notIn: mineDesks } } })) bad('This school of the students’ list is linked to another one here · المدرسة دي في قايمة الطلاب متربطة بمدرسة تانية هنا')
  }
  let codeBatch = v.codeBatch
  // S2706: whoever may not see free codes could unlink them, and then never link them back
  if (codeBatch !== undefined && base.desk?.codeBatch && (codeBatch || '').toUpperCase() !== base.desk.codeBatch && (await hiddenCodes(user, base.desk.codeBatch))) bad('These are free codes: the management links and unlinks them · دي أكواد مجانية: الإدارة هي اللي بتربطها وتفكها')
  if (codeBatch) {
    codeBatch = codeBatch.toUpperCase()
    if (!codesFor(user.role, await prisma.enrolmentCode.findMany({ where: { batch: codeBatch }, select: { kind: true }, take: 1 })).length) bad('This code group does not exist · مجموعة الأكواد دي مش موجودة')
    if (base.desk?.codeBatch && base.desk.codeBatch !== codeBatch) bad(CODES_FIRST)
    if (await prisma.schoolDesk.count({ where: { codeBatch, id: { in: [...seen], notIn: mineDesks } } })) bad('These codes belong to another school · الأكواد دي بتاعة مدرسة تانية')
  }
  let eventIds: string[] | undefined
  if (v.addEventId || v.removeEventId) {
    eventIds = idList(base.desk?.eventIds).filter((x) => x !== v.removeEventId)
    if (v.addEventId) {
      const e = await prisma.event.findUnique({ where: { id: v.addEventId }, select: { campusId: true } })
      if (!e || (!p.all && (!e.campusId || !p.campusIds.includes(e.campusId)))) bad('Event not found · الفعالية مش موجودة')
      const other = (await prisma.schoolDesk.findMany({ where: { eventIds: { not: Prisma.DbNull } }, select: { id: true, eventIds: true } })).find((d) => seen.has(d.id) && !mineDesks.includes(d.id) && idList(d.eventIds).includes(v.addEventId!))
      if (other) bad('This workshop belongs to another school · الورشة دي بتاعة مدرسة تانية')
      eventIds = [...new Set([...eventIds, v.addEventId])].slice(-50)
    }
  }
  const data = {
    ...(v.target !== undefined && { target: v.target }), ...(v.quietUntil !== undefined && { quietUntil: v.quietUntil }), ...(v.schoolId !== undefined && { schoolId: v.schoolId }),
    ...(v.badTimes && { badTimes: v.badTimes }), ...(codeBatch !== undefined && { codeBatch: codeBatch || null }), ...(eventIds && { eventIds }),
  }
  if (Object.keys(data).length) {
    if (v.schoolId) await left({ schoolId: v.schoolId }, { schoolId: null })
    if (codeBatch) await left({ codeBatch }, { codeBatch: null })
    if (v.addEventId) for (const d of await prisma.schoolDesk.findMany({ where: { id: { notIn: [...seen] }, eventIds: { not: Prisma.DbNull } }, select: { id: true, eventIds: true } })) {
      if (idList(d.eventIds).includes(v.addEventId)) await prisma.schoolDesk.update({ where: { id: d.id }, data: { eventIds: idList(d.eventIds).filter((x) => x !== v.addEventId) } })
    }
    // a partner's settings hang on the partner alone: a file that leaves it later starts with its own
    const link = base.partner ? { contactId: null, partnerId: base.partner.id } : { contactId: base.contacts[0].id, partnerId: null }
    if (base.desk && base.otherDesks.length) {
      const { schoolId, codeBatch: codes, target, quietUntil, eventIds: events, badTimes } = base.desk
      const others = await prisma.schoolDesk.findMany({ where: { id: { in: base.otherDesks } }, select: { id: true, codeBatch: true, schoolId: true } })
      await prisma.$transaction([
        // S2703: codes / a students' school that differ stay with the file (shown on the page), never dropped in silence
        ...others.map((o) => prisma.schoolDesk.update({ where: { id: o.id }, data: { ...EMPTY_DESK, codeBatch: o.codeBatch === codes ? null : o.codeBatch, schoolId: o.schoolId === schoolId ? null : o.schoolId, eventIds: Prisma.DbNull, badTimes: Prisma.DbNull } })),
        prisma.schoolDesk.update({ where: { id: base.desk.id }, data: { schoolId, codeBatch: codes, target, quietUntil, eventIds: (events ?? []) as Prisma.InputJsonValue, badTimes: (badTimes ?? []) as Prisma.InputJsonValue, ...data, ...(base.partner ? link : {}) } }),
      ])
    } else if (base.desk) await prisma.schoolDesk.update({ where: { id: base.desk.id }, data: { ...data, ...(base.partner ? link : { partnerId: null }) } }) // its row may hang on another of its files (S2705)
    else {
      // its old settings stayed with the partner it left
      if (link.contactId) await prisma.schoolDesk.updateMany({ where: { contactId: link.contactId, partnerId: { not: null } }, data: { contactId: null } })
      await prisma.schoolDesk.create({ data: { ...link, ...data, createdById: user.id } }).catch(async (e) => {
        // two people set the first thing at the same moment: the second one edits the row the first made
        if (!(e instanceof Prisma.PrismaClientKnownRequestError) || e.code !== 'P2002') throw e
        await prisma.schoolDesk.updateMany({ where: link.partnerId ? { partnerId: link.partnerId } : { contactId: link.contactId }, data })
      })
    }
  }
}

/** A new school from the board = a CRM file of kind SCHOOL (the same mobile = the same file, so a family's mobile is refused). */
export const newSchoolSchema = z.object({ name: z.string().trim().min(2).max(160), contactName: z.string().trim().max(160).nullish(), phone: z.string().trim().min(8).max(20), campusId: z.string().max(40).nullish(), note: z.string().trim().max(1000).nullish() })
export async function addSchool(user: User, input: unknown) {
  const v = newSchoolSchema.parse(input), p = await loadPlaces(user)
  const campusId = v.campusId || (p.all ? null : p.primary ?? p.campusIds[0] ?? null)
  const { mayPlaceAt } = await import('@/lib/crm/engine')
  await mayPlaceAt(user, campusId)
  const same = (await allSchools()).find((s) => schoolKey(v.name) !== '' && schoolKey(s.name) === schoolKey(v.name))
  if (same) throw new CrmError('INVALID', mine(same, user, p) ? 'This school is on the board already · المدرسة دي موجودة في اللوحة' : 'This school is with another branch: ask the management · المدرسة دي مع فرع تاني: كلّم الإدارة')
  const { canonPhone } = await import('@/lib/forms/rules')
  const phone = canonPhone(v.phone)
  if (phone && (await prisma.crmContact.count({ where: { phone } }))) throw new CrmError('INVALID', 'This mobile has a file already: open it in Customer follow-up · الموبايل ده ليه ملف: افتحه من متابعة العملاء')
  const id = await touchContact({ kind: 'SCHOOL', name: v.contactName || v.name, orgName: v.name, phone: v.phone, campusId, source: 'SCHOOLS_BOARD', byUserId: user.id, event: v.note ? { kind: 'NOTE', note: v.note } : undefined })
  if (!id) throw new CrmError('INVALID', 'Write a valid mobile · اكتب موبايل صحيح')
  return { id: `c_${id}` }
}

/** S1745: one shared code for the school's families (a percent or an amount; free codes stay on the codes page), linked at once. */
export const schoolCodeSchema = z.object({ batch: z.string().trim().min(2).max(30), kind: z.enum(['PERCENT', 'AMOUNT']), value: z.number().positive().max(100_000), maxUses: z.number().int().min(1).max(5000).default(200), expiresAt: day.nullable().optional() })
export async function schoolCode(user: User, id: string, input: unknown) {
  const v = schoolCodeSchema.parse(input)
  return withDesks(() => codeOnce(user, id, v)) // S2701: two at once made two codes, and one was linked to nobody
}

async function codeOnce(user: User, id: string, v: z.infer<typeof schoolCodeSchema>) {
  const { more: { base } } = await oneSchool(user, id)
  if (base.desk?.codeBatch) throw new CrmError('INVALID', CODES_FIRST) // else the families who used the old codes stop counting, and nobody notices
  const { batchSchema } = await import('@/lib/site/codes')
  const b = batchSchema.parse({ ...v, count: 1, expiresAt: v.expiresAt ?? null, partnerId: base.partner?.id ?? null, note: base.name.slice(0, 200) })
  if (await prisma.enrolmentCode.count({ where: { batch: b.batch.toUpperCase() } })) throw new CrmError('INVALID', 'This batch name is used · اسم المجموعة ده مستخدم')
  const { createBatch } = await import('@/lib/site/codes-store')
  const made = await createBatch(user.id, b)
  await saveOnce(user, id, { codeBatch: made.batch })
  return { code: made.codes[0] }
}

/** What the school page may choose from: the students' schools, code groups not taken, the last workshops of my places. */
export async function deskChoices(user: User) {
  const p = await loadPlaces(user), from = ymd(new Date(Date.now() - 180 * DAY))
  const [schools, codes, allDesks, events, here] = await Promise.all([
    prisma.school.findMany({ where: { isActive: true }, select: { id: true, name: true, city: true }, orderBy: { name: 'asc' }, take: 1000 }),
    prisma.enrolmentCode.groupBy({ by: ['batch'], where: { isActive: true, kind: { notIn: checkPermission(user.role as never, 'discounts', 'read') ? ['PREPAID'] : FREE_KINDS } }, _max: { createdAt: true }, orderBy: { _max: { createdAt: 'desc' } }, take: 100 }),
    prisma.schoolDesk.findMany({ select: { id: true, codeBatch: true, eventIds: true } }),
    prisma.event.findMany({ where: { status: { in: ['PUBLISHED', 'DONE'] }, days: { some: { date: { gte: from } } }, ...(p.all ? {} : { campusId: { in: p.campusIds } }) }, select: { id: true, titleEn: true, titleAr: true, kind: true, days: { select: { date: true }, orderBy: { date: 'asc' }, take: 1 } }, orderBy: { createdAt: 'desc' }, take: 60 }),
    onBoard(),
  ])
  const desks = allDesks.filter((d) => here.has(d.id)), taken = new Set(desks.map((d) => d.codeBatch)), tied = new Set(desks.flatMap((d) => idList(d.eventIds)))
  return { schools, batches: codes.map((c) => c.batch).filter((b) => !taken.has(b)), events: events.filter((e) => !tied.has(e.id)).map((e) => ({ id: e.id, titleEn: e.titleEn, titleAr: e.titleAr, kind: e.kind, date: e.days[0]?.date ?? '' })) }
}

// ── the rest of the system ──────────────────────────────────────────────────

/** «Your work today»: schools of mine whose next step is urgent. */
export async function schoolsToMove(user: User): Promise<number> { return (await load(user, await loadPlaces(user))).rows.filter((r) => r.step.urgent).length }

const SYSTEM: User = { id: 'system', role: 'SYSTEM' }
const EVERY: Places = { all: true, campusIds: [], groupIds: [], primary: null }
/** S1730: the automatic task «no workshop for a long time» — one per school and last workshop. */
export async function schoolsForTasks(): Promise<{ id: string; name: string; campusId: string | null; ref: string }[]> {
  try { return (await load(SYSTEM, EVERY)).rows.filter((r) => r.needsWorkshop).map((r) => ({ id: r.id, name: r.name, campusId: r.campusId, ref: `${r.id}:${r.lastWorkshop ?? 'none'}` })) } catch (e) { console.warn('[SCHOOLS_TASKS]', e); return [] }
}

/** S1731: the week in one message — the owner: the whole company; a branch manager: his schools. Sent once on the chosen day. */
export async function weeklySummary(force = false) {
  const s = await boardSettings(), today = cairoToday()
  if (!force && (!s.weekly || new Date(`${today}T12:00:00Z`).getUTCDay() !== s.weeklyDay || (await getSetting<string>('schools.weeklySent', '')) === today)) return { sent: 0 }
  await setSetting('schools.weeklySent', today)
  const people = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'BRANCH_MANAGER'] as never[] } }, select: { id: true, role: true } })
  const { notifyUsers } = await import('@/lib/notifications/events')
  const { weeklyText } = await import('./board-text')
  let sent = 0
  for (const u of people) {
    const who = { id: u.id, role: String(u.role) }, p = await loadPlaces(who)
    const rows = (await load(who, p)).rows.filter((r) => r.state === 'OPEN')
    const week = u.role === 'SUPER_ADMIN' ? await companyWeek() : null
    if (!rows.length && !week) continue // a branch manager with no schools gets nothing
    const t = weeklyText(rows, week)
    await notifyUsers([u.id], 'SCHOOLS_WEEKLY', { title: 'Your week', titleAr: 'ملخص الأسبوع', message: t.en, messageAr: t.ar })
    sent++
  }
  return { sent }
}

/** The company's last 7 days (S1731): new families, bookings, money in, groups that may lose, late complaints and invoices. */
async function companyWeek() {
  const since = new Date(Date.now() - 7 * DAY)
  const [families, bookings, paid, complaints, overdue, losing] = await Promise.all([
    prisma.guardian.count({ where: { createdAt: { gte: since } } }),
    prisma.studentEnrollment.count({ where: { createdAt: { gte: since }, status: 'ACTIVE' } }),
    prisma.feePayment.aggregate({ where: { status: 'COMPLETED', createdAt: { gte: since } }, _sum: { amount: true } }),
    prisma.complaint.count({ where: { status: { in: ['NEW', 'IN_PROGRESS'] }, dueAt: { lt: new Date() } } }),
    prisma.feeInvoice.count({ where: { status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: dayDate(cairoToday()) } } }),
    import('@/lib/loss/engine').then(async (m) => (await m.riskGroups(EVERY)).length).catch(() => 0),
  ])
  return { families, bookings, collected: Math.round(num(paid._sum.amount)), complaints, overdue, losing }
}
const dayDate = (d: string) => new Date(`${d}T00:00:00.000Z`)
