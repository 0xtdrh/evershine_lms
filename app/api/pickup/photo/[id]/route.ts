/** GET /api/pickup/photo/[id] — S638: the photo of someone who may collect a child. The child's family, or staff with attendance:read who see the child. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = await prisma.pickupPerson.findUnique({ where: { id }, select: { studentId: true, photo: true, photoMime: true, active: true } })
  if (!p?.photo || !p.photoMime || !p.active) return errors.notFound('Photo')
  const role = normalizeRole(session.user.role)
  const ok = role === 'PARENT' || role === 'GUARDIAN'
    ? await assertGuardianAccessToStudent(session.user.id, p.studentId)
    : !!role && role !== 'STUDENT' && checkPermission(role, 'attendance', 'read') && (await canSeeStudent({ id: session.user.id, role }, p.studentId))
  if (!ok) return errors.notFound('Photo')
  return new Response(new Uint8Array(p.photo), { headers: { 'Content-Type': p.photoMime, 'Cache-Control': 'private, max-age=300', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } })
}
