import { NextRequest, NextResponse } from 'next/server'
import { MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { checkPublic } from '@/lib/certificates/engine'

/**
 * GET /api/verify/[certificateNumber]?c=<secret code>
 *
 * Public: anyone who scans a certificate's QR code or types its number can confirm it is a genuine TechNova certificate.
 * 9-ب (10/12): the number alone answers only valid / revoked / replaced (numbers run in order, so a number must never
 * reveal a child's name); the QR link carries the secret code, and number + code answers the full name and details.
 * The revoke reason never leaves the server.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ certificateNumber: string }> }) {
  const limited = await rateLimit(`verify:ip:${requestIp(req)}`, 20, 10 * MINUTE)
  if (!limited.ok) return NextResponse.json({ success: false, error: 'Too many requests. Please try again later. · طلبات كتير. جرّب كمان شوية.' }, { status: 429 })
  const { certificateNumber } = await params
  const view = await checkPublic(decodeURIComponent(certificateNumber), req.nextUrl.searchParams.get('c'))
  if (!view) {
    return NextResponse.json({ success: false, valid: false, error: 'No certificate found with this number. · مفيش شهادة بالرقم ده.' }, { status: 404 })
  }
  return NextResponse.json({ success: true, valid: view.valid, data: view })
}
