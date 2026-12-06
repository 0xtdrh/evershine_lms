/**
 * POST /api/register/help-me { step 1-3, note? } — registration د6 «help me choose»: the signed-in family asks the team to
 * call; a CRM call task is made (once a day per family; the second press answers «we already have it»).
 */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { helpMeSchema } from '@/lib/register/follow'
import { helpMe } from '@/lib/register/follow-engine'
import { fail, who } from '@/lib/register/http'

export async function POST(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  try { return successResponse(await helpMe(w.who!, helpMeSchema.parse(await req.json()))) } catch (e) { return fail(e) }
}
