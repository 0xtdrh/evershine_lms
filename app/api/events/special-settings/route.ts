/** Birthday packages, the Google review link, second date, volunteers, the evening message, the weather limits. events:update reads, events:approve changes. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { saveSpecialSettings, specialSettings } from '@/lib/events/special-settings'

export async function GET(_: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await specialSettings()) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await saveSpecialSettings(await req.json().catch(() => null), user!.id), 'Saved') } catch (e) { return fail(e) }
}
