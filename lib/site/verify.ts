/**
 * Certificate check: what anyone may see about a certificate number. Server only.
 * 9-ب (10/12): the number alone = state only (valid / revoked / replaced); number + the secret code from the QR = the
 * holder's full name and the details (owner: full name). The revoke reason never leaves the server.
 */

import { checkPublic } from '@/lib/certificates/engine'
import type { PublicView } from '@/lib/certificates/rules'

export type CertificateCheck = PublicView

export async function checkCertificate(number: string, code?: string | null): Promise<CertificateCheck | null> {
  return checkPublic(number, code)
}
