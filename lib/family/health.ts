/** S2664 (owner 25/12): the family writes / edits the child's allergy or health condition. Server only. */
import { prisma } from '@/lib/prisma'
import { familyOf, type guardianOfUser } from '@/lib/accounts/engine'

type Guardian = NonNullable<Awaited<ReturnType<typeof guardianOfUser>>>

/** The child in this family, or why not (a parent whose requests the branch switched off does not change the file). */
async function childOf(g: Guardian, person: string) {
  const p = (await familyOf(g.id)).find((x) => x.key === person || (person.startsWith('m:') && x.memberId === person.slice(2)))
  if (!p) return 'NOT_FOUND' as const
  if (p.studentId) {
    const a = await prisma.guardianAccess.findUnique({ where: { guardianId_studentId: { guardianId: g.id, studentId: p.studentId } }, select: { requests: true } })
    if (a?.requests === false) return 'NOT_ALLOWED' as const
  }
  return p
}

export async function healthOf(g: Guardian, person: string) {
  const p = await childOf(g, person)
  if (typeof p === 'string') return p
  const note = p.studentId
    ? (await prisma.student.findUnique({ where: { id: p.studentId }, select: { medicalNotes: true } }))?.medicalNotes
    : (await prisma.familyMember.findUnique({ where: { id: p.memberId! }, select: { health: true } }))?.health
  return { note: note?.trim() || null }
}

export async function saveHealth(g: Guardian, person: string, note: string | null) {
  const p = await childOf(g, person)
  if (typeof p === 'string') return p
  if (p.studentId) await prisma.student.update({ where: { id: p.studentId }, data: { medicalNotes: note } })
  else await prisma.familyMember.update({ where: { id: p.memberId! }, data: { health: note } })
  return { note }
}
