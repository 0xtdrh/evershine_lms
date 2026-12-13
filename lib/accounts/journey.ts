/**
 * The booking journey of a family (owner 13/12): the tests before choosing, then the page of one course with everything the
 * owner wrote for it and the ways to learn it (branch / live online / recorded / One-to-One). Server only.
 */
import { prisma } from '@/lib/prisma'
import { outcomeSchema, settingsSchema } from '@/lib/tests/rules'
import { ageFits, pickLevelTest, startAt, type LevelTestRow } from '@/lib/tests/pair'
import { familyPaths } from '@/lib/tests/path'
import { courseLevels } from '@/lib/bookings/engine'
import type { PublicCourse } from '@/lib/site/courses-store'
import { z } from 'zod'
import { coursesFor, type FamilyPerson } from './engine'
import { canBook, FIT_TEXT } from './rules'

const published = async (kind: 'TRACK' | 'LEVEL'): Promise<LevelTestRow[]> =>
  (await prisma.testDef.findMany({ where: { kind, status: 'PUBLISHED' }, orderBy: { updatedAt: 'desc' }, select: { slug: true, outcomes: true, settings: true } }))
    .map((t) => ({ slug: t.slug, outcomes: z.array(outcomeSchema).catch([]).parse(t.outcomes), settings: settingsSchema.catch(settingsSchema.parse({})).parse(t.settings ?? {}) }))

/** The track test this child can take now (null = none is published for this age). */
export async function trackTests(ages: (number | null)[]): Promise<(string | null)[]> {
  const tests = await published('TRACK')
  return ages.map((age) => tests.find((t) => ageFits(t.settings, age))?.slug ?? null)
}

/** Part 2 of the test: the level test of the course the first part pointed to. */
export async function levelTestOf(courseSlug: string | null | undefined, age: number | null): Promise<string | null> {
  if (!courseSlug) return null
  const l = await prisma.courseListing.findUnique({ where: { slug: courseSlug }, select: { refType: true, refId: true } })
  if (!l) return null
  const levels = await prisma.level.findMany({ where: { isActive: true, subject: l.refType === 'TRACK' ? { trackId: l.refId, isActive: true } : { id: l.refId } }, select: { id: true } })
  // one level only = nothing to place
  return levels.length < 2 ? null : pickLevelTest(await published('LEVEL'), { slug: courseSlug, levelIds: levels.map((x) => x.id) }, age)
}

/** What a course card needs. The price follows the owner's switch for this course. */
export const cardOf = (c: PublicCourse & { fit: Parameters<typeof canBook>[0] }) => ({
  slug: c.slug, refType: c.refType, title: c.title, summary: c.summary, imageUrl: c.imageUrl, color: c.color, minAge: c.minAge, maxAge: c.maxAge,
  trackName: c.trackName, levels: c.levels.length, modes: c.modes, price: c.control.familyPrice ? c.price : { ...c.price, online: null, recorded: null, recordedDays: null },
  photos: c.media.filter((m) => m.kind === 'IMAGE').length, videos: c.media.filter((m) => m.kind === 'VIDEO').length, badge: c.control.badge, button: c.control.button,
  fit: c.fit, // a course with no ages written «suits» everyone by the rule — the family is told to ask, not that it suits
  fitText: c.fit === 'SUITABLE' && c.minAge == null && c.maxAge == null ? { en: 'Ask us which age it suits', ar: 'اسألنا مناسب لأنهي سن' } : FIT_TEXT[c.fit], bookable: canBook(c.fit) && c.control.button === 'BOOK',
})
export type CourseCard = ReturnType<typeof cardOf>

/** The page of one course for one child. */
export async function coursePageFor(guardianId: string, person: FamilyPerson, slug: string) {
  const { courses } = await coursesFor(guardianId, person)
  const c = courses.find((x) => x.slug === slug)
  if (!c) return null
  const levels = await courseLevels(c)
  const ids = levels.map((l) => l.id)
  const [paths, one, fromLevel] = await Promise.all([
    familyPaths(guardianId, [person]),
    prisma.oneToOnePrice.findMany({ where: { levelId: { in: ids }, isActive: true, scopeKey: 'ALL' }, orderBy: { price: 'asc' }, take: 1, select: { price: true, plan: true, sessions: true } }),
    levelTestOf(slug, person.age),
  ])
  const level = paths.get(person.key)?.level ?? null
  const first = levels[0]
  const monthly = first?.pricingType === 'MONTHLY'
  const price = first ? Number((monthly ? first.monthlyPrice : first.fullLevelPrice) ?? 0) || null : null
  return {
    ...cardOf(c), introVideoUrl: c.introVideoUrl, media: c.media, order: c.order, on: c.on, sections: c.sections, levelList: c.levels, sessionsTitles: c.sessionsTitles, nextLevel: c.nextLevel,
    branchPrice: c.control.familyPrice ? price : null, per: monthly ? 'MONTH' as const : 'LEVEL' as const,
    oneToOne: one[0] ? { price: c.control.familyPrice ? Number(one[0].price) : null, plan: one[0].plan, sessions: one[0].sessions, canAsk: !!person.studentId } : null,
    startAt: startAt(level?.levelId, ids), levelTest: fromLevel,
  }
}
export type FamilyCoursePage = NonNullable<Awaited<ReturnType<typeof coursePageFor>>>

/** «Tell me when it opens» (and One-to-One for a child not registered yet): a call task for the branch, once per child + course. */
export async function wantCourse(guardianId: string, person: FamilyPerson, slug: string, about: 'COURSE' | 'ONE_TO_ONE') {
  const { courses } = await coursesFor(guardianId, person)
  const c = courses.find((x) => x.slug === slug)
  if (!c) return null
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { firstName: true, lastName: true, phoneNumber: true } })
  if (!g) return null
  const { touchContact } = await import('@/lib/crm/engine')
  const what = about === 'ONE_TO_ONE' ? { en: `One-to-One in ${c.title.en}`, ar: `One-to-One في ${c.title.ar}` } : { en: c.title.en, ar: c.title.ar }
  const contactId = await touchContact({ kind: 'FAMILY', name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber, guardianId, source: 'FAMILY_ACCOUNT', event: { kind: 'NOTE', refType: 'COURSE_INTEREST', refId: `${person.key}:${slug}`, note: `${person.firstName} wants ${what.en} · ${person.firstName} عايز ${what.ar}` } })
  if (!contactId) return null
  const title = `${person.firstName} wants ${what.en}: call the family · ${person.firstName} عايز ${what.ar}: كلّم الأهل`.slice(0, 200)
  if (!(await prisma.crmTask.findFirst({ where: { contactId, title, doneAt: null }, select: { id: true } }))) {
    const ownerId = (await prisma.crmContact.findUnique({ where: { id: contactId }, select: { ownerId: true } }))?.ownerId ?? null
    await prisma.crmTask.create({ data: { contactId, assignedToId: ownerId, title, dueAt: new Date() } })
  }
  return { saved: true }
}
