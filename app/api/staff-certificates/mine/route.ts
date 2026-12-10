/** Owner 11/12: an instructor's own certificates (+ the proof link and the LinkedIn link, S712). */
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { myStaffCertificates } from '@/lib/certificates/staff-certs'
import { verifyUrl } from '@/lib/certificates/rules'
import { siteBase } from '@/lib/certificates/engine'
import { linkedInAddUrl } from '@/lib/certificates/linkedin'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const rows = await myStaffCertificates(session!.user.id as string)
  return successResponse(rows.map((r) => {
    const proof = r.status === 'VALID' ? verifyUrl(siteBase(), r.certificateNumber, r.verifyCode) : null
    return {
      id: r.id, number: r.certificateNumber, kind: r.kind, title: r.title, issuedOn: r.issuedOn, validUntil: r.validUntil, status: r.status, name: r.name,
      proofUrl: proof, linkedIn: proof ? linkedInAddUrl({ title: r.title, number: r.certificateNumber, issuedDate: r.issuedOn, proofUrl: proof }) : null,
    }
  }))
}
