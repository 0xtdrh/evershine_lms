/**
 * GET /api/cards/photo/[id] — 9/12 S631: a card photo the family sent (kept in our database). Who may see it: staff who
 * see the student, the child's parent / guardian, the student. Never public (the card check page shows photos to staff only).
 */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  const r = await prisma.studentPhotoRequest.findUnique({ where: { id }, select: { studentId: true, data: true, mime: true, status: true } })
  if (!r) return errors.notFound('Photo')
  const role = session.user.role
  let ok = false
  if (role === 'STUDENT') ok = !!(await prisma.student.findFirst({ where: { id: r.studentId, userId: session.user.id }, select: { id: true } }))
  else if (role === 'PARENT' || role === 'GUARDIAN') ok = await (await import('@/lib/academic/guardian')).assertGuardianAccessToStudent(session.user.id, r.studentId)
  else ok = await (await import('@/lib/places/server')).canSeeStudent({ id: session.user.id, role }, r.studentId)
  if (!ok) return errors.notFound('Photo')
  return new Response(Buffer.from(r.data), { headers: { 'Content-Type': r.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } })
}
