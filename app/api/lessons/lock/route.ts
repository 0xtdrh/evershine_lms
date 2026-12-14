/**
 * GET /api/lessons/lock(?s=<childId>) — S960 (owner 14/12): are the lessons closed (or closing within 3 days) for an unpaid
 * platform fee? The amount and the invoice only for a viewer who may see the child's money.
 */

import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { portalLessonViewer } from '@/lib/lms/api'
import { lockCard } from '@/lib/fees-extra/lock'
import { parentMay } from '@/lib/family/access'
import { studentMoneyView } from '@/lib/family/student-money'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { v, err } = await portalLessonViewer(request.nextUrl.searchParams.get('s'))
  if (err) return err
  const seesMoney = v!.asParent ? await parentMay(v!.userId, v!.studentId, 'MONEY') : !!(await studentMoneyView(v!.userId))?.invoices
  return successResponse({ lock: await lockCard(v!.studentId, seesMoney) })
}
