/**
 * G3: the store and seasons for the team. GET (gamification:read) = items, seasons, deliveries waiting (own places), numbers.
 * POST { act: 'item', id?, ...item } | { act: 'ready' } | { act: 'season', id?, ...season } — gamification:update;
 * { act: 'decide', id, ok } — gamification:create and the child is in the person's places.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { canSeeStudent, requestPlaces } from '@/lib/places/server'
import { novaOn } from '@/lib/nova/engine'
import { addReadyItems, decide, saveItem, saveSeason, storeNumbers, StoreError } from '@/lib/nova/store'
import { READY_ITEMS } from '@/lib/nova/store-rules'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'gamification', 'read')) return errors.forbidden()
  const places = await requestPlaces(session.user as never)
  const ids = places.all ? null : places.campusIds
  const [items, seasons, waiting, numbers] = await Promise.all([
    prisma.novaStoreItem.findMany({ orderBy: [{ kind: 'asc' }, { price: 'asc' }] }),
    prisma.novaSeason.findMany({ orderBy: { fromDate: 'desc' }, take: 20 }),
    prisma.novaRedeem.findMany({ where: { status: 'REQUESTED', ...(ids ? { studentId: { in: (await prisma.student.findMany({ where: { campusId: { in: ids } }, select: { id: true } })).map((s) => s.id) } } : {}) }, orderBy: { createdAt: 'asc' }, take: 100 }),
    storeNumbers(ids),
  ])
  const kids = await prisma.student.findMany({ where: { id: { in: waiting.map((w) => w.studentId) } }, select: { id: true, firstName: true, lastName: true } })
  return successResponse({
    on: await novaOn(), items, seasons, numbers, ready: READY_ITEMS.length,
    waiting: waiting.map((w) => ({ ...w, child: kids.find((k) => k.id === w.studentId) ?? null, item: items.find((i) => i.id === w.itemId) ?? null })),
    canEdit: checkPermission(session.user.role, 'gamification', 'update'), canDeliver: checkPermission(session.user.role, 'gamification', 'create'),
  })
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const b = await req.json().catch(() => ({})) as Record<string, unknown>
  try {
    if (b.act === 'decide') {
      if (!checkPermission(session.user.role, 'gamification', 'create')) return errors.forbidden()
      const r = await prisma.novaRedeem.findUnique({ where: { id: String(b.id ?? '') }, select: { studentId: true } })
      if (!r || !(await canSeeStudent(session.user as never, r.studentId))) return errors.notFound('Request')
      return successResponse(await decide(String(b.id), b.ok === true, session.user.id))
    }
    if (!checkPermission(session.user.role, 'gamification', 'update')) return errors.forbidden()
    const { act, id, ...rest } = b
    if (act === 'item') return successResponse(await saveItem(rest, typeof id === 'string' ? id : undefined))
    if (act === 'ready') return successResponse({ added: await addReadyItems() })
    if (act === 'season') return successResponse(await saveSeason(rest, typeof id === 'string' ? id : undefined))
    return errors.badRequest('act')
  } catch (e) {
    if (e instanceof StoreError) return errorResponse(e.code, e.message, e.status)
    if (e && typeof e === 'object' && 'issues' in e) return errors.badRequest('Check the fields · راجع البيانات')
    return errors.internal()
  }
}
