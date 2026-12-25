/**
 * Holidays (phase A, docs/design-phase-a.md): a day off for one branch or the
 * whole company. Sessions on that day move to the next scheduled slot.
 *
 * GET  /api/holidays?from=YYYY-MM-DD&to=YYYY-MM-DD
 * POST /api/holidays { date, name, campusId? (empty = whole company), toDate? (a range) }
 */

import { isRealDay } from '@/lib/validation/day'
import { allowsCampus } from '@/lib/places/rules'
import { loadPlaces, requestPlaces } from '@/lib/places/server'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { dayOffExtras } from '@/lib/holidays/day-off'
import { notifyHoliday } from '@/lib/notifications/session-events'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { requireSession, requirePermission } from '@/lib/academic/api-helpers'

const DATE = { test: isRealDay }
const day = (s: string) => new Date(`${s}T00:00:00.000Z`)

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'holidays', 'read')
  if (denied) return denied
  const sp = new URL(request.url).searchParams
  const from = sp.get('from')
  const to = sp.get('to')
  // M0: company holidays + holidays of the person's places
  const places = await requestPlaces(session.user)
  const rows = await prisma.holiday.findMany({
    where: {
      ...(from && DATE.test(from) && { date: { gte: day(from), ...(to && DATE.test(to) && { lte: day(to) }) } }),
      ...(!places.all && { OR: [{ campusId: null }, { campusId: { in: places.campusIds } }] }),
    },
    orderBy: { date: 'asc' },
  })
  const campuses = await prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })
  const names = new Map(campuses.map((c) => [c.id, c.name]))
  return successResponse(rows.map((r) => ({
    id: r.id,
    date: r.date.toISOString().slice(0, 10),
    name: r.name,
    campus: r.campusId ? { id: r.campusId, name: names.get(r.campusId) ?? '' } : null,
    appliesTo: r.appliesTo,
  })))
}

const bodySchema = z.object({
  date: z.string().refine(isRealDay),
  toDate: z.string().refine(isRealDay).optional().nullable(),
  name: z.string().trim().min(2).max(100),
  campusId: z.preprocess((v) => (v === '' ? null : v), z.string().min(1).nullable().optional()),
  /** a02 M3: who is off; empty = as before */
  appliesTo: z.array(z.enum(['BRANCH', 'ONLINE', 'ONE_TO_ONE'])).max(3).optional().nullable(),
})

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'holidays', 'create')
  if (denied) return denied
  let body: unknown
  try { body = await request.json() } catch { return errors.badRequest('Invalid JSON') }
  const parsed = bodySchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const d = parsed.data

  // Branch staff can only add holidays for their own branch; company-wide = Super Admin.
  const campusId = d.campusId ?? null
  {
    // M0: holidays for one of the person's places; a company-wide one needs every place
    const pl = await loadPlaces(session.user)
    if (campusId ? !allowsCampus(pl, campusId) : !pl.all) return errors.forbidden('You can only add holidays for your own branch')
  }

  // a range that ends before it starts, or a very long one, used to be cut quietly (one day / 60 days) — say so instead
  if (d.toDate && d.toDate < d.date) return errors.badRequest('The last day is before the first day · آخر يوم قبل أول يوم')
  const end = d.toDate || d.date
  if ((day(end).getTime() - day(d.date).getTime()) / 86_400_000 >= 60) return errors.badRequest('At most 60 days at a time · 60 يوم بالكتير في المرة — لفترة أطول استخدم «المواعيد المؤقتة» أو أضفها على مرتين')
  const days: string[] = []
  for (let x = day(d.date); x <= day(end) && days.length < 60; x = new Date(x.getTime() + 86_400_000)) days.push(x.toISOString().slice(0, 10))
  const existing = await prisma.holiday.findMany({ where: { date: { in: days.map(day) }, campusId }, select: { date: true } })
  const taken = new Set(existing.map((e) => e.date.toISOString().slice(0, 10)))
  const fresh = days.filter((x) => !taken.has(x))
  let closed: Awaited<ReturnType<typeof dayOffExtras>> | null = null
  if (fresh.length) {
    await prisma.holiday.createMany({ data: fresh.map((x) => ({ date: day(x), campusId, name: d.name, ...(d.appliesTo?.length ? { appliesTo: d.appliesTo } : {}), createdById: session.user.id })) })
    await notifyHoliday(campusId, fresh, d.name)
    // S2509: the instructors and the partner hear it too, and an extra session of that day gets another day
    closed = await dayOffExtras(campusId, fresh, d.name).catch((e) => { console.error('[DAY_OFF]', e); return null })
  }
  return createdResponse({ added: fresh.length, skipped: days.length - fresh.length, moved: closed?.moved ?? [], left: closed?.left ?? [] }, fresh.length ? 'Holiday added' : 'Already a holiday')
}
