/** 9/12 shared check of the family card routes: a parent / guardian of the child with the REQUESTS area open (X13). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { parentMay } from '@/lib/family/access'

export async function familyCardUser(studentId: string | null) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return { error: errors.forbidden() }
  if (!studentId || !(await assertGuardianAccessToStudent(session.user.id, studentId))) return { error: errors.forbidden() }
  if (!(await parentMay(session.user.id, studentId, 'REQUESTS'))) return { error: errors.forbidden('The branch handles this with the other parent · الفرع بيتابع ده مع ولي الأمر التاني') }
  return { userId: session.user.id, studentId }
}
