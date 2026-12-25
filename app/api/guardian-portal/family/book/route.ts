/**
 * GET  /api/guardian-portal/family/book?person=&slug=&code= — six phases 1-B: what this child can book in this course
 *      (starting level, live online groups, branch groups with details, recorded plans; a code may open / start higher).
 * POST /api/guardian-portal/family/book — book it (AUTO: seat held until the first invoice is paid; STAFF: waits for approval).
 */

import { NextRequest } from 'next/server'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { HOUR, MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { familySession } from '@/lib/accounts/portal'
import { bookSchema } from '@/lib/bookings/rules'
import { book, bookingOptions } from '@/lib/bookings/engine'
import { bookingError } from '@/lib/bookings/http'
import { prisma } from '@/lib/prisma'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

async function guardianRow(id: string) {
  return prisma.guardian.findUnique({ where: { id }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, city: true, partnerId: true } })
}

export async function GET(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const sp = request.nextUrl.searchParams
  // hunt 18/12: trying a code here tells whether it is real → same limit as the public code check (no guessing free codes)
  if (sp.get('code')) {
    const limited = await rateLimit(`code-check:user:${f.session.user.id}`, 20, 10 * MINUTE)
    if (!limited.ok) return errors.rateLimited(limited.resetAt)
  }
  try {
    return successResponse(await bookingOptions((await guardianRow(f.guardian.id))!, sp.get('person') ?? '', sp.get('slug') ?? '', sp.get('code'), sp.get('group')))
  } catch (e) {
    return bookingError(e)
  }
}

async function mayAsk(userId: string, person: unknown) {
  const sid = typeof person === 'string' && person.startsWith('s:') ? person.slice(2) : null
  return !sid || (await import('@/lib/family/access')).parentMay(userId, sid, 'REQUESTS')
}
async function POST_(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const limited = await rateLimit(`booking:${f.session.user.id}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = bookSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  // X13: the branch switched requests off for this parent and this child → the other parent books
  if (!(await mayAsk(f.session.user.id, parsed.data.person))) return errors.forbidden('The branch handles this with the other parent · الفرع بيتابع ده مع ولي الأمر التاني')
  try {
    const out = await book((await guardianRow(f.guardian.id))!, parsed.data)
    // 6-4: the booking moves the family's CRM journey (worked out from the booking itself)
    try { const crm = await import('@/lib/crm/engine'); const c = await crm.contactOfGuardian(f.guardian.id); if (c) await crm.refresh(c) } catch (e) { console.warn('[BOOKING_CRM]', e) }
    return createdResponse(out)
  } catch (e) {
    return bookingError(e)
  }
}
export const POST = withOnce(withMonthLock(POST_), async ({ body }) => {
  const f = await familySession()
  return !f.error && (await mayAsk(f.session.user.id, body?.person))
})
