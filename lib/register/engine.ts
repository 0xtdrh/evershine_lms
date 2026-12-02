/**
 * Item 6 batch 6-1-ب (owner 1/12): the fast registration (3 screens) on top of the family booking engine.
 *  - suggest(): the ready cards for one child (age → suitable courses → their first level → groups with seats / online /
 *    recorded), ranked by the owner's order (lib/register/rules.ts).
 *  - register(): website visitor (makes the family account WITHOUT showing a password link — staff call first and send it,
 *    owner security rule 1/12), a signed-in family, or staff at the branch desk. Then each choice is a normal booking
 *    (lib/bookings/engine.ts book()), so codes, holds, seat locks, waiting list, invoices and the wallet all apply.
 *    «Pay at the branch» holds the seat 48 working hours.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { publicCatalog, type PublicCourse } from '@/lib/site/courses-store'
import { cyclePrice } from '@/lib/pricing/group-price'
import { effectiveModes } from '@/lib/delivery/modes'
import { groupSeats } from '@/lib/groups/capacity'
import { accountByPhone, addMember, coursesFor, familyOf, staffCreateAccount } from '@/lib/accounts/engine'
import { ageOn, canBook, courseFit } from '@/lib/accounts/rules'
import { canonPhone } from '@/lib/forms/rules'
import { BookingError, book, courseLevels } from '@/lib/bookings/engine'
import { branchHoldHours, nextSessionOf, rankCards, topCards, type Card, type RegisterInput, type Slot } from './rules'

export class RegisterError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

type Actor = { kind: 'PUBLIC' } | { kind: 'FAMILY'; guardianId: string } | { kind: 'STAFF'; userId: string }

// ── screen 2: the cards ──────────────────────────────────────────────────────

async function cardsForCourse(c: PublicCourse, partnerId: string | null, today: string): Promise<Card[]> {
  const level = (await courseLevels(c))[0]
  if (!level) return []
  const modes = effectiveModes({ level: level.allowedModes, course: level.subject?.allowedModes, track: level.subject?.track?.allowedModes }).modes
  const base = { slug: c.slug, title: c.title, levelId: level.id, levelName: level.name, course: level.subject?.name ?? '', perMonth: level.pricingType === 'MONTHLY' }
  const out: Card[] = []
  if (modes.includes('BRANCH') || modes.includes('ONLINE')) {
    const groups = await prisma.classSection.findMany({
      where: {
        levelId: level.id, status: 'ACTIVE', isActive: true, kind: 'GROUP',
        OR: [{ campus: { isActive: true, kind: { in: ['MAIN', 'ONLINE'] } } }, ...(partnerId ? [{ campus: { isActive: true, kind: 'PARTNER', partnerId } }] : [])],
      },
      select: { id: true, className: true, sectionName: true, scheduleSlots: true, startDate: true, priceOverride: true, campus: { select: { id: true, name: true, kind: true } } },
      take: 40,
    })
    for (const g of groups) {
      const online = g.campus.kind === 'ONLINE'
      if (online ? !modes.includes('ONLINE') : !modes.includes('BRANCH')) continue
      const seats = await groupSeats(g.id)
      const slots: Slot[] = Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as Slot[]).filter((x) => typeof x?.dayOfWeek === 'number' && typeof x?.time === 'string').map((x) => ({ dayOfWeek: x.dayOfWeek, time: x.time })) : []
      const startDate = g.startDate ? g.startDate.toISOString().slice(0, 10) : null
      out.push({
        ...base, key: `${c.slug}:${g.id}`, mode: online ? 'ONLINE' : 'BRANCH', groupId: g.id, groupName: [g.className, g.sectionName].filter(Boolean).join(' '),
        campusId: g.campus.id, campusName: g.campus.name, slots, startDate, nextSession: nextSessionOf(slots, startDate, today),
        free: seats.free, full: seats.full, price: await cyclePrice(level, g.campus.id, g.priceOverride),
      })
    }
  }
  if (modes.includes('RECORDED')) {
    const r = await prisma.recordedCourse.findFirst({ where: { levelId: level.id, isActive: true } })
    if (r?.oneTimePrice != null || (r?.subscriptionPrice != null && r?.subscriptionDays)) {
      const sub = r!.subscriptionPrice != null && r!.subscriptionDays
      out.push({
        ...base, key: `${c.slug}:rec`, mode: 'RECORDED', groupId: null, groupName: null, campusId: null, campusName: null, slots: [], startDate: null, nextSession: null,
        free: null, full: false, price: Number(sub ? r!.subscriptionPrice : r!.oneTimePrice), plan: sub ? 'SUBSCRIPTION' : 'ONE_TIME', days: sub ? r!.subscriptionDays : null,
      })
    }
  }
  // nothing with a seat (and no recorded way): offer the waiting list of the soonest full group
  if (out.length && out.every((x) => x.mode !== 'RECORDED' && (x.full || (x.free != null && x.free <= 0)))) {
    const soonest = rankCards(out)[0]
    out.push({ ...soonest, key: `${soonest.key}:wait`, waiting: true })
  }
  return out
}

/** The cards for one child: by age (a visitor) or by the family's own rules (a known child: opened courses, already learning). */
export async function suggest(q: { dob?: string | null; age?: number | null; guardianId?: string | null; person?: string | null; campusId?: string | null; slug?: string | null; partnerId?: string | null }) {
  const today = cairoToday()
  let courses: PublicCourse[]
  let age: number | null = null
  if (q.guardianId && q.person) {
    const person = (await familyOf(q.guardianId)).find((p) => p.key === q.person)
    if (!person) throw new RegisterError('NOT_FOUND', 'Not in the family · مش في العيلة', 404)
    age = person.age
    courses = (await coursesFor(q.guardianId, person)).courses.filter((c) => canBook(c.fit))
  } else {
    if (!q.dob && q.age == null) throw new RegisterError('INVALID', 'Choose the date of birth · اختار تاريخ الميلاد')
    age = q.dob ? ageOn(q.dob, today) : q.age!
    if (age < 2 || age > 90) throw new RegisterError('INVALID', 'Check the date of birth · راجع تاريخ الميلاد')
    courses = (await publicCatalog()).filter((c) => canBook(courseFit(c, age, [])))
  }
  if (q.slug) courses = courses.filter((c) => c.slug === q.slug)
  const all = rankCards((await Promise.all(courses.map((c) => cardsForCourse(c, q.partnerId ?? null, today)))).flat(), { campusId: q.campusId })
  return {
    age,
    top: topCards(all),
    all,
    courses: courses.map((c) => ({ slug: c.slug, title: c.title, minAge: c.minAge, maxAge: c.maxAge })),
    branches: await prisma.campus.findMany({ where: { isActive: true, kind: 'MAIN' }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
  }
}

// ── screen 3: register ───────────────────────────────────────────────────────

const guardianRow = (id: string) => prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })

/** Staff at the desk: the family of a mobile (children listed) — never for visitors. */
export async function familyByPhone(phone: string) {
  const p = canonPhone(phone)
  if (!p) return null
  const g = await accountByPhone(p)
  if (!g) return null
  const people = await familyOf(g.id)
  return { guardianId: g.id, name: `${g.firstName} ${g.lastName}`, people: people.map((x) => ({ key: x.key, firstName: x.firstName, lastName: x.lastName, age: x.age, registrationNumber: x.registrationNumber })) }
}

export async function register(actor: Actor, v: RegisterInput) {
  // 1. the family
  let guardianId: string
  let made = false
  if (actor.kind === 'FAMILY') guardianId = actor.guardianId
  else if (actor.kind === 'STAFF' && v.guardianId) guardianId = v.guardianId
  else {
    if (!v.parent) throw new RegisterError('INVALID', 'Write the parent\'s name and mobile · اكتب اسم ولي الأمر والموبايل')
    const phone = canonPhone(v.parent.phone)
    if (!phone) throw new RegisterError('BAD_PHONE', 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
    const old = await accountByPhone(phone)
    if (old && actor.kind === 'PUBLIC') {
      // privacy: a typed mobile proves nothing — the family signs in to book on its own account
      throw new RegisterError('HAS_ACCOUNT', 'This mobile already has a family account: sign in to register · الموبايل ده عليه حساب عيلة: ادخل بحسابك علشان تسجّل', 409)
    }
    if (old) guardianId = old.id
    else {
      const acc = await staffCreateAccount(actor.kind === 'STAFF' ? actor.userId : null, {
        who: v.parent.who, firstName: v.parent.firstName, lastName: v.parent.lastName, phone, email: v.parent.email || null, city: v.parent.city || null, members: [],
      } as never, actor.kind === 'STAFF' ? 'STAFF' : 'WEBSITE')
      guardianId = acc.guardianId
      made = true
    }
  }
  const g = await guardianRow(guardianId)
  if (!g) throw new RegisterError('NOT_FOUND', 'Family not found', 404)

  // 2. the children: an existing one, or a new member of the family
  const family = await familyOf(guardianId)
  const keys: string[] = []
  for (const c of v.children) {
    if (c.person) {
      // a child picked before it became a student keeps working (m:<member> → its s:<student> key)
      const p = family.find((x) => x.key === c.person || (c.person!.startsWith('m:') && x.memberId === c.person!.slice(2)))
      if (!p) throw new RegisterError('NOT_FOUND', 'Not in the family · مش في العيلة', 404)
      keys.push(p.key)
      continue
    }
    const same = family.find((p) => p.firstName.trim() === c.firstName!.trim() && p.dob === c.dob)
    if (same) { keys.push(same.key); continue }
    const m = await addMember(guardianId, { firstName: c.firstName!, lastName: c.lastName?.trim() || g.lastName, dob: c.dob!, gender: c.gender!, school: null, experience: null })
    keys.push(`m:${m.id}`)
  }

  // 3. one normal booking per choice
  const holdHours = v.pay === 'BRANCH' ? branchHoldHours(new Date(), (await registerSettings()).holdWorkingHours, (await (await import('@/lib/crm/engine')).crmSettings()).workHours) : undefined
  const source = actor.kind === 'STAFF' ? 'BRANCH_DESK' : 'REGISTER'
  const results: { child: number; ok: boolean; bookingId?: string; status?: string; error?: string }[] = []
  for (const ch of v.choices) {
    try {
      const b = await book(g, { person: keys[ch.child], slug: ch.slug, mode: ch.mode, groupId: ch.groupId ?? null, campusId: ch.campusId ?? null, plan: ch.plan ?? null, code: v.code ?? null, experience: ch.experience ?? null, link: null, agree: true }, { holdHours, source })
      const row = b as unknown as { id?: string; status?: string }
      results.push({ child: ch.child, ok: true, bookingId: row?.id, status: row?.status })
    } catch (e) {
      results.push({ child: ch.child, ok: false, error: e instanceof BookingError || e instanceof Error ? e.message : 'Error' })
    }
  }

  // nothing booked on an account made just now: take the account back (else the family could never retry from the
  // website — «this mobile has an account» — with no password); the CRM file below stays so staff call them
  const none = !results.some((r) => r.ok)
  let rolledBack = false
  if (none && made && !(await prisma.student.count({ where: { guardians: { some: { id: guardianId } } } }))) {
    try {
      await prisma.$transaction([
        prisma.courseBooking.deleteMany({ where: { guardianId } }),
        prisma.familyMember.deleteMany({ where: { guardianId } }),
        prisma.accountSetupLink.deleteMany({ where: { guardianId } }),
        prisma.guardian.delete({ where: { id: guardianId } }),
        prisma.user.delete({ where: { id: g.userId } }),
      ])
      rolledBack = true
    } catch (e) { console.warn('[REGISTER_ROLLBACK]', e) }
  }

  // 4. the CRM file of this mobile (6-4) — the journey follows the bookings by itself
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    await touchContact({ kind: v.parent?.who === 'SELF' ? 'STUDENT' : 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId: rolledBack ? null : guardianId, source: v.source || source, children: v.children.map((c) => ({ firstName: c.firstName })), event: { kind: 'FORM', refType: 'REGISTER', refId: rolledBack ? undefined : guardianId, note: none ? results.map((r) => r.error).filter(Boolean).join(' / ').slice(0, 500) : undefined }, byUserId: actor.kind === 'STAFF' ? actor.userId : null })
  } catch (e) { console.warn('[REGISTER_CRM]', e) }

  if (!none) await (await import('./funnel')).markFinished(v.sid).catch(() => null)
  if (none) throw new RegisterError('NOT_BOOKED', results[0]?.error ?? 'Nothing was booked · محصلش حجز')
  return { guardianId, newAccount: made, pay: v.pay, holdHours: holdHours ?? null, results, people: keys }
}


// ── the editable sentences + hold hours (owner 1/12) ─────────────────────────

const SETTINGS_KEY = 'register.settings'
export async function registerSettings() {
  const { getSetting } = await import('@/lib/settings/app-settings')
  const { mergeSettings, DEFAULT_REGISTER_SETTINGS } = await import('./settings')
  return mergeSettings(await getSetting(SETTINGS_KEY, DEFAULT_REGISTER_SETTINGS))
}
export async function saveRegisterSettings(userId: string, patch: { holdWorkingHours?: number; texts?: Partial<Record<string, { en: string; ar: string }>> }) {
  const { setSetting } = await import('@/lib/settings/app-settings')
  const { mergeSettings } = await import('./settings')
  const cur = await registerSettings()
  const next = mergeSettings({ holdWorkingHours: patch.holdWorkingHours ?? cur.holdWorkingHours, texts: { ...cur.texts, ...(patch.texts ?? {}) } as never })
  await setSetting(SETTINGS_KEY, next, userId)
  return next
}
