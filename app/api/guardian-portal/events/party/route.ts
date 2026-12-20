/** The family asks for a robotics birthday (S1193): POST { packId, memberId? | studentId?, date, start, guests, note? }. */
import { NextRequest } from 'next/server'
import { createdResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { askBirthday } from '@/lib/events/private'

export async function POST(req: NextRequest) {
  const { error, user, guardianId } = await family()
  if (error) return error
  try { return createdResponse(await askBirthday(guardianId!, user!.id, await req.json().catch(() => null)), 'Sent') } catch (e) { return fail(e) }
}
