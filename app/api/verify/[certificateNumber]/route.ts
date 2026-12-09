import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { HOUR, MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'

/**
 * GET /api/verify/[certificateNumber]
 *
 * Public, unauthenticated endpoint — anyone who scans a certificate's QR
 * code or types in its number can confirm it is a genuine TechNova
 * certificate. WHY no auth: verification only works if a third party
 * (employer, another school) with no TechNova account can check it.
 *
 * Only non-sensitive fields are returned — never phone numbers, addresses,
 * financial data, or any other student PII beyond the display name.
 */
/** «Ahmed M.» */
function maskedName(first: string, last: string) {
  const f = (first ?? '').trim().split(/\s+/)[0] ?? ''
  const l = (last ?? '').trim()
  return `${f}${l ? ` ${l[0]}.` : ''}`.trim()
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ certificateNumber: string }> }
) {
  const limited = await rateLimit(`verify:ip:${requestIp(req)}`, 20, 10 * MINUTE)
  if (!limited.ok) return NextResponse.json({ success: false, error: 'Too many requests. Please try again later.' }, { status: 429 })
  const { certificateNumber } = await params

  const certificate = await prisma.certificate.findUnique({
    where: { certificateNumber },
    select: {
      certificateNumber: true,
      title: true,
      type: true,
      issuedDate: true,
      status: true,
      revokedAt: true,
      revokedReason: true,
      isRevealed: true,
      student: {
        select: { firstName: true, lastName: true, fullNameEn: true },
      },
      subject: {
        select: { name: true },
      },
    },
  })

  if (!certificate) {
    return NextResponse.json(
      { success: false, valid: false, error: 'No certificate found with this number.' },
      { status: 404 }
    )
  }

  return NextResponse.json({
    success: true,
    valid: certificate.status === 'VALID',
    data: {
      certificateNumber: certificate.certificateNumber,
      title: certificate.title,
      type: certificate.type,
      issuedDate: certificate.issuedDate,
      status: certificate.status,
      revokedReason: certificate.status === 'REVOKED' ? certificate.revokedReason : undefined,
      // security review 2 (9/12): numbers run in order (TN-CERT-YYYY-NNNNN) — a full name per number let anyone list the
      // children holding certificates. First name + the family initial is enough to match the paper in your hand.
      studentName: maskedName(certificate.student.firstName, certificate.student.lastName),
      courseName: certificate.subject?.name ?? null,
      // WHY: don't leak that a certificate exists but is still awaiting the
      // reveal ceremony — treat it the same as "found and valid", since the
      // certificate's authenticity is confirmed regardless of ceremony timing.
    },
  })
}
