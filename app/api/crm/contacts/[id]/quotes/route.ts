/** 6-5: GET — this contact's price offers (crm:read) · POST — a new offer (crm:update). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { quotesOf, saveQuote } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'
import { quoteSchema } from '@/lib/crm/quote-schema'

type P = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: P) {
  const { error } = await staff('read')
  if (error) return error
  try { return successResponse(await quotesOf((await params).id)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return createdResponse({ id: await saveQuote(user!, (await params).id, null, quoteSchema.parse(await req.json()) as never) }) } catch (e) { return fail(e) }
}
