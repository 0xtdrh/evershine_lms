/** POST /api/passkeys/options — passkey (schools part ب piece 3): the one-time request the phone answers to ADD this device (families only). */
import { requireSession } from '@/lib/academic/api-helpers'
import { successResponse } from '@/lib/api-response'
import { addOptions } from '@/lib/security/passkey'
import { passkeyFail } from '@/lib/security/passkey-http'

export async function POST(request: Request) {
  const { session, error } = await requireSession()
  if (error) return error
  const u = session!.user as { id: string; role: string; email?: string | null; name?: string | null }
  try {
    return successResponse(await addOptions({ id: u.id, role: String(u.role), email: u.email ?? u.id, name: u.name }, request))
  } catch (err) { return passkeyFail(err) }
}
