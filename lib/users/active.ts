/**
 * S1325 (hunt 18/12): lists of people picked by hand in settings (CRM rules, form actions, support supervisors) keep a
 * person after the account is stopped. Every such list goes through here, so a stopped person never gets new work.
 */
import { prisma } from '@/lib/prisma'

/** The ids (same order) whose account is still active. */
export async function activeUserIds(ids: (string | null | undefined)[]): Promise<string[]> {
  const list = [...new Set(ids.filter((x): x is string => !!x))]
  if (!list.length) return []
  const ok = new Set((await prisma.user.findMany({ where: { id: { in: list }, isActive: true }, select: { id: true } })).map((u) => u.id))
  return list.filter((id) => ok.has(id))
}
