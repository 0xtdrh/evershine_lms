/** S1402 / S1403: the passes for sale and the gift tickets switch. GET (events:read) · PUT (events:approve) */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { passSettings, savePassSettings } from '@/lib/events/passes'

export async function GET() {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await passSettings()) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await savePassSettings(await req.json().catch(() => null), user!.id), 'Saved') } catch (e) { return fail(e) }
}
