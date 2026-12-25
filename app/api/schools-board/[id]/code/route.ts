/** S1745: the school's own code, made from the board (discounts:create — the same rules as the codes page). */
import { NextRequest } from 'next/server'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, errors } from '@/lib/api-response'
import { fail, staff } from '@/lib/crm/http'
import { schoolCode } from '@/lib/schools/board'

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  if (!checkPermission(user!.role as never, 'discounts', 'create')) return errors.forbidden()
  try { return createdResponse(await schoolCode(user!, (await params).id, await req.json().catch(() => null))) } catch (e) { return fail(e) }
}
