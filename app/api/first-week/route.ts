/**
 * Owner 5/12: GET — new families of the last 30 days (welcome / «how was it?» / summary) + numbers (guarantee:read, places-limited)
 * PUT — the first-week settings (guarantee:update).
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/guarantee/http'
import { loadPlaces } from '@/lib/places/server'
import { firstWeekList, firstWeekSettings, saveFirstWeekSettings } from '@/lib/first-week/engine'
import { firstWeekSettingsSchema } from '@/lib/first-week/rules'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try {
    const p = await loadPlaces(user!)
    return successResponse({ settings: await firstWeekSettings(), ...(await firstWeekList(p.all ? null : p.campusIds)) })
  } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const body = firstWeekSettingsSchema.partial().safeParse(await req.json())
    if (!body.success) return errors.validation(body.error as never)
    return successResponse(await saveFirstWeekSettings(user!.id, body.data))
  } catch (e) { return fail(e) }
}
