/**
 * Registration د3 «discover your path» (owner 5/12, design docs/design-registration-process.md §4): the tests of 6-6 taken
 * FOR one child of a signed-in family. The result is kept on the child (TestAttempt.personKey) and used at once — no
 * approval (owner: «يتعتمد لوحده»): the registration offers the result's course first. A level test that disagrees with
 * the group the child already learns in only TELLS the team (a CRM task); nothing is moved by itself.
 * Pure rules: lib/tests/rules.ts (PATH_MIN_AGE, personKeysOf, latestPath, levelDiffers).
 */
import { prisma } from '@/lib/prisma'
import { familyOf, type FamilyPerson } from '@/lib/accounts/engine'
import { courseByAge } from './pair'
import { latestPath, levelDiffers, outcomeSchema, personKeysOf, type TestOutcome } from './rules'
import { z } from 'zod'

/** One person of the family (null when the key is not this family's). */
export async function familyPerson(guardianId: string, key: string): Promise<FamilyPerson | null> {
  const people = await familyOf(guardianId)
  return people.find((p) => personKeysOf(p).includes(key)) ?? null
}

/** Who is signed in, as a family for the test: a parent / a student alone (GUARDIAN) or a student (his family + himself). */
export async function testFamilyOf(user: { id: string; role: string }): Promise<{ guardianId: string; ownKey: string | null } | null> {
  if (['PARENT', 'GUARDIAN'].includes(user.role)) {
    const g = await prisma.guardian.findUnique({ where: { userId: user.id }, select: { id: true } })
    return g ? { guardianId: g.id, ownKey: null } : null
  }
  if (user.role === 'STUDENT') {
    const s = await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true, guardians: { select: { id: true }, take: 1 } } })
    return s?.guardians[0] ? { guardianId: s.guardians[0].id, ownKey: `s:${s.id}` } : null
  }
  return null
}

export type PathSummary = { token: string; slug: string; titleEn: string; titleAr: string; emoji: string | null; courseSlug: string | null; levelId: string | null; textEn: string; textAr: string; finishedAt: Date }
const outcomes = (v: unknown) => z.array(outcomeSchema).catch([]).parse(v) as TestOutcome[]

/** The published tracks with their ages, for a result that names no course. */
export async function trackPages() {
  const rows = await prisma.courseListing.findMany({ where: { show: true, refType: 'TRACK' }, select: { slug: true, refId: true } })
  const tracks = await prisma.track.findMany({ where: { id: { in: rows.map((r) => r.refId) }, isActive: true }, select: { id: true, minAge: true, maxAge: true } })
  return rows.flatMap((r) => { const t = tracks.find((x) => x.id === r.refId); return t ? [{ slug: r.slug, minAge: t.minAge, maxAge: t.maxAge }] : [] })
}

/** The newest «path» (TRACK) and «level» (LEVEL) result of each person of the family. */
export async function familyPaths(guardianId: string, people: FamilyPerson[]): Promise<Map<string, { track: PathSummary | null; level: PathSummary | null }>> {
  const out = new Map<string, { track: PathSummary | null; level: PathSummary | null }>()
  if (!people.length) return out
  const keys = people.flatMap((p) => personKeysOf(p))
  const tries = await prisma.testAttempt.findMany({ where: { guardianId, personKey: { in: keys }, finishedAt: { not: null } }, orderBy: { finishedAt: 'desc' }, take: 200, select: { testId: true, personKey: true, outcomeKey: true, shareToken: true, finishedAt: true } })
  if (!tries.length) { for (const p of people) out.set(p.key, { track: null, level: null }); return out }
  const tests = await prisma.testDef.findMany({ where: { id: { in: [...new Set(tries.map((t) => t.testId))] } }, select: { id: true, kind: true, slug: true, outcomes: true } })
  const byId = new Map(tests.map((t) => [t.id, t]))
  const rows = tries.map((t) => ({ ...t, kind: byId.get(t.testId)?.kind ?? '' }))
  const pages = await trackPages()
  const summary = (r: (typeof rows)[number] | null, age: number | null): PathSummary | null => {
    if (!r) return null
    const t = byId.get(r.testId)
    const o = t ? outcomes(t.outcomes).find((x) => x.key === r.outcomeKey) : null
    return { token: r.shareToken ?? '', slug: t?.slug ?? '', titleEn: o?.titleEn ?? '', titleAr: o?.titleAr ?? '', emoji: o?.emoji ?? null, courseSlug: o?.courseSlug ?? (t?.kind === 'TRACK' ? courseByAge(pages, age) : null), levelId: o?.levelId ?? null, textEn: o?.textEn ?? '', textAr: o?.textAr ?? '', finishedAt: r.finishedAt! }
  }
  for (const p of people) {
    const l = latestPath(rows, personKeysOf(p))
    out.set(p.key, { track: summary(l.TRACK, p.age), level: summary(l.LEVEL, p.age) })
  }
  return out
}

/** After a level test for a child who already learns: a different level → a task for the family's CRM owner. */
export async function checkLevelResult(a: { id: string; guardianId: string | null; personKey: string | null; phone: string | null; name: string | null }, testTitleAr: string, outcome: TestOutcome | null) {
  if (!a.guardianId || !a.personKey || !outcome?.levelId) return
  const person = await familyPerson(a.guardianId, a.personKey)
  if (!person?.studentId) return
  // he waits for another level of this course: to the right queue, same date (docs/design-waiting-list.md, WQ37)
  await (await import('@/lib/waiting/engine')).moveLevel({ studentId: person.studentId, levelId: outcome.levelId }).catch((e) => console.error('[PATH_WAITING]', e))
  const groups = await prisma.studentEnrollment.findMany({ where: { studentId: person.studentId, status: 'ACTIVE' }, select: { classSection: { select: { levelId: true, className: true } } } })
  const levelIds = groups.map((g) => g.classSection?.levelId).filter(Boolean) as string[]
  if (!levelDiffers(outcome.levelId, levelIds)) return
  try {
    const g = await prisma.guardian.findUnique({ where: { id: a.guardianId }, select: { firstName: true, lastName: true, phoneNumber: true } })
    const { touchContact } = await import('@/lib/crm/engine')
    const note = `${person.firstName}: ${testTitleAr} → ${outcome.titleAr}, but learns in ${groups.map((x) => x.classSection?.className).join(', ')} · ${person.firstName}: نتيجة ${testTitleAr} = ${outcome.titleAr}، وهو في ${groups.map((x) => x.classSection?.className).join('، ')}`
    const cid = await touchContact({ kind: 'FAMILY', name: g ? `${g.firstName} ${g.lastName}` : a.name, phone: g?.phoneNumber ?? a.phone, guardianId: a.guardianId, source: 'TEST', event: { kind: 'NOTE', refType: 'PATH_LEVEL', refId: a.id, note } })
    if (cid) {
      const owner = (await prisma.crmContact.findUnique({ where: { id: cid }, select: { ownerId: true } }))?.ownerId ?? null
      await prisma.crmTask.create({ data: { contactId: cid, assignedToId: owner, title: `The level test of ${person.firstName} differs from the group — check with the instructor · نتيجة مستوى ${person.firstName} مختلفة عن جروبه — راجعها مع المدرب`, dueAt: new Date(Date.now() + 24 * 3_600_000) } })
    }
  } catch (e) { console.warn('[PATH_LEVEL]', e) }
}
