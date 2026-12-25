/** S2685: the hand-over sheet of somebody who leaves. GET · PATCH { check, on } | { note } | { close: true }. account_management:update. */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { staffFail, staffGate } from '@/lib/staff/http'
import { exitSheet, HAND_CHECKS, saveExit } from '@/lib/staff/exit'

export const dynamic = 'force-dynamic'
type Ctx = { params: Promise<{ id: string }> }
const body = z.object({ check: z.enum(HAND_CHECKS.map((c) => c.key) as [string, ...string[]]).optional(), on: z.boolean().optional(), note: z.string().trim().max(500).optional(), close: z.boolean().optional() })
export async function GET(_req: Request, { params }: Ctx) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try { return successResponse(await exitSheet(g.user!, (await params).id)) } catch (e) { return staffFail(e) }
}
export async function PATCH(req: Request, { params }: Ctx) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await saveExit(g.user!, (await params).id, v.data as never)) } catch (e) { return staffFail(e) }
}
