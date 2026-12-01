/** 6-5: GET ?risk=1 — families learning now with their health (attendance, late money, complaints, ratings, renewal answer). crm:read. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { familiesHealth } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await familiesHealth(user!, req.nextUrl.searchParams.get('risk') === '1')) } catch (e) { return fail(e) }
}
