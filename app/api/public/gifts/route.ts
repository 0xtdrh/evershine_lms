/** 6-7-أ: GET — the gift courses open now for new families (ages, seats left, countdown). No sign-in. */
import { errors, successResponse } from '@/lib/api-response'
import { publicGifts } from '@/lib/recorded/gift-engine'

export async function GET() {
  try { return successResponse(await publicGifts()) } catch { return errors.internal() }
}
