/** 6-5: GET — ambassadors: the families who brought the most friends (crm:read). */
import { successResponse } from '@/lib/api-response'
import { ambassadors } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET() {
  const { user, error } = await staff('read')
  if (error) return error
  try { return successResponse(await ambassadors(user!)) } catch (e) { return fail(e) }
}
