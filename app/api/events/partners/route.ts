/** Batch 4: the events page › Partners: proposals, sign-up links, the team's ranking, the sponsor packages. GET · PUT the packages · POST { action }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { EventsError } from '@/lib/events/engine'
import { savePartnerSettings } from '@/lib/events/partners'
import { decideInvite, decideProposal, desk, makeInvite } from '@/lib/events/partner-desk'

export async function GET() {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await desk(user!)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await savePartnerSettings(await req.json().catch(() => null), user!.id), 'Saved') } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { action?: string; id?: string; accept?: boolean }
    if (b.action === 'INVITE') return successResponse(await makeInvite(user!, b, req.nextUrl.origin))
    if (b.action === 'DECIDE_INVITE') return successResponse(await decideInvite(user!, String(b.id ?? ''), b.accept === true))
    if (b.action === 'DECIDE_PROPOSAL') return successResponse(await decideProposal(user!, String(b.id ?? ''), b))
    throw new EventsError('INVALID', 'Unknown action · إجراء مش معروف')
  } catch (e) { return fail(e) }
}
