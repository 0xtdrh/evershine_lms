/**
 * M0: an instructor's places, pay per place and employment periods.
 * GET (teachers:read) / PUT { allLocations, campusIds (extra places), pay: [{ campusId, fixed, percent, perSession }],
 * employment: [{ employer, partnerName?, kind, fromDate, toDate?, note? }] } (teachers:update).
 */

import type { Role } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { canSeeTeacherFile, forgetPlaces, loadPlaces } from '@/lib/places/server'
import { periodsProblem } from '@/lib/teachers/employment'

const money = z.number().min(0).max(1_000_000).nullable()
const body = z.object({
  allLocations: z.boolean(),
  campusIds: z.array(z.string()).max(100),
  pay: z.array(z.object({ campusId: z.string().min(1), fixed: money, percent: z.number().min(0).max(100).nullable(), perSession: money, onlineFixed: money.optional(), onlinePercent: z.number().min(0).max(100).nullable().optional(), onlinePerSession: money.optional(), oneToOnePerSession: money.optional() })).max(100),
  // schools part و: the instructor belongs to a partner body (teaches our curriculum there; never paid by TechNova). null = ours
  bodyPartnerId: z.string().max(40).nullish(),
  employment: z.array(z.object({ employer: z.enum(['TECHNOVA', 'PARTNER']), partnerName: z.string().max(120).nullish(), kind: z.enum(['TEACHER', 'TRAINEE']), fromDate: z.string().min(8), toDate: z.string().nullish(), note: z.string().max(300).nullish() })).max(50),
})

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!checkPermission(session.user.role as Role, 'teachers', 'read')) return errors.forbidden()
  const { id } = await params
  if (!(await canSeeTeacherFile(session.user as never, id))) return errors.notFound('Instructor')
  const t = await prisma.teacher.findUnique({ where: { id }, select: { campusId: true, userId: true, partnerId: true, user: { select: { allLocations: true } } } })
  if (!t) return errors.notFound('Instructor')
  const [extra, pay, employment] = await Promise.all([
    prisma.userPlaceAccess.findMany({ where: { userId: t.userId }, select: { campusId: true } }),
    prisma.teacherPlacePay.findMany({ where: { teacherId: id } }),
    prisma.teacherEmployment.findMany({ where: { teacherId: id }, orderBy: { fromDate: 'asc' } }),
  ])
  const canBody = checkPermission(session.user.role as Role, 'partners', 'update')
  const partners = canBody || t.partnerId ? await prisma.partner.findMany({ where: canBody ? {} : { id: t.partnerId! }, select: { id: true, name: true }, orderBy: { name: 'asc' } }) : []
  // S2580: the running groups, so the card can ask before the instructor is given to a partner while still teaching ours
  const running = !canBody ? [] : await prisma.classSection.findMany({ where: { isActive: true, status: 'ACTIVE', subjectOfferings: { some: { teacherId: id } } }, select: { className: true, sectionName: true, campus: { select: { partnerId: true } } }, take: 100 })
  const n = (v: unknown) => (v != null ? Number(v) : null)
  return successResponse({
    primary: t.campusId, allLocations: !!t.user?.allLocations, campusIds: extra.map((e) => e.campusId), bodyPartnerId: t.partnerId, partners, canBody,
    runningGroups: running.map((g) => ({ name: `${g.className} ${g.sectionName}`, partnerId: g.campus.partnerId })),
    pay: !checkPermission(session.user.role as Role, 'salaries', 'read') ? [] : pay.map((p) => ({ campusId: p.campusId, fixed: n(p.fixedAmount), percent: n(p.percentOfStudentPayment), perSession: n(p.perSessionAmount), onlineFixed: n(p.onlineFixedAmount), onlinePercent: n(p.onlinePercent), onlinePerSession: n(p.onlinePerSessionAmount), oneToOnePerSession: n(p.oneToOnePerSession) })),
    employment: employment.map((e) => ({ employer: e.employer, partnerName: e.partnerName, kind: e.kind, fromDate: e.fromDate.toISOString().slice(0, 10), toDate: e.toDate?.toISOString().slice(0, 10) ?? null, note: e.note })),
  })
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (!checkPermission(session.user.role as Role, 'teachers', 'update')) return errors.forbidden()
  const { id } = await params
  if (!(await canSeeTeacherFile(session.user as never, id))) return errors.notFound('Instructor')
  const t = await prisma.teacher.findUnique({ where: { id }, select: { userId: true, partnerId: true } })
  if (!t) return errors.notFound('Instructor')
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const d = parsed.data as z.infer<typeof body> & { campusIds: string[]; pay: { campusId: string; fixed: number | null; percent: number | null; perSession: number | null; onlineFixed?: number | null; onlinePercent?: number | null; onlinePerSession?: number | null; oneToOnePerSession?: number | null }[]; employment: { employer: string; partnerName?: string | null; kind: string; fromDate: string; toDate?: string | null; note?: string | null }[] }
  const periods = d.employment.map((e) => ({ employer: e.employer, kind: e.kind, fromDate: new Date(e.fromDate), toDate: e.toDate ? new Date(e.toDate) : null }))
  if (session.user.role !== 'SUPER_ADMIN') {
    const mine = await loadPlaces({ id: session.user.id, role: session.user.role as string })
    if (!mine.all) {
      // what the instructor already has may stay; only new «all places» / new outside places are refused
      const [had, hadPay, hadAll] = await Promise.all([
        prisma.userPlaceAccess.findMany({ where: { userId: t.userId }, select: { campusId: true } }),
        prisma.teacherPlacePay.findMany({ where: { teacherId: id }, select: { campusId: true } }),
        prisma.user.findUnique({ where: { id: t.userId }, select: { allLocations: true } }),
      ])
      const ok = new Set([...mine.campusIds, ...had.map((x) => x.campusId), ...hadPay.map((x) => x.campusId)])
      if (d.allLocations && !hadAll?.allLocations) return errors.forbidden('Only the Super Admin gives «all places» · «كل الأماكن» للسوبر أدمن بس')
      if ([...d.campusIds, ...(checkPermission(session.user.role as Role, 'salaries', 'update') ? d.pay.map((p) => p.campusId) : [])].some((c) => !ok.has(c))) return errors.forbidden('A place outside yours · مكان برّه أماكنك')
    }
  }
  const problem = periodsProblem(periods)
  // schools part و: who the instructor belongs to — only someone who manages partners changes it
  const bodyChange = d.bodyPartnerId !== undefined && (d.bodyPartnerId || null) !== t.partnerId
  if (bodyChange && !checkPermission(session.user.role as Role, 'partners', 'update')) return errors.forbidden('Only partner managers change this · مدير الشركاء بس اللي يغيّر ده')
  if (bodyChange && d.bodyPartnerId && !(await prisma.partner.count({ where: { id: d.bodyPartnerId } }))) return errors.badRequest('Partner not found · الشريك مش موجود')
  const setsPay = checkPermission(session.user.role as Role, 'salaries', 'update')
  if (problem) return errors.badRequest(problem)
  const campuses = new Set((await prisma.campus.findMany({ where: { id: { in: [...d.campusIds, ...d.pay.map((p) => p.campusId)] } }, select: { id: true } })).map((c) => c.id))
  await prisma.$transaction([
    prisma.user.update({ where: { id: t.userId }, data: { allLocations: !!d.allLocations } }),
    ...(bodyChange ? [prisma.teacher.update({ where: { id }, data: { partnerId: d.bodyPartnerId || null } })] : []),
    prisma.userPlaceAccess.deleteMany({ where: { userId: t.userId } }),
    prisma.userPlaceAccess.createMany({ data: d.campusIds.filter((c) => campuses.has(c)).map((campusId) => ({ userId: t.userId, campusId, createdById: session.user.id })) }),
    ...(!setsPay ? [] : [prisma.teacherPlacePay.deleteMany({ where: { teacherId: id } }),
    prisma.teacherPlacePay.createMany({ data: d.pay.filter((p) => campuses.has(p.campusId) && (p.fixed != null || p.percent != null || p.perSession != null || p.onlineFixed != null || p.onlinePercent != null || p.onlinePerSession != null || p.oneToOnePerSession != null)).map((p) => ({ teacherId: id, campusId: p.campusId, fixedAmount: p.fixed, percentOfStudentPayment: p.percent, perSessionAmount: p.perSession, onlineFixedAmount: p.onlineFixed ?? null, onlinePercent: p.onlinePercent ?? null, onlinePerSessionAmount: p.onlinePerSession ?? null, oneToOnePerSession: p.oneToOnePerSession ?? null })) })]),
    prisma.teacherEmployment.deleteMany({ where: { teacherId: id } }),
    prisma.teacherEmployment.createMany({ data: d.employment.map((e) => ({ teacherId: id, employer: e.employer, partnerName: e.partnerName || null, kind: e.kind, fromDate: new Date(e.fromDate), toDate: e.toDate ? new Date(e.toDate) : null, note: e.note || null, createdById: session.user.id })) }),
  ])
  forgetPlaces(t.userId)
  return successResponse({ saved: true })
}
