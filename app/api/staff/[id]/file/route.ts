/** S310 staff file: GET = file + papers + alerts, PUT = save (account_management:update, inside your places). */
import { errors, successResponse } from '@/lib/api-response'
import { saveStaffFile, staffFile } from '@/lib/staff/hr-engine'
import { staffFileSchema } from '@/lib/staff/hr-rules'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    return successResponse(await staffFile(g.user!, (await params).id))
  } catch (e) {
    return staffFail(e)
  }
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const p = staffFileSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await saveStaffFile(g.user!, (await params).id, p.data))
  } catch (e) {
    return staffFail(e)
  }
}
