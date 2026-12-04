/** Step 4 (owner 4/12): GET ?level=HIGH|WATCH|LOW — «who may leave» in the person's places (office + managers). */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { churnList } from '@/lib/churn/engine'

const OFFICE = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY']

export async function GET(req: NextRequest) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!OFFICE.includes(s.user.role as string) || !checkPermission(s.user.role as never, 'students', 'read')) return errors.forbidden()
  const lv = req.nextUrl.searchParams.get('level')
  try {
    return successResponse(await churnList(s.user, lv === 'HIGH' || lv === 'WATCH' || lv === 'LOW' ? lv : undefined))
  } catch (e) {
    console.error('[CHURN]', e)
    return errors.internal()
  }
}
