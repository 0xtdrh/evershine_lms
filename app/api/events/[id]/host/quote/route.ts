/** S1234: the price offer of a private event of a body: POST makes it (or renews it) and answers with its link for WhatsApp. */
import { publicOrigin } from '@/lib/http/origin'
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { CrmError } from '@/lib/crm/engine'
import { errorResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { quoteHost } from '@/lib/events/partner-desk'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await quoteHost(user!, (await params).id, publicOrigin(req.headers, req.nextUrl.origin, process.env))) } catch (e) {
    return e instanceof CrmError ? errorResponse(e.code, e.message, 409) : fail(e)
  }
}
