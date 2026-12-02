/** S142: counters of one answer — { what: view | yes | no | deflect } (any signed-in person). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { countArticle } from '@/lib/support/engine'
import { fail, signedIn } from '@/lib/support/http'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await signedIn()
  if (error) return error
  const parsed = z.object({ what: z.enum(['view', 'yes', 'no', 'deflect']) }).safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { await countArticle((await params).id, parsed.data.what!); return successResponse({ ok: true }) } catch (e) { return fail(e) }
}
