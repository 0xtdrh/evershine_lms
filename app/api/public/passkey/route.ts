/**
 * POST /api/public/passkey — passkey (schools part ب piece 3): the one-time sign-in request the phone signs with the
 * fingerprint / face. No account is named (the phone shows its saved accounts). Rate-limited per address.
 * The answer is then sent to NextAuth (`signIn('passkey', { challengeId, response })`).
 */
import { errors, successResponse } from '@/lib/api-response'
import { clientIp } from '@/lib/login-throttle'
import { rateLimit } from '@/lib/rate-limit-db'
import { signInOptions } from '@/lib/security/passkey'
import { passkeyFail } from '@/lib/security/passkey-http'

export async function POST(request: Request) {
  const rl = await rateLimit(`passkey:${clientIp(request)}`, 20, 10 * 60_000)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  try { return successResponse(await signInOptions(request)) } catch (err) { return passkeyFail(err) }
}
