/**
 * a02 M3 One-to-One. GET ?campusId=&status=ALL — the list (one_to_one:read, places).
 * POST — book: { studentIds (1, or 2 siblings), campusId, levelId, plan, sessions?, slots, teacherId, payment?, teacherRate?, minutes?, force? }.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { MODES } from '@/lib/delivery/modes'
import { book, listOneToOne, type BookInput } from '@/lib/one-to-one/engine'
import { childClashAt, clashAnswer } from '@/lib/schedule/clash'
import { oneToOneError, oneToOneUser } from '@/lib/one-to-one/http'
import { allowsCampus } from '@/lib/places/rules'
import { canSeeStudent, loadPlaces } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import { PLANS } from '@/lib/one-to-one/rules'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { withOnce } from '@/lib/http/once'

export const dynamic = 'force-dynamic'

const schema = z.object({
  studentIds: z.array(z.string().min(1)).min(1).max(2),
  campusId: z.string().min(1),
  levelId: z.string().min(1),
  plan: z.enum(PLANS),
  sessions: z.number().int().min(1).max(200).nullish(),
  slots: z.array(z.object({ dayOfWeek: z.number().int().min(0).max(6), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), mode: z.enum(MODES).optional(), roomId: z.string().min(1).nullish() })).min(1).max(7),
  teacherId: z.string().min(1),
  payment: z.enum(['FULL', 'INSTALLMENTS']).optional(),
  teacherRate: z.number().min(0).nullish(),
  minutes: z.number().int().min(10).max(300).nullish(),
  force: z.boolean().optional(),
  fromGroupId: z.string().min(1).nullish(),
  goAhead: z.boolean().optional(),
})

export async function GET(request: NextRequest) {
  const u = await oneToOneUser('read')
  if ('error' in u) return u.error
  const sp = request.nextUrl.searchParams
  return successResponse(await listOneToOne(u.user, { campusId: sp.get('campusId'), status: sp.get('status') }))
}

async function POST_(request: NextRequest) {
  const u = await oneToOneUser('create')
  if ('error' in u) return u.error
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  // S2671: the child himself is busy then (a child who is not theirs to see is refused by book() below, without a word about his groups)
  const { studentIds, slots, minutes, fromGroupId, goAhead } = parsed.data
  const seen = await Promise.all(studentIds.map((id) => canSeeStudent(u.user as never, id)))
  if (seen.every(Boolean)) {
    const clashes = (await Promise.all(studentIds.map((id) => childClashAt(id, slots, minutes, fromGroupId ? [fromGroupId] : [])))).flat()
    const clash = await clashAnswer(u.user, clashes, goAhead, { entityType: 'Student', entityId: studentIds[0] })
    if (clash) return clash
  }
  try { return createdResponse(await book(u.user, parsed.data as BookInput)) } catch (e) { return oneToOneError(e) }
}

// a03: it makes invoices
export const POST = withOnce(withMonthLock(POST_), async ({ user, body }) => {
  if (!checkPermission(user.role, 'one_to_one', 'create') || !allowsCampus(await loadPlaces(user), body?.campusId)) return false
  for (const id of (body?.studentIds ?? []) as string[]) if (!(await canSeeStudent(user, id))) return false
  return true
})
