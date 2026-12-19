/** «Help me choose» (S1238): ?goal&age&budget → the 5 best templates. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { chooseTemplates } from '@/lib/events/template-engine'

export async function GET(req: NextRequest) {
  const { error } = await staff('read')
  if (error) return error
  const q = req.nextUrl.searchParams
  const n = (k: string) => (q.get(k) ? Number(q.get(k)) : null)
  try { return successResponse(await chooseTemplates({ goal: (q.get('goal') as never) || null, age: n('age'), budget: n('budget') })) } catch (e) { return fail(e) }
}
