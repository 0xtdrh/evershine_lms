/** GET /api/guardian-portal/family/courses?person=m:<memberId>|s:<studentId> — six phases 1-A: the courses that suit one person. */

import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { coursesFor, familyOf } from '@/lib/accounts/engine'
import { familySession } from '@/lib/accounts/portal'
import { cardOf } from '@/lib/accounts/journey'
import { prisma } from '@/lib/prisma'
import { nextLevelWishState } from '@/lib/reports/next-level'
import { courseWays } from '@/lib/accounts/ways'

export async function GET(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const key = request.nextUrl.searchParams.get('person') ?? ''
  const person = (await familyOf(f.guardian.id)).find((p) => p.key === key)
  if (!person) return errors.notFound('Person')
  const { settings, courses } = await coursesFor(f.guardian.id, person)
  // S1001 (owner 15/12): a course the child learns now → «I want the next level» (a wish: renewal YES, or the next level's line)
  const next = new Map<string, { studentId: string; group: string; nextLevel: string | null; asked: boolean }>()
  if (person.studentId && courses.some((c) => c.fit === 'ENROLLED')) {
    const groups = await prisma.studentEnrollment.findMany({ where: { studentId: person.studentId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, select: { classSectionId: true, classSection: { select: { level: { select: { subjectId: true } } } } } })
    for (const c of courses.filter((x) => x.fit === 'ENROLLED')) {
      const g = groups.find((x) => x.classSection?.level?.subjectId && c.courseIds.includes(x.classSection.level.subjectId))
      const st = g ? await nextLevelWishState(person.studentId, g.classSectionId) : null
      if (g && st?.nextLevel) next.set(c.slug, { studentId: person.studentId, group: g.classSectionId, nextLevel: st.nextLevel, asked: st.asked })
    }
  }
  // W01: every way of each course and where it stands for this family
  const ways = await courseWays(courses, (f.guardian as { partnerId?: string | null }).partnerId ?? null).catch(() => courses.map(() => null))
  return successResponse({
    person: { key: person.key, firstName: person.firstName, age: person.age },
    unsuitable: settings.unsuitable,
    courses: courses.map((c, i) => ({ ...cardOf(c), next: next.get(c.slug) ?? null, ways: ways[i] ?? null })),
  })
}
