/**
 * Registration د2 (owner 5/12): the sign-in name of a child (table LoginName). Made when the child becomes a student
 * (bookings `studentFor`) and lazily for older students the first time the family / staff look. Pure rules: ./username.ts.
 */
import { prisma } from '@/lib/prisma'
import { latinName, makeUsername } from './username'

/** The username of a user, made now when missing (a clash with another request just tries again). */
export async function ensureUsername(userId: string, firstName: string): Promise<string> {
  const have = await prisma.loginName.findUnique({ where: { userId } })
  if (have) return have.name
  const base = latinName(firstName)
  for (let i = 0; i < 5; i++) {
    const taken = (await prisma.loginName.findMany({ where: { name: { startsWith: `${base}.tn` } }, select: { name: true } })).map((r) => r.name)
    const name = makeUsername(firstName, taken)
    try {
      await prisma.loginName.create({ data: { name, userId } })
      return name
    } catch {
      const again = await prisma.loginName.findUnique({ where: { userId } })
      if (again) return again.name
    }
  }
  throw new Error('Could not make a username')
}

/** Usernames of several users at once (no new ones made). */
export async function usernamesOf(userIds: string[]): Promise<Map<string, string>> {
  if (!userIds.length) return new Map()
  const rows = await prisma.loginName.findMany({ where: { userId: { in: userIds } } })
  return new Map(rows.map((r) => [r.userId, r.name]))
}

/** The login e-mail behind a username, or null. */
export async function emailOfUsername(name: string): Promise<string | null> {
  const row = await prisma.loginName.findUnique({ where: { name: name.trim().toLowerCase() } })
  if (!row) return null
  return (await prisma.user.findUnique({ where: { id: row.userId }, select: { email: true } }))?.email ?? null
}
