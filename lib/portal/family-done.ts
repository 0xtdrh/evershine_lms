/**
 * S71 (owner 28/11): on the parent home, what the OTHER parent of the same children did in the last days — paid,
 * topped up the wallet, accepted a group's rules, answered «continuing next month?» — so the two do not do it twice.
 * Only the children both parents share; never the other parent's private data (no phone, no amounts on refused areas).
 */
import { prisma } from '@/lib/prisma'
import { familyDoneLine, type FamilyAct } from './family-done-text'

const DAY = 86_400_000

export async function familyDone(userId: string, childIds: string[], firstName: Map<string, string>, opts: { noMoney: string[]; noReq: string[]; days?: number }) {
  if (!childIds.length) return []
  const since = new Date(Date.now() - (opts.days ?? 7) * DAY)
  // the other parents of these children (with an account)
  const others = await prisma.guardian.findMany({
    where: { userId: { not: userId }, students: { some: { id: { in: childIds } } } },
    select: { userId: true, firstName: true, relationship: true, students: { where: { id: { in: childIds } }, select: { id: true } } },
  })
  if (!others.length) return []
  const who = new Map(others.map((g) => [g.userId, g]))
  const otherIds = [...who.keys()]
  const shares = (uid: string, sid: string) => !!who.get(uid)?.students.some((s) => s.id === sid)
  const money = childIds.filter((i) => !opts.noMoney.includes(i))
  const reqs = childIds.filter((i) => !opts.noReq.includes(i))

  const [paid, topups, rules, renewals] = await Promise.all([
    prisma.onlinePayment.findMany({ where: { createdById: { in: otherIds }, studentId: { in: money }, status: 'PAID', updatedAt: { gte: since } }, select: { id: true, createdById: true, studentId: true, amount: true, updatedAt: true }, take: 10 }),
    prisma.walletTopUp.findMany({ where: { createdById: { in: otherIds }, studentId: { in: money }, createdAt: { gte: since }, status: { in: ['PENDING', 'APPROVED'] } }, select: { id: true, createdById: true, studentId: true, amount: true, status: true, createdAt: true }, take: 10 }),
    prisma.groupRulesAcceptance.findMany({ where: { userId: { in: otherIds }, studentId: { in: reqs }, acceptedAt: { gte: since } }, select: { id: true, userId: true, studentId: true, acceptedAt: true }, take: 10 }),
    prisma.renewalRequest.findMany({ where: { respondedById: { in: otherIds }, studentId: { in: reqs }, respondedAt: { gte: since }, status: { in: ['YES', 'NO'] } }, select: { id: true, respondedById: true, studentId: true, status: true, respondedAt: true }, take: 10 }),
  ])
  const acts: FamilyAct[] = [
    ...paid.map((p) => ({ id: `fp-${p.id}`, uid: p.createdById, studentId: p.studentId, at: p.updatedAt, what: 'PAID' as const, amount: Number(p.amount) })),
    // a top-up through a payment already shows as PAID above (online); here: receipts uploaded / top-ups made
    ...topups.map((t) => ({ id: `ft-${t.id}`, uid: t.createdById!, studentId: t.studentId, at: t.createdAt, what: (t.status === 'PENDING' ? 'RECEIPT' : 'TOPUP') as FamilyAct['what'], amount: Number(t.amount) })),
    ...rules.map((r) => ({ id: `fr-${r.id}`, uid: r.userId, studentId: r.studentId, at: r.acceptedAt, what: 'RULES' as const })),
    ...renewals.map((r) => ({ id: `fn-${r.id}`, uid: r.respondedById!, studentId: r.studentId, at: r.respondedAt!, what: (r.status === 'YES' ? 'CONTINUES' : 'STOPS') as FamilyAct['what'] })),
  ].filter((a) => shares(a.uid, a.studentId))
  // S937 (owner 15/12): the same person accepting the rules of 3 groups the same day = ONE line «accepted the rules of 3 groups»
  const merged: FamilyAct[] = []
  for (const a of acts) {
    const prev = a.what === 'RULES' ? merged.find((m) => m.what === 'RULES' && m.uid === a.uid && m.studentId === a.studentId && Math.abs(m.at.getTime() - a.at.getTime()) < 86_400_000) : undefined
    if (prev) { prev.count = (prev.count ?? 1) + 1; if (a.at > prev.at) prev.at = a.at } else merged.push({ ...a })
  }

  return merged.map((a) => {
    const g = who.get(a.uid)!
    const t = familyDoneLine(a, { name: g.firstName, relationship: g.relationship })
    return { kind: 'FAMILY' as const, id: a.id, studentId: a.studentId, child: firstName.get(a.studentId) ?? '', at: a.at, en: t.en, ar: t.ar, icon: '👪', href: a.what === 'RULES' || a.what === 'CONTINUES' || a.what === 'STOPS' ? '/dashboard/my-children' : '/dashboard/my-children?tab=fees' }
  })
}
