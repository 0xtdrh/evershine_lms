/** Batch 4: the events page › Partners: proposals, sign-up links, the team's ranking, the sponsor packages. GET · PUT the packages · POST { action }. */
import { publicOrigin } from '@/lib/http/origin'
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { EventsError } from '@/lib/events/engine'
import { savePartnerSettings } from '@/lib/events/partners'
import { decideInvite, decideProposal, desk, makeInvite, suggestTimes } from '@/lib/events/partner-desk'

/** ?times=<proposalId>&campusId= → S1398 free days and times for a proposal. */
export async function GET(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  const sp = req.nextUrl.searchParams
  try { return successResponse(sp.get('times') ? await suggestTimes(user!, sp.get('times')!, sp.get('campusId')) : await desk(user!)) } catch (e) { return fail(e) }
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
    if (b.action === 'INVITE') return successResponse(await makeInvite(user!, b, publicOrigin(req.headers, req.nextUrl.origin, process.env)))
    if (b.action === 'DECIDE_INVITE') return successResponse(await decideInvite(user!, String(b.id ?? ''), b.accept === true))
    if (b.action === 'DECIDE_PROPOSAL') return successResponse(await decideProposal(user!, String(b.id ?? ''), b))
    throw new EventsError('INVALID', 'Unknown action · إجراء مش معروف')
  } catch (e) { return fail(e) }
}
