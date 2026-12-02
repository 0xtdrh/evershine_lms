/** 6-7-ب: GET ?status= — the families' answers + the report (guarantee:read, places-limited). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { guaranteeList } from '@/lib/guarantee/engine'
import { fail, staff } from '@/lib/guarantee/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await guaranteeList(user!, req.nextUrl.searchParams.get('status'))) } catch (e) { return fail(e) }
}
