/** 6-4 CRM: POST = bring the old website requests into the CRM once (crm:approve). */
import { successResponse } from '@/lib/api-response'
import { importOld } from '@/lib/crm/engine'
import { fail, staff } from '@/lib/crm/http'

export async function POST() {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await importOld(user!.id)) } catch (e) { return fail(e) }
}
