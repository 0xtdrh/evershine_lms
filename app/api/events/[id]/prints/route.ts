/** S1275: name tags, station signs, hand-over cards and the certificates of an event. events:update (children's names + the parents' mobiles) */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { printsOf } from '@/lib/events/prints'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await printsOf(user!, (await params).id)) } catch (e) { return fail(e) }
}
