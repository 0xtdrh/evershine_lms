/** 6-5: PATCH — change an offer not answered yet (crm:update). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { saveQuote } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'
import { quoteSchema } from '@/lib/crm/quote-schema'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; qid: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const { id, qid } = await params
  try { return successResponse({ id: await saveQuote(user!, id, qid, quoteSchema.parse(await req.json()) as never) }) } catch (e) { return fail(e) }
}
