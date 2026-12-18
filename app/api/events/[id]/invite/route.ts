/** «Tell the families» about a published event (once): children whose age and place fit. events:update */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { inviteFamilies } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

export async function POST(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await inviteFamilies(user!, (await params).id), 'Sent') } catch (e) { return fail(e) }
}
