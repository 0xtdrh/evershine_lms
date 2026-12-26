/**
 * S2665 (owner 25/12): why a child stopped — staff only.
 * GET · PUT { kind, note } write it (managers + front desk; «passed away» by the front desk waits for a manager) ·
 * POST { yes } a manager confirms / «not true, put everything back» · DELETE take it off (not «passed away»).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { canSeeStudent } from '@/lib/places/server'
import { isStopManager, mayRecordStop, STOP_KINDS } from '@/lib/students/stop-rules'
import { clearStop, decideStop, recordStop, StopError, stopOf } from '@/lib/students/stop'

type P = { params: Promise<{ id: string }> }

async function guard(params: P['params'], who: (role: string) => boolean) {
  const { session, error } = await requireSession()
  if (error || !session) return { err: error! }
  const { id } = await params
  if (!who(session.user.role)) return { err: errors.forbidden('Only the manager does this · المدير بس اللي يعمل ده') }
  if (!(await canSeeStudent(session.user, id))) return { err: errors.forbidden() }
  return { id, user: { id: session.user.id, role: session.user.role as string } }
}
const run = async (work: () => Promise<unknown>) => {
  try { return successResponse((await work()) ?? null) } catch (e) {
    if (e instanceof StopError) return errorResponse(e.code, e.message, e.status)
    throw e
  }
}

export async function GET(_r: NextRequest, { params }: P) {
  const g = await guard(params, (r) => mayRecordStop(r) || ['ACCOUNTANT', 'MARKETING', 'TEACHER'].includes(r))
  if (g.err) return g.err
  const s = await stopOf(g.id)
  // the others only need to know: do not contact the family
  return successResponse(s && !mayRecordStop(g.user.role) ? { kind: s.kind, state: s.state, note: null, createdAt: s.createdAt, by: null } : s)
}

export async function PUT(req: NextRequest, { params }: P) {
  const g = await guard(params, mayRecordStop)
  if (g.err) return g.err
  const p = z.object({ kind: z.enum(STOP_KINDS), note: z.string().trim().max(300).nullish() }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return run(() => recordStop(g.user, g.id, p.data as Parameters<typeof recordStop>[2]))
}

export async function POST(req: NextRequest, { params }: P) {
  const g = await guard(params, isStopManager)
  if (g.err) return g.err
  const p = z.object({ yes: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return run(() => decideStop(g.user, g.id, p.data.yes))
}

export async function DELETE(_r: NextRequest, { params }: P) {
  const g = await guard(params, mayRecordStop)
  if (g.err) return g.err
  return run(() => clearStop(g.user, g.id))
}
