/** The company's event marketing settings: posting tasks, «few seats», the strip, messages a week, a friend's discount, each moment on / off. events:update reads, events:approve changes */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { marketingSettings, saveMarketingSettings } from '@/lib/events/marketing'

export async function GET() {
  const { error } = await staff('update')
  if (error) return error
  try { return successResponse(await marketingSettings()) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await saveMarketingSettings(await req.json().catch(() => null), user!.id), 'Saved') } catch (e) { return fail(e) }
}
