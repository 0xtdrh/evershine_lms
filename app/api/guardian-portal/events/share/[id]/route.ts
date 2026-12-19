/** S1273 + S1277: the family's own invitation to an event (its code, its link, the facts for the card). Booked families and ambassadors. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { familyKit } from '@/lib/events/marketing'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await familyKit(guardianId!, (await params).id)) } catch (e) { return fail(e) }
}
