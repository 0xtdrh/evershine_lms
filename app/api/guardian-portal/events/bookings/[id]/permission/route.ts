/** The parent's yes for a trip booked from the desk or the waiting list: POST { emergency }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { familyPermission } from '@/lib/events/booking-extras'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, guardianId } = await family()
  if (error) return error
  try { return successResponse(await familyPermission(guardianId!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
