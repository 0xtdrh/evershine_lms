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
import { forgetCached } from '@/lib/cache/ttl'
import { worker } from '@/lib/work/http'
import { auth } from '@/lib/auth'
import { PORTAL_ROLES } from '@/lib/places/rules'

export const dynamic = 'force-dynamic'

// each screen: ANY of these permissions opens its numbers
const NEEDS: Record<Exclude<Screen, 'tasks'>, [string, string] | [string, string][]> = {
  students: ['students', 'read'], groups: ['class_sections', 'read'], collection: ['fees', 'read'],
  // batch 3: the same permission as each list
  attendance: ['attendance', 'read'], invoices: ['fees', 'read'], waiting: ['waiting_list', 'read'], crm: ['crm', 'read'], complaints: ['complaints', 'read'],
  // 3-ج (5/12)
  renewals: ['renewals', 'read'], wallet: ['wallet', 'read'], refunds: ['refunds', 'read'], expenses: ['expenses', 'read'],
  treasury: ['treasury', 'read'], staff: ['users', 'read'], leaves: ['leaves', 'approve'],
  announcements: [['announcements', 'create'], ['announcements', 'approve']], sessionReports: ['session_reports', 'read'],
  levelResults: ['grading_engine', 'read'],
  partners: ['partners', 'read'], // S1126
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
    const need = NEEDS[screen]
    const any = (Array.isArray(need[0]) ? need : [need]) as [string, string][]
    // an instructor sees the results of their own groups (the level-results API's rule)
    const ok = (screen === 'levelResults' && s.user.role === 'TEACHER') || any.some(([res, act]) => checkPermission(s.user.role as never, res as never, act as never))
    if (!ok) return errors.forbidden()
    user = { id: s.user.id as string, role: s.user.role as string }
  }
  try {
    // the page filter wins, else the header place picker (same as every list)
    const campusId = req.nextUrl.searchParams.get('campusId') || (await cookies()).get('tn_place')?.value || null
    // S861 (12/12): ?fresh=1 after a change on the screen → skip the 2-minute copy of THIS person's numbers
    if (req.nextUrl.searchParams.get('fresh') === '1') forgetCached(`screen-numbers:${user.id}:${screen}:`, true)
    return successResponse(await screenNumbers(user, screen, campusId))
  } catch (e) {
    console.error('[SCREEN-NUMBERS]', e)
    return errors.internal()
  }
}
