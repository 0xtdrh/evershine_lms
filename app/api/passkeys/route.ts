/**
 * Passkey (schools part ب piece 3, owner 16/12) — my devices.
 * GET  — the devices that can sign me in with the fingerprint / face.
 * POST { challengeId, response, name? } — the phone's answer to /api/passkeys/options: the device is added.
 */
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, successResponse } from '@/lib/api-response'
import { addDevice, listDevices } from '@/lib/security/passkey'
import { canUsePasskey } from '@/lib/security/passkey-rules'
import { passkeyFail } from '@/lib/security/passkey-http'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const u = session!.user as { id: string; role: string }
  return successResponse({ allowed: canUsePasskey(u.role), devices: canUsePasskey(u.role) ? await listDevices(u.id) : [] })
}

export async function POST(request: Request) {
  const { session, error } = await requireSession()
  if (error) return error
  const u = session!.user as { id: string; role: string }
  try {
    const body = ((await request.json().catch(() => null)) ?? {}) as { challengeId?: unknown; response?: unknown; name?: unknown }
    return createdResponse(await addDevice({ id: u.id, role: String(u.role) }, request, body), 'Fingerprint sign-in is on for this device · الدخول بالبصمة اتفعّل على الجهاز ده')
  } catch (err) { return passkeyFail(err) }
}
