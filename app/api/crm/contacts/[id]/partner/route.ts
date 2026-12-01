/** 6-5: POST — the school / company becomes a partner in the partners system (crm:update + partners:create). */
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { makePartner } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  if (!checkPermission(user!.role as never, 'partners', 'create')) return errors.forbidden('Making a partner needs the partners permission · عمل شريك محتاج صلاحية الشركاء')
  try { return successResponse(await makePartner(user!, (await params).id)) } catch (e) { return fail(e) }
}
