/**
 * 1-ج temporary times for a period (Ramadan), docs/design-ramadan-schedule.md.
 * GET  /api/schedule-periods — current + coming periods (company + the person's places)
 * POST /api/schedule-periods { name, fromDate, toDate, campusId? (empty = company), noticeDays? }
 */
import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { createPeriod, listPeriods } from '@/lib/periods/engine'
import { periodSchema } from '@/lib/periods/rules'
import { periodFailure, periodsGate } from '@/lib/periods/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const g = await periodsGate('read')
  if (g.error) return g.error
  try { return successResponse(await listPeriods(g.user)) } catch (e) { return periodFailure(e) }
}

export async function POST(req: NextRequest) {
  const g = await periodsGate('create')
  if (g.error) return g.error
  const parsed = periodSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return createdResponse(await createPeriod(g.user, parsed.data)) } catch (e) { return periodFailure(e) }
}
