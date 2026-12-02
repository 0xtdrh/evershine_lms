/** 6-7-ب: GET — «How was the first session?» questions for the family · POST — the answer (once per child). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { answer, familyQuestions } from '@/lib/guarantee/engine'
import { ANSWERS, CHANGE_WISHES } from '@/lib/guarantee/rules'
import { fail } from '@/lib/guarantee/http'

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  try { return successResponse(await familyQuestions(f.guardian.id)) } catch (e) { return fail(e) }
}

const schema = z.object({ studentId: z.string().min(5).max(40), answer: z.enum(ANSWERS), wish: z.enum(CHANGE_WISHES).nullish(), note: z.string().trim().max(1000).nullish(), refundTo: z.enum(['WALLET', 'CASH']).nullish() })

export async function POST(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  try { return successResponse(await answer(f.guardian.id, f.session.user.id as string, schema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
