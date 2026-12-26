/** S849: GET the running groups of an instructor who leaves, each with who can take it and why not (account_management:update). */
import { successResponse } from '@/lib/api-response'
import { staffFail, staffGate } from '@/lib/staff/http'
import { staffTarget } from '@/lib/staff/engine'
import { handoverList } from '@/lib/staff/handover'

export const dynamic = 'force-dynamic'
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const { id } = await params
  try { await staffTarget(g.user!, id); return successResponse(await handoverList(id)) } catch (e) { return staffFail(e) }
}
