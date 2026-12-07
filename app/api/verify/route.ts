/**
 * GET /api/verify?id=<card QR or registration number> — OLD public card check (no screen uses it any more; the real
 * check is /card/<code> → /api/card-check).
 *
 * hunt 8/12 (SERIOUS, child data): it used to return the child's name, father's name, PHOTO, gender and branch to
 * anyone, by registration number (TN/YYYY/NNNN — easy to guess in order). Now, like /api/card-check for a stranger,
 * it answers only whether the card is valid. Rate-limited per IP.
 */

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { successResponse, errors } from '@/lib/api-response'
import { MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'

export async function GET(request: NextRequest) {
  const limited = await rateLimit(`verify:ip:${requestIp(request)}`, 60, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const qrId = new URL(request.url).searchParams.get('id')?.trim()
  if (!qrId || qrId.length < 3 || qrId.length > 80) {
    return errors.validation({ errors: [{ path: ['id'], message: 'QR ID is required' }] } as never)
  }

  const student = await prisma.student.findFirst({
    where: { OR: [{ idCardQRCode: qrId }, { registrationNumber: qrId }], isActive: true },
    select: { enrollmentStatus: true, idCardExpiryDate: true },
  })
  if (!student) return errors.notFound('Card — this QR code is not registered or is invalid')

  const isValid = student.enrollmentStatus === 'ACTIVE' && (!student.idCardExpiryDate || student.idCardExpiryDate > new Date())
  return successResponse({
    verification: { isValid, verifiedAt: new Date().toISOString(), status: isValid ? 'VERIFIED' : 'INVALID' },
  })
}
