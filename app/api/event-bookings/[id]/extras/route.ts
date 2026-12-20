/** A booking's signed trip permission (on paper) and the state of its tools box. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { staffExtras } from '@/lib/events/booking-extras'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await staffExtras(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
