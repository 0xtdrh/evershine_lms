/** S142: answers that match what someone is writing in a request (?q=). Empty when the setting is off. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { suggestFor } from '@/lib/support/engine'
import { getSupportSettings } from '@/lib/complaints/engine'
import { fail, signedIn } from '@/lib/support/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const q = (new URL(request.url).searchParams.get('q') ?? '').slice(0, 500)
    if (!(await getSupportSettings()).suggestAnswers) return successResponse([])
    return successResponse(await suggestFor(q, user!.role))
  } catch (e) { return fail(e) }
}
