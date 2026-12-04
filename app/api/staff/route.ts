/** GET /api/staff?q&role&titleId&campusId&status — staff overhaul أ (owner 4/12): every staff member in one list (users:read, own places). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { staffList } from '@/lib/staff/engine'
import { filtersSchema } from '@/lib/staff/rules'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const g = await staffGate('read')
  if (g.err) return g.err
  const p = filtersSchema.safeParse(Object.fromEntries(req.nextUrl.searchParams))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await staffList(g.user!, p.data))
  } catch (e) {
    return staffFail(e)
  }
}
