/**
 * Registration د4 S425 «when suits you?» — engine. Pure rules: lib/register/wish.ts.
 * - saveWish: a signed-in family, for one child, on a course with no group that has a seat (one OPEN wish per child + level).
 * - matchWishes: a group on the wished days / time with a seat → the family is told once (event SCHEDULE_WISH, link /book/<group>)
 *   and the wish becomes MATCHED. Runs in the daily job and after a group is made / its times change.
 * - staffWishes / closeWish: the «wanted times» tab of the waiting list (waiting_list:read / update), places-limited.
 */
import { prisma } from '@/lib/prisma'
import { familyOf } from '@/lib/accounts/engine'
import { courseLevels } from '@/lib/bookings/engine'
import { groupSeats } from '@/lib/groups/capacity'
import { publicCatalog } from '@/lib/site/courses-store'
import { requestPlaces, type Who } from '@/lib/places/server'
import { WEEKDAY } from '@/lib/i18n/labels'
import { BAND_TEXT, groupWishes, wishMatches, type Band, type WishInput } from './wish'
import { RegisterError } from './engine'

const days = (v: unknown) => (Array.isArray(v) ? v.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6) : [])

export async function saveWish(guardianId: string, v: WishInput) {
  const person = (await familyOf(guardianId)).find((p) => p.key === v.person)
  if (!person) throw new RegisterError('NOT_FOUND', 'Not in the family · مش في العيلة', 404)
  const course = (await publicCatalog({ slug: v.slug }))[0]
  const level = course ? (await courseLevels(course))[0] : null
  if (!course || !level) throw new RegisterError('NOT_FOUND', 'Course not found · الكورس مش موجود', 404)
  const data = { campusId: v.campusId || null, days: [...new Set(v.days)].sort(), band: v.band, courseSlug: course.slug, childName: person.firstName.slice(0, 80) }
  const open = await prisma.scheduleWish.findFirst({ where: { guardianId, personKey: person.key, levelId: level.id, status: 'OPEN' }, select: { id: true } })
  const row = open
    ? await prisma.scheduleWish.update({ where: { id: open.id }, data })
    : await prisma.scheduleWish.create({ data: { ...data, guardianId, personKey: person.key, levelId: level.id } })
  // a group may already fit (e.g. the family missed it): tell them at once
  await matchWishes({ wishIds: [row.id] }).catch((e) => console.warn('[WISH_MATCH]', e))
  return prisma.scheduleWish.findUnique({ where: { id: row.id }, select: { id: true, status: true, days: true, band: true, matchedGroupId: true } })
}

/** The family's open / matched wishes (the wizard shows «we have your times»). */
export const familyWishes = (guardianId: string) =>
  prisma.scheduleWish.findMany({ where: { guardianId, status: { in: ['OPEN', 'MATCHED'] } }, orderBy: { createdAt: 'desc' }, take: 50, select: { id: true, personKey: true, courseSlug: true, days: true, band: true, status: true, matchedGroupId: true } })

/** Match OPEN wishes to active groups with a seat; each wish is told once. Returns how many were matched. */
export async function matchWishes(opts: { wishIds?: string[]; groupId?: string } = {}): Promise<number> {
  const wishes = await prisma.scheduleWish.findMany({ where: { status: 'OPEN', ...(opts.wishIds ? { id: { in: opts.wishIds } } : {}) }, take: 500 })
  if (!wishes.length) return 0
  const groups = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, kind: 'GROUP', levelId: { in: [...new Set(wishes.map((w) => w.levelId))] }, ...(opts.groupId ? { id: opts.groupId } : {}) },
    select: { id: true, levelId: true, campusId: true, className: true, scheduleSlots: true },
  })
  if (!groups.length) return 0
  const seat = new Map<string, boolean>()
  const hasSeat = async (id: string) => {
    if (!seat.has(id)) { const s = await groupSeats(id); seat.set(id, !s.full && (s.free == null || s.free > 0)) }
    return seat.get(id)!
  }
  let matched = 0
  for (const w of wishes) {
    const want = { levelId: w.levelId, campusId: w.campusId, days: days(w.days), band: w.band as Band }
    let found: (typeof groups)[number] | null = null
    for (const g of groups) {
      const slots = Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as { dayOfWeek: number; time: string }[]) : []
      if (wishMatches(want, { levelId: g.levelId, campusId: g.campusId, slots, hasSeat: true }) && (await hasSeat(g.id))) { found = g; break }
    }
    if (!found) continue
    // once: only the call that moves OPEN → MATCHED tells the family
    const moved = await prisma.scheduleWish.updateMany({ where: { id: w.id, status: 'OPEN' }, data: { status: 'MATCHED', matchedGroupId: found.id, matchedAt: new Date() } })
    if (!moved.count) continue
    matched++
    const g = await prisma.guardian.findUnique({ where: { id: w.guardianId }, select: { userId: true } })
    const { notifyUsers } = await import('@/lib/notifications/events')
    const slotList = Array.isArray(found.scheduleSlots) ? (found.scheduleSlots as { dayOfWeek: number; time: string }[]) : []
    const when = (lang: 'en' | 'ar') => slotList.map((s) => `${WEEKDAY[lang][s.dayOfWeek]} ${s.time}`).join(lang === 'ar' ? '، ' : ' · ')
    await notifyUsers([g?.userId], 'SCHEDULE_WISH', {
      title: `A group at your time for ${w.childName}`,
      titleAr: `فيه جروب في الميعاد اللي طلبته لـ ${w.childName}`,
      message: `${found.className} (${when('en')}) has a seat. Book it: /book/${found.id}`,
      messageAr: `${found.className} (${when('ar')}) فيه مكان. احجزه: /book/${found.id}`,
      relatedId: found.id,
    })
  }
  return matched
}

/** Staff: open wishes in their places (a wish with no branch = everyone's) + the same level / day / time grouped. */
export async function staffWishes(user: Who) {
  const p = await requestPlaces(user)
  const rows = await prisma.scheduleWish.findMany({
    where: { status: 'OPEN', ...(p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }] }) },
    orderBy: { createdAt: 'desc' }, take: 300,
  })
  const levels = await prisma.level.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.levelId))] } }, select: { id: true, name: true, subject: { select: { name: true } } } })
  const levelName = new Map(levels.map((l) => [l.id, `${l.subject?.name ?? ''} · ${l.name}`]))
  const guardians = await prisma.guardian.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.guardianId))] } }, select: { id: true, firstName: true, lastName: true, phoneNumber: true } })
  const fam = new Map(guardians.map((g) => [g.id, g]))
  const list = rows.map((r) => ({
    id: r.id, childName: r.childName, level: levelName.get(r.levelId) ?? '', levelId: r.levelId, campusId: r.campusId,
    days: days(r.days), band: r.band as Band, createdAt: r.createdAt,
    family: fam.get(r.guardianId) ? { name: `${fam.get(r.guardianId)!.firstName} ${fam.get(r.guardianId)!.lastName}`, phone: fam.get(r.guardianId)!.phoneNumber } : null,
  }))
  const ideas = groupWishes(list).filter((x) => x.count >= 2).map((x) => ({ ...x, level: levelName.get(x.levelId) ?? '', bandText: BAND_TEXT[x.band] }))
  return { list, ideas }
}

export async function closeWish(user: Who, id: string) {
  const w = await prisma.scheduleWish.findUnique({ where: { id }, select: { campusId: true, status: true } })
  if (!w) throw new RegisterError('NOT_FOUND', 'Not found · مش موجود', 404)
  const p = await requestPlaces(user)
  if (!p.all && w.campusId && !p.campusIds.includes(w.campusId)) throw new RegisterError('FORBIDDEN', 'Not your branch · مش فرعك', 403)
  await prisma.scheduleWish.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED', closedById: user.id } })
  return { ok: true }
}
