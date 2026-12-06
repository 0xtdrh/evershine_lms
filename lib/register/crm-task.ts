/**
 * Registration: one way to give the team a «call this family» task — the family's CRM file (made or updated by mobile) +
 * a task for the file's owner, due inside the CRM working hours. Used by د5 (hard registration) and د6 (help me choose).
 * Never throws: a missing task must never break what the family is doing.
 */
import { prisma } from '@/lib/prisma'

export type FamilyTask = { refType: string; refId: string; note: string; title: string; workingHours: number }

export async function familyCallTask(guardianId: string, t: FamilyTask): Promise<string | null> {
  try {
    const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { firstName: true, lastName: true, phoneNumber: true } })
    const { touchContact, crmSettings } = await import('@/lib/crm/engine')
    const cid = await touchContact({ kind: 'FAMILY', name: g ? `${g.firstName} ${g.lastName}` : null, phone: g?.phoneNumber ?? null, guardianId, source: 'REGISTER', event: { kind: 'NOTE', refType: t.refType, refId: t.refId, note: t.note } })
    if (!cid) return null
    const owner = (await prisma.crmContact.findUnique({ where: { id: cid }, select: { ownerId: true } }))?.ownerId ?? null
    const { addWorkingHours } = await import('@/lib/crm/journey')
    const dueAt = addWorkingHours(new Date(), t.workingHours, (await crmSettings()).workHours)
    const task = await prisma.crmTask.create({ data: { contactId: cid, assignedToId: owner, title: t.title.slice(0, 200), dueAt } })
    return task.id
  } catch (e) {
    console.warn('[REGISTER_TASK]', t.refType, e)
    return null
  }
}
