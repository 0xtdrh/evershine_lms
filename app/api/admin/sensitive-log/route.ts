/**
 * Step 8 / S339: GET «who saw what» — Super Admin only. ?viewerId&studentId&kind&from&to&page
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { sensitiveLog } from '@/lib/sensitive/engine'

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (session.user.role !== 'SUPER_ADMIN') return errors.forbidden()
  const sp = req.nextUrl.searchParams
  const pick = (k: string) => sp.get(k)?.trim().slice(0, 40) || null
  return successResponse(await sensitiveLog({ viewerId: pick('viewerId'), studentId: pick('studentId'), kind: pick('kind'), from: pick('from'), to: pick('to'), page: Number(sp.get('page')) || 1 }))
}
