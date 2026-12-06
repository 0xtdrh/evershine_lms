/**
 * 1-ج: the period times of groups.
 * PUT    { rows: [{ classSectionId, off, slots: [{ dayOfWeek, time, mode?, roomId? }] }] } → the period page again (with clashes)
 * DELETE ?group=<id> — that group keeps its normal times in this period
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { clearTimes, saveTimes } from '@/lib/periods/engine'
import { groupTimesSchema } from '@/lib/periods/rules'
import { periodFailure, periodsGate } from '@/lib/periods/http'

type Ctx = { params: Promise<{ id: string }> }

export async function PUT(req: NextRequest, { params }: Ctx) {
  const g = await periodsGate('update')
  if (g.error) return g.error
  const parsed = groupTimesSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return successResponse(await saveTimes(g.user, (await params).id, parsed.data.rows)) } catch (e) { return periodFailure(e) }
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const g = await periodsGate('update')
  if (g.error) return g.error
  const group = new URL(req.url).searchParams.get('group')
  if (!group) return errors.badRequest('group is required')
  try { await clearTimes(g.user, (await params).id, group); return successResponse({ cleared: true }) } catch (e) { return periodFailure(e) }
}
