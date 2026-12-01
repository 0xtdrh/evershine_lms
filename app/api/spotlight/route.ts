/** 6-3 «important now»: GET = the list (spotlight:read) · POST = a new one (spotlight:create). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { listSpotlights, saveSpotlight } from '@/lib/spotlight/engine'
import { fail, staff } from '@/lib/spotlight/http'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await listSpotlights(user!)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse(await saveSpotlight(user!, null, await req.json())) } catch (e) { return fail(e) }
}
