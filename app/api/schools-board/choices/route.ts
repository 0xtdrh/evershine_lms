/** What a school's page may be linked to: the students' schools, code groups, the last workshops (crm:update). */
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/crm/http'
import { deskChoices } from '@/lib/schools/board'

export async function GET() {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await deskChoices(user!)) } catch (e) { return fail(e) }
}
