/** GET /api/guardian-portal/calendar-link — the family's private calendar link (fix batch 22/12, S641). Parents only. */
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { signingSecret } from '@/lib/security/secret'
import { calendarToken } from '@/lib/calendar/ics'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()
  const g = await prisma.guardian.findUnique({ where: { userId: session.user.id }, select: { id: true } })
  if (!g) return errors.notFound('Guardian')
  const origin = new URL(request.url).origin
  const path = `/api/public/calendar/${calendarToken(g.id, signingSecret())}.ics`
  return successResponse({ https: `${origin}${path}`, webcal: `${origin.replace(/^https?:/, 'webcal:')}${path}` })
}
