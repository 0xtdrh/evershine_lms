/**
 * Screens batch 1 (S320 / S366 / S372): GET /api/screens/<students|groups|collection|tasks>/numbers?campusId= — the 2–4 key
 * numbers above the list, picked by the person's job title (else role) and limited to their places. Each screen needs the
 * same permission as its list: students:read, class_sections:read, fees:read; tasks = any staff (the work API's rule).
 */
import { NextRequest } from 'next/server'
import { cookies } from 'next/headers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { isScreen, type Screen } from '@/lib/screens/numbers'
import { screenNumbers } from '@/lib/screens/numbers-engine'
import { worker } from '@/lib/work/http'
import { auth } from '@/lib/auth'
import { PORTAL_ROLES } from '@/lib/places/rules'

export const dynamic = 'force-dynamic'

const NEEDS: Record<Exclude<Screen, 'tasks'>, [string, string]> = {
  students: ['students', 'read'], groups: ['class_sections', 'read'], collection: ['fees', 'read'],
  // batch 3: the same permission as each list
  attendance: ['attendance', 'read'], invoices: ['fees', 'read'], waiting: ['students', 'read'], crm: ['crm', 'read'], complaints: ['complaints', 'read'],
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ screen: string }> }) {
  const { screen } = await params
  if (!isScreen(screen)) return errors.notFound('Screen')
  let user: { id: string; role: string }
  if (screen === 'tasks') {
    const w = await worker()
    if (w.error) return w.error
    user = { id: w.user!.id, role: w.user!.role }
  } else {
    const s = await auth()
    if (!s?.user) return errors.unauthorized()
    // staff screens only: families and students never get these numbers
    if (PORTAL_ROLES.includes(s.user.role as string)) return errors.forbidden()
    const [res, act] = NEEDS[screen]
    if (!checkPermission(s.user.role as never, res as never, act as never)) return errors.forbidden()
    user = { id: s.user.id as string, role: s.user.role as string }
  }
  try {
    // the page filter wins, else the header place picker (same as every list)
    const campusId = req.nextUrl.searchParams.get('campusId') || (await cookies()).get('tn_place')?.value || null
    return successResponse(await screenNumbers(user, screen, campusId))
  } catch (e) {
    console.error('[SCREEN-NUMBERS]', e)
    return errors.internal()
  }
}
