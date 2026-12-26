/** S2663: «must not collect» — reading and setting the mark (server only). Rules: ./blocked-rules.ts. The parent himself is never told. */
import { prisma } from '@/lib/prisma'
import { blockedOf, sameFamily, type KidParents } from './blocked-rules'

const kidRow = { id: true, firstName: true, lastName: true, guardians: { select: { id: true } } } as const
const parentsOf = (s: { id: string; guardians: { id: string }[] }): KidParents => ({ id: s.id, guardianIds: s.guardians.map((g) => g.id) })

/** studentId → the parents who must not collect him. Throws when the database does: a safety answer is never guessed. */
export async function pickupBlocked(studentIds: string[]): Promise<Map<string, Set<string>>> {
  const ids = [...new Set(studentIds)]
  if (!ids.length) return new Map()
  const kids = (await prisma.student.findMany({ where: { id: { in: ids } }, select: kidRow })).map(parentsOf)
  const rows = await prisma.guardianAccess.findMany({ where: { noPickup: true, guardianId: { in: [...new Set(kids.flatMap((k) => k.guardianIds))] } }, select: { guardianId: true, studentId: true } })
  if (!rows.length) return new Map()
  const marked = new Map((await prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: kidRow })).map((s) => [s.id, parentsOf(s)]))
  return blockedOf(kids, rows.flatMap((r) => { const kid = marked.get(r.studentId); return kid ? [{ guardianId: r.guardianId, kid }] : [] }))
}

/** Children this signed-in parent must not collect. */
export async function blockedForUser(userId: string, studentIds: string[]): Promise<Set<string>> {
  const g = await prisma.guardian.findUnique({ where: { userId }, select: { id: true } })
  if (!g) return new Set()
  const all = await pickupBlocked(studentIds)
  return new Set(studentIds.filter((id) => all.get(id)?.has(g.id)))
}

/** The manager marks (or clears) one parent: this child and the brothers / sisters at once. Kept in the change log; nobody is told. */
export async function setPickupBlock(staffId: string, v: { studentId: string; guardianId: string; on: boolean; reason: string }) {
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: v.guardianId } } }, select: kidRow })
  const me = kids.find((k) => k.id === v.studentId)
  if (!me) return null
  const mine = kids.filter((k) => sameFamily(parentsOf(me), parentsOf(k), v.guardianId)), others = kids.filter((k) => !mine.includes(k))
  const reason = v.reason.trim().slice(0, 300)
  await prisma.$transaction(async (tx) => {
    for (const k of mine) {
      const key = { guardianId_studentId: { guardianId: v.guardianId, studentId: k.id } }
      if (v.on) await tx.guardianAccess.upsert({ where: key, create: { guardianId: v.guardianId, studentId: k.id, noPickup: true, reason, setById: staffId }, update: { noPickup: true, reason, setById: staffId } })
      else await tx.guardianAccess.updateMany({ where: { guardianId: v.guardianId, studentId: k.id }, data: { noPickup: false, setById: staffId } })
    }
    await tx.auditLog.create({ data: { userId: staffId, action: 'UPDATE', entityType: 'GuardianAccess', entityId: `${v.guardianId}:${v.studentId}`, changes: { noPickup: v.on, reason, children: mine.map((k) => k.id) } } })
  })
  return { children: mine.map((k) => k.firstName), others: others.map((k) => `${k.firstName} ${k.lastName}`.trim()) }
}
