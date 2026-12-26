/** S2664: GET ?person= — what the family wrote about the child's health · PUT { person, note } — write / change / clear it. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { healthOf, saveHealth } from '@/lib/family/health'
import { healthNote } from '@/lib/validation/health'

const person = z.string().min(3).max(60)
const reply = (r: Awaited<ReturnType<typeof healthOf>>) => (r === 'NOT_FOUND' ? errors.notFound('Child') : r === 'NOT_ALLOWED' ? errors.forbidden('The branch handles this with the other parent · الفرع بيتابع ده مع ولي الأمر التاني') : successResponse(r))

export async function GET(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const p = person.safeParse(req.nextUrl.searchParams.get('person'))
  return p.success ? reply(await healthOf(f.guardian, p.data)) : errors.badRequest('person')
}

export async function PUT(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const p = z.object({ person, note: healthNote }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return reply(await saveHealth(f.guardian, p.data.person, p.data.note || null))
}
