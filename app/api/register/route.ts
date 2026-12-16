/** 6-1-ب: POST — a signed-in family registers its children, or the branch desk registers a family (new or known by mobile). */
import { NextRequest } from 'next/server'
import { createdResponse, errors } from '@/lib/api-response'
import { registerSchema } from '@/lib/register/rules'
import { register } from '@/lib/register/engine'
import { fail, who } from '@/lib/register/http'

export async function POST(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  const parsed = registerSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const actor = w.who!.kind === 'FAMILY' ? { kind: 'FAMILY' as const, guardianId: w.who!.guardianId } : { kind: 'STAFF' as const, userId: w.who!.userId, role: w.who!.role }
  try { return createdResponse(await register(actor, parsed.data)) } catch (e) { return fail(e) }
}
