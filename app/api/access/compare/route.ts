/** GET /api/access/compare?a=&b= — two roles / titles / people, differences only (Super Admin only). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { compare, parseSubject } from '@/lib/access/engine'
import { accessFail, superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const a = parseSubject(req.nextUrl.searchParams.get('a')), b = parseSubject(req.nextUrl.searchParams.get('b'))
  if (!a || !b) return errors.badRequest('a and b = ROLE:<role> | TITLE:<id> | USER:<id>')
  try {
    return successResponse(await compare(a, b))
  } catch (e) {
    return accessFail(e)
  }
}
