/**
 * Item 6 batch 6-8: «complete your child's file» — after a fast registration, the parent adds what was skipped (school,
 * experience) from the home page; it never blocks registration. Sensitive data (health, photos) is NOT asked here
 * (owner: deferred until the child-data protection batch).
 * S1008 (owner 15/12): + the child's full name in English (for certificates).
 */
import { prisma } from '@/lib/prisma'
import { cleanEnglishName } from '@/lib/people/english-name'

export async function profileGaps(guardianId: string) {
  const { familyOf } = await import('@/lib/accounts/engine')
  const people = await familyOf(guardianId)
  const students = await prisma.student.findMany({ where: { id: { in: people.map((p) => p.studentId).filter((x): x is string => !!x) } }, select: { id: true, schoolName: true, schoolId: true, priorProgrammingExperience: true, fullNameEn: true } })
  const members = await prisma.familyMember.findMany({ where: { id: { in: people.map((p) => p.memberId).filter((x): x is string => !!x) } }, select: { id: true, nameEn: true } })
  const out = []
  for (const p of people) {
    if (p.isSelf) continue
    const s = p.studentId ? students.find((x) => x.id === p.studentId) : null
    const school = s ? s.schoolName || (s.schoolId ? 'x' : null) : p.school
    const experience = s ? s.priorProgrammingExperience : p.experience
    const nameEn = s ? s.fullNameEn : members.find((m) => m.id === p.memberId)?.nameEn
    const missing = [...(!nameEn ? ['nameEn'] : []), ...(!school ? ['school'] : []), ...(!experience ? ['experience'] : [])]
    if (missing.length) out.push({ person: p.key, firstName: p.firstName, missing })
  }
  return out
}

export async function fillGaps(guardianId: string, person: string, v: { school?: string | null; experience?: string | null; nameEn?: string | null }) {
  const { familyOf } = await import('@/lib/accounts/engine')
  const p = (await familyOf(guardianId)).find((x) => x.key === person)
  if (!p) throw new Error('NOT_FOUND')
  const school = v.school?.trim().slice(0, 120) || null
  const experience = v.experience?.trim().slice(0, 300) || null
  let nameEn: string | null = null
  if (v.nameEn?.trim()) {
    const n = cleanEnglishName(v.nameEn)
    if (!n.ok || !n.value) throw new Error(`BAD:${n.message}`)
    nameEn = n.value
  }
  if (p.memberId) await prisma.familyMember.update({ where: { id: p.memberId }, data: { ...(school ? { school } : {}), ...(experience ? { experience } : {}), ...(nameEn ? { nameEn } : {}) } })
  if (p.studentId) await prisma.student.update({ where: { id: p.studentId }, data: { ...(school ? { schoolName: school } : {}), ...(experience ? { priorProgrammingExperience: experience } : {}), ...(nameEn ? { fullNameEn: nameEn } : {}) } })
  return { ok: true }
}
