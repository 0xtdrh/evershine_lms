/** S1287: GET ?campusId=&levelId= — places, levels, instructors of the place, groups of the level (for the booking form). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { formOptions } from '@/lib/trials/engine'
import { fail, who } from '@/lib/trials/http'

export async function GET(req: NextRequest) {
  const { error, user } = await who('create')
  if (error) return error
  const sp = req.nextUrl.searchParams
  try { return successResponse(await formOptions(user!, sp.get('campusId'), sp.get('levelId'))) } catch (e) { return fail(e) }
}
