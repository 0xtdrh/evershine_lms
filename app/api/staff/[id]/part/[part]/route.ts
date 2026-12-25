/** S2681: one part of an employee page (pay | time | work); id «me» = your own. */
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { PARTS, staffPart, type Part } from '@/lib/staff/sections'
import { staffFail } from '@/lib/staff/http'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string; part: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  const { id, part } = await params
  if (!(PARTS as readonly string[]).includes(part)) return errors.notFound('Page')
  try { return successResponse(await staffPart({ id: s.user.id, role: s.user.role }, id, part as Part)) } catch (e) { return staffFail(e) }
}
