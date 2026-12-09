/**
 * Step 8: «show the number» — the full parent phones of one child for staff who see them hidden (owner answer 2).
 * ?who=father|mother|student|emergency|all, or ?who=guardian&g=<guardianId> (a parent linked to this child). Every press is logged in «who saw what» (SensitiveView PHONE, which number — never the value).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeStudent } from '@/lib/places/server'
import { logSensitive } from '@/lib/sensitive/engine'
import { phonesHidden } from '@/lib/sensitive/rules'
import type { Role } from '@prisma/client'

const PORTAL = ['PARENT', 'GUARDIAN', 'STUDENT']

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role as string
  if (PORTAL.includes(role) || !checkPermission(role as Role, 'students', 'read')) return errors.forbidden()
  // S491 + S495 (owner 8/12): instructors reach the family through the office, never by number
  if (role === 'TEACHER') return errors.forbidden('Ask the office to follow up · اطلب متابعة من المكتب')
  const { id } = await params
  if (!(await canSeeStudent(session.user as never, id))) return errors.forbidden()
  const who = req.nextUrl.searchParams.get('who') ?? 'all'
  if (who === 'pickup') {
    const p = await prisma.pickupPerson.findFirst({ where: { id: req.nextUrl.searchParams.get('p') ?? '', studentId: id, active: true }, select: { phone: true } }) // a removed person: no number (like the photo)
    if (!p) return errors.notFound('Person')
    if (phonesHidden(role)) await logSensitive(session.user.id, 'PHONE', id, 'pickup person')
    return successResponse({ pickupPhone: p.phone })
  }
  if (who === 'guardian') {
    const gid = req.nextUrl.searchParams.get('g') ?? ''
    const g = await prisma.guardian.findFirst({ where: { id: gid, students: { some: { id } } }, select: { phoneNumber: true, relationship: true } })
    if (!g) return errors.notFound('Guardian')
    if (phonesHidden(role)) await logSensitive(session.user.id, 'PHONE', id, `guardian ${String(g.relationship ?? '').toLowerCase()}`.trim())
    return successResponse({ guardianPhone: g.phoneNumber })
  }
  if (!['father', 'mother', 'student', 'emergency', 'all'].includes(who)) return errors.badRequest('who = father | mother | student | emergency | all')
  const s = await prisma.student.findUnique({ where: { id }, select: { fatherPhoneNumber: true, motherPhoneNumber: true, phoneNumber: true, emergencyContact: true } })
  if (!s) return errors.notFound('Student')
  const out = {
    ...((who === 'father' || who === 'all') && { fatherPhoneNumber: s.fatherPhoneNumber }),
    ...((who === 'mother' || who === 'all') && { motherPhoneNumber: s.motherPhoneNumber }),
    ...((who === 'student' || who === 'all') && role !== 'TEACHER' && { phoneNumber: s.phoneNumber }), // S491 (owner 8/12)
    ...((who === 'emergency' || who === 'all') && { emergencyContact: s.emergencyContact }),
  }
  // people who always see full numbers are not logged (they never press the button)
  if (phonesHidden(role)) await logSensitive(session.user.id, 'PHONE', id, who)
  return successResponse(out)
}
