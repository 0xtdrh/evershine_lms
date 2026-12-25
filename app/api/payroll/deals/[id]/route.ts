/** Approve / refuse a pay deal, or give it a last day. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { realDay } from '@/lib/validation/day'
import { failure, gate } from '@/lib/payroll/http'
import { decideDeal, endDeal } from '@/lib/payroll/engine'

const body = z.object({ action: z.enum(['APPROVE', 'REJECT', 'END']), toDate: realDay().optional() })
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const { id } = await params
  try {
    if (v.data.action === 'END') {
      if (!v.data.toDate) return errors.badRequest('Choose the last day · اختار آخر يوم')
      await endDeal(g.user, id, v.data.toDate)
    } else await decideDeal(g.user, id, v.data.action === 'APPROVE')
    return successResponse({ ok: true })
  } catch (e) { return failure(e) }
}
