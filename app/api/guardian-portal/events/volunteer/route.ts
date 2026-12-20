/** The family answers «would your child help us?» (S1198): POST { id, yes }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, family } from '@/lib/events/http'
import { z } from 'zod'
import { answerVolunteer } from '@/lib/events/crew'

const body = z.object({ id: z.string().min(1).max(40), yes: z.boolean() })
export async function POST(req: NextRequest) {
  const { error, guardianId } = await family()
  if (error) return error
  try { const v = body.parse(await req.json().catch(() => null)); return successResponse(await answerVolunteer(guardianId!, v.id, v.yes), 'Saved') } catch (e) { return fail(e) }
}
