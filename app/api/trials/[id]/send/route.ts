/** S1287: POST — a fresh report link for the family + the WhatsApp message (trial_lessons:update). The desk sends it by hand. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { publicOrigin } from '@/lib/http/origin'
import { sendLink } from '@/lib/trials/engine'
import { fail, who } from '@/lib/trials/http'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const { error, user } = await who('update')
  if (error) return error
  try { return successResponse(await sendLink(user!, id, publicOrigin(req.headers, req.nextUrl.origin, process.env))) } catch (e) { return fail(e) }
}
