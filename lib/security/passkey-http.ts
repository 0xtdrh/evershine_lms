/** Passkey routes: one way to answer a PasskeyError (the message is already «EN · AR»). */
import { errorResponse, errors } from '@/lib/api-response'
import { PasskeyError } from './passkey'

export function passkeyFail(err: unknown) {
  if (err instanceof PasskeyError) return errorResponse(err.code, err.message, err.status)
  console.error('[passkey]', err)
  return errors.internal()
}
