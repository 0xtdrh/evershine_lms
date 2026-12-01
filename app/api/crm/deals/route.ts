/** 6-5: GET — open deals of schools / companies by the manager's stages + the expected income (crm:read). ?owner=me&status= */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { listDeals } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  const p = req.nextUrl.searchParams
  try { return successResponse(await listDeals(user!, { owner: p.get('owner') ?? undefined, status: p.get('status') ?? undefined })) } catch (e) { return fail(e) }
}
