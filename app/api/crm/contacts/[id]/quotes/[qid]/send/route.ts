/** 6-5: POST — a link for the customer + a ready WhatsApp message (crm:update). A new link stops the old one. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publicOrigin } from '@/lib/http/origin'
import { sendQuote } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string; qid: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const { id, qid } = await params
  try { return successResponse(await sendQuote(user!, id, qid, publicOrigin(req.headers, req.nextUrl.origin, process.env))) } catch (e) { return fail(e) }
}
