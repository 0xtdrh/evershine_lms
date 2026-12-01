/** 6-1-ب: GET — the registration page sentences + hold hours (public; edited from Quick registration → Settings). */
import { successResponse, errors } from '@/lib/api-response'
import { registerSettings } from '@/lib/register/engine'

export async function GET() {
  try { return successResponse(await registerSettings()) } catch { return errors.internal() }
}
