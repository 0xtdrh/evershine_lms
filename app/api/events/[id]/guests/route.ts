/** S1331: GET = the cards to print (a QR per guest; makes the passports of those who came) · PUT { cost } = what the event cost. */
import { publicOrigin } from '@/lib/http/origin'
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { guestCards, setCost } from '@/lib/events/guest-staff'

type P = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await guestCards(user!, (await params).id, publicOrigin(req.headers, req.nextUrl.origin, process.env))) } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  const body = (await req.json().catch(() => null)) as { cost?: unknown } | null
  try { return successResponse(await setCost(user!, (await params).id, body?.cost ?? null)) } catch (e) { return fail(e) }
}
