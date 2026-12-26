/**
 * Registration د4 S426: GET — the instructors this person can see, with «photo on the group card» on / off;
 * PUT { photoTeacherIds } — switch photos (platform_settings:update, like the other register settings; S2646). Off for everyone at first.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { successResponse, errors } from '@/lib/api-response'
import { requestPlaces } from '@/lib/places/server'
import { teacherWhere } from '@/lib/places/rules'
import { instructorsSettingsSchema, photoTeacherIds, savePhotoTeacherIds } from '@/lib/register/instructors'

async function visibleTeachers(user: { id: string; role: string }) {
  const places = await requestPlaces(user)
  return prisma.teacher.findMany({ where: { isActive: true, ...teacherWhere(places) }, select: { id: true, firstName: true, lastName: true, profilePicture: true }, orderBy: { firstName: 'asc' }, take: 300 })
}

async function gate() {
  const s = await auth()
  if (!s?.user) return { error: errors.unauthorized() }
  if (!checkPermission(s.user.role as never, 'platform_settings', 'update')) return { error: errors.forbidden() }
  return { user: { id: s.user.id as string, role: s.user.role as string } }
}

export async function GET() {
  const g = await gate()
  if (g.error) return g.error
  const [list, on] = await Promise.all([visibleTeachers(g.user!), photoTeacherIds()])
  const ids = new Set(on)
  return successResponse(list.map((t) => ({ id: t.id, name: `${t.firstName} ${t.lastName}`.trim(), hasPhoto: !!t.profilePicture, photoUrl: t.profilePicture, photoOn: ids.has(t.id) })))
}

export async function PUT(req: NextRequest) {
  const g = await gate()
  if (g.error) return g.error
  const parsed = instructorsSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const visible = (await visibleTeachers(g.user!)).map((t) => t.id)
  return successResponse({ photoTeacherIds: await savePhotoTeacherIds(g.user!.id, visible, parsed.data.photoTeacherIds) })
}
