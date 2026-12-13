/** GET /api/guardian-portal/family — six phases 1-A: the family account, its people (children + registered students), settings. */

import { prisma } from '@/lib/prisma'
import { successResponse } from '@/lib/api-response'
import { familyOf, getAccountsSettings } from '@/lib/accounts/engine'
import { familySession } from '@/lib/accounts/portal'
import { ensureUsername } from '@/lib/accounts/username-engine'
import { familyPaths } from '@/lib/tests/path'
import { trackTests } from '@/lib/accounts/journey'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  const [people, settings, user] = await Promise.all([
    familyOf(f.guardian.id), getAccountsSettings(),
    prisma.user.findUnique({ where: { id: f.session.user.id }, select: { emailVerified: true } }),
  ])
  // د2 (owner 5/12): each child who is a student signs in with a username — shown here (made the first time if missing)
  const studs = await prisma.student.findMany({ where: { id: { in: people.map((p) => p.studentId).filter(Boolean) as string[] } }, select: { id: true, userId: true, firstName: true } })
  const login = new Map<string, string>()
  for (const s of studs) if (s.userId) login.set(s.id, await ensureUsername(s.userId, s.firstName).catch(() => ''))
  // د3: each child's «discover your path» / level result
  const paths = await familyPaths(f.guardian.id, people).catch(() => new Map())
  // 13/12: the test comes before choosing a course — the one that fits each child's age
  const tests = await trackTests(people.map((p) => p.age)).catch(() => people.map(() => null))
  return successResponse({
    account: { ...f.guardian, emailVerified: !!user?.emailVerified },
    people: people.map((p, i) => ({ ...p, test: tests[i], username: (p.studentId && login.get(p.studentId)) || null, path: paths.get(p.key) ?? null })), settings: { unsuitable: settings.unsuitable, emailCheck: settings.emailCheck },
  })
}
