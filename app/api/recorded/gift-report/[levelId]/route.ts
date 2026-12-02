/** 6-7-أ: GET — a gift course's numbers for new families (from accounts / website / finished / booked after). recorded_courses:read. */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { giftReport } from '@/lib/recorded/gift-engine'
import { fail } from '@/lib/guarantee/http'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ levelId: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'recorded_courses', 'read')) return errors.forbidden()
  try { return successResponse(await giftReport((await params).levelId)) } catch (e) { return fail(e) }
}
