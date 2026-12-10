import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { canSeeStudent } from '@/lib/places/server'
import { notifyFamilies } from '@/lib/notifications/events'
import { logCertEvent } from '@/lib/certificates/engine'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import type { Role } from '@prisma/client'

const toggleSchema = z.object({ isRevealed: z.boolean() })

/**
 * PATCH /api/certificates/[id]/reveal
 * Sets a single certificate's reveal state directly — used to re-hide a
 * certificate that was revealed too early (e.g. by mistake), in addition to
 * the bulk reveal flow in /api/certificates/reveal.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = session.user.role as Role
  if (!checkPermission(role, 'documents', 'update')) return errors.forbidden()

  const { id } = await params
  const existing = await prisma.certificate.findUnique({ where: { id } })
  if (!existing) return errors.notFound('Certificate')
  if (existing.studentId && !(await canSeeStudent(session.user as never, existing.studentId))) return errors.notFound('Certificate')

  let body: unknown
  try {
    body = await request.json()
  } catch {
    return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never)
  }
  const parsed = toggleSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)

  // 9-ب batch 2: a held certificate (approval / payment) or a revoked one is not revealed by hand
  if (parsed.data.isRevealed && (existing.status !== 'VALID' || existing.holdReason)) return errors.badRequest('This certificate is waiting (approval / payment) or revoked · الشهادة مستنية (موافقة / دفع) أو ملغية')
  const wasRevealed = (await prisma.certificate.findUnique({ where: { id }, select: { isRevealed: true } }))?.isRevealed
  const updated = await prisma.certificate.update({
    where: { id },
    data: parsed.data.isRevealed
      ? { isRevealed: true, revealedAt: new Date(), revealedBy: session.user.id }
      : { isRevealed: false, revealedAt: null, revealedBy: null },
  })

  await logCertEvent(id, parsed.data.isRevealed ? 'REVEAL' : 'HIDE', session.user.id)
  await prisma.auditLog.create({
    data: {
      userId: session.user.id,
      action: 'UPDATE',
      entityType: 'CertificateReveal',
      entityId: id,
      changes: { isRevealed: parsed.data.isRevealed },
    },
  })

  if (parsed.data.isRevealed && !wasRevealed) {
    await notifyFamilies([updated.studentId], 'CERTIFICATE_ISSUED', (s) => ({ title: 'Certificate ready 🎓', titleAr: 'الشهادة جاهزة 🎓', message: `Congratulations ${s.firstName}! Your certificate "${updated.title}" is ready in the portal.`, messageAr: `مبروك يا ${s.firstName}! شهادة «${updated.title}» جاهزة على البوابة.`, relatedId: null }), { includeStudent: true })
  }
  return successResponse(updated)
}
