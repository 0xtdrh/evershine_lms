/** S2769: the team's questions. GET ?tab=OPEN|DONE&days · PUT = the settings (lesson_quality:update). */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { askSettings, questionBoard, saveAskSettings } from '@/lib/ask/engine'
import { askSettingsSchema } from '@/lib/ask/rules'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const sp = request.nextUrl.searchParams
  const b = await questionBoard({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, sp.get('tab') === 'DONE' ? 'DONE' : 'OPEN', Number(sp.get('days')) || 30)
  if (!b) return errors.forbidden()
  if (!b.canSet) return successResponse(b)
  const people = await prisma.user.findMany({ where: { isActive: true, role: { in: ['TEACHER', 'ADMIN', 'SUPER_ADMIN', 'BRANCH_MANAGER'] } }, select: { id: true } })
  const names = await (await import('@/lib/contacts/contact-log')).staffNames(people.map((p) => p.id))
  return successResponse({ ...b, settings: await askSettings(), people: people.map((p) => ({ id: p.id, name: names.get(p.id) ?? '' })).filter((p) => p.name).sort((a, z) => a.name.localeCompare(z.name, 'ar')) })
}
export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'lesson_quality', 'update')
  if (denied) return denied
  const v = askSettingsSchema.safeParse(await request.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  return successResponse(await saveAskSettings(v.data, session.user.id))
}
