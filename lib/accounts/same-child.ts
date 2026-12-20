/**
 * S1391 (owner 20/12): in one family the same first name = the same child, also when the birth date was typed another way.
 * The date in the file stays; the office gets one task to check it. Pure rule first (tests/same-child.test.ts), then the task.
 */
import { normName } from '@/lib/students/duplicates'

interface Known { firstName: string; dob: string | null; isSelf?: boolean }

/** `doubt` = the same name with another birth date. The parent himself (a self account) is never taken for his child. */
export function sameChild<T extends Known>(family: T[], child: { firstName: string; dob: string }): { person: T; doubt: boolean } | null {
  const name = normName(child.firstName)
  if (!name) return null
  const named = family.filter((p) => normName(p.firstName) === name)
  const exact = named.find((p) => p.dob === child.dob)
  if (exact) return { person: exact, doubt: false }
  const kids = named.filter((p) => !p.isSelf)
  // two children with one name: the date is what tells them apart, so this is a third one
  return kids.length === 1 ? { person: kids[0], doubt: true } : null
}

/** One task for the place's front desk: which birth date is right? One open question per child, once per typed date; never stops the booking. */
export async function askBirthDate(guardianId: string, person: { memberId: string | null; studentId: string | null; firstName: string; dob: string | null }, typed: string, campusId: string | null) {
  try {
    const { prisma } = await import('@/lib/prisma')
    const key = `CHILD_DOB:${person.studentId ?? person.memberId}:`
    const sourceKey = `${key}${typed}`
    if (await prisma.workTask.findFirst({ where: { OR: [{ sourceKey }, { sourceKey: { startsWith: key }, status: { not: 'DONE' } }] }, select: { id: true } })) return
    const phone = (await prisma.guardian.findUnique({ where: { id: guardianId }, select: { phoneNumber: true } }))?.phoneNumber ?? ''
    const place = campusId ?? (person.studentId ? (await prisma.student.findUnique({ where: { id: person.studentId }, select: { campusId: true } }))?.campusId ?? null : null)
    const owner = (await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } }))?.id
    if (!owner) return
    const { assignee } = await import('@/lib/events/template-engine')
    const { cairoToday } = await import('@/lib/dates/cairo')
    const show = (d: string | null) => (d ? d.split('-').reverse().join('/') : 'مش مكتوب')
    await prisma.workTask.create({ data: {
      title: `راجع تاريخ ميلاد ${person.firstName}`.slice(0, 200), notes: `العيلة (${phone}) كتبت ${show(typed)} في الحجز الجديد، والملف فيه ${show(person.dob)}. اسألهم وصحّح الملف لو غلط.`,
      assigneeId: await assignee('SECRETARY', place, owner), createdById: owner, dueDate: cairoToday(), sourceKey, campusId: place,
      href: person.studentId ? `/dashboard/students/${person.studentId}` : `/dashboard/family-accounts?q=${encodeURIComponent(phone)}`,
    } })
  } catch (err) { console.warn('[CHILD_DOB]', err) }
}
