/**
 * 1-ج: one period.
 * GET    — every running group of its scope: normal times, period times, instructor, clashes, how many still have no times
 * PATCH  { name, fromDate, toDate, noticeDays? } — a new date tells the families again
 * DELETE — cancel: the groups keep their normal times (families already told get «cancelled»)
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { cancelPeriod, periodDetail, updatePeriod } from '@/lib/periods/engine'
import { periodSchema } from '@/lib/periods/rules'
import { periodFailure, periodsGate } from '@/lib/periods/http'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: Ctx) {
  const g = await periodsGate('read')
  if (g.error) return g.error
  try { return successResponse(await periodDetail(g.user, (await params).id)) } catch (e) { return periodFailure(e) }
}

export async function PATCH(req: NextRequest, { params }: Ctx) {
  const g = await periodsGate('update')
  if (g.error) return g.error
  const parsed = periodSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return successResponse(await updatePeriod(g.user, (await params).id, parsed.data)) } catch (e) { return periodFailure(e) }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const g = await periodsGate('delete')
  if (g.error) return g.error
  try { await cancelPeriod(g.user, (await params).id); return successResponse({ cancelled: true }) } catch (e) { return periodFailure(e) }
}
