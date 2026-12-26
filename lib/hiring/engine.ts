/** S2686 (server): candidates in one file — call, trial session, training, first day. The website's job form lands in the same list. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { staffNames } from '@/lib/contacts/contact-log'
import { StaffError } from '@/lib/staff/engine'
import { canMove, needsNote, stageOf, type candidateSchema, type hireSchema, type moveSchema, type Stage, type Step } from './rules'
import type { z } from 'zod'

type Who = { id: string; role: string }
const steps = (v: unknown) => (Array.isArray(v) ? v : []) as Step[]
const tail = (p: string) => p.replace(/\D/g, '').slice(-10)

export async function board() {
  const rows = await prisma.staffApplicationRequest.findMany({ orderBy: { createdAt: 'desc' }, take: 500 })
  const phones = new Map<string, typeof rows>()
  for (const r of rows) phones.set(tail(r.phone), [...(phones.get(tail(r.phone)) ?? []), r])
  const old = await prisma.teacher.findMany({ where: { isActive: false }, select: { phoneNumber: true, userId: true, firstName: true, lastName: true } })
  const names = await staffNames([...new Set(rows.flatMap((r) => [r.ownerId, ...steps(r.history).map((h) => h.by)]).filter((x): x is string => !!x))])
  return rows.map((r) => {
    const before = (phones.get(tail(r.phone)) ?? []).filter((x) => x.id !== r.id && x.createdAt < r.createdAt && stageOf(x) === 'REFUSED')[0]
    const was = old.find((t) => tail(t.phoneNumber ?? '') === tail(r.phone))
    return {
      id: r.id, name: r.fullName, phone: r.phone, email: r.email, role: r.wantedRole ?? (r.applicantType === 'TEACHER' ? 'TEACHER' : r.applicantType === 'ACCOUNTANT' ? 'ACCOUNTANT' : 'SECRETARY'), specialization: r.specialization, qualification: r.qualification, years: r.experienceYears,
      stage: stageOf(r), nextDate: r.nextDate, owner: r.ownerId ? names.get(r.ownerId) ?? '' : '', source: r.source, hasCv: !!(r.cvDocUrl || r.cvLink), createdAt: r.createdAt, hasId: /^\d{14}$/.test(r.cnic), userId: r.provisionedUserId,
      history: steps(r.history).map((h) => ({ ...h, by: names.get(h.by) ?? '' })),
      /** he applied before and was refused, or he worked here */
      refusedBefore: before ? { day: before.declinedAt?.toISOString().slice(0, 10) ?? '', why: before.adminNotes ?? '' } : null, workedHere: was ? { userId: was.userId } : null,
    }
  })
}
export async function addCandidate(by: Who, v: z.infer<typeof candidateSchema>) {
  const open = (await prisma.staffApplicationRequest.findMany({ where: { phone: { endsWith: tail(v.phone) }, status: { notIn: ['APPROVED', 'DECLINED'] } } })).length
  if (open) throw new StaffError('ALREADY', 'He is in the list already · موجود في القايمة قبل كده', 409)
  const first: Step = { at: new Date().toISOString(), by: by.id, stage: 'NEW', note: v.note || null }
  return prisma.staffApplicationRequest.create({ data: {
    fullName: v.fullName, phone: v.phone, email: v.email || '', cnic: '', applicantType: v.wantedRole === 'TEACHER' ? 'TEACHER' : v.wantedRole === 'ACCOUNTANT' ? 'ACCOUNTANT' : 'ADMIN_STAFF', qualification: '', specialization: v.specialization, experienceYears: v.experienceYears,
    wantedRole: v.wantedRole, source: v.source || null, stage: 'NEW', ownerId: by.id, history: [first] as never,
  }, select: { id: true } })
}
const STATUS: Partial<Record<Stage, string>> = { NEW: 'PENDING', CALL: 'UNDER_REVIEW', TRIAL: 'INTERVIEW_SCHEDULED', TRAINING: 'UNDER_REVIEW', REFUSED: 'DECLINED' }
export async function moveCandidate(by: Who, id: string, v: z.infer<typeof moveSchema>) {
  const r = await prisma.staffApplicationRequest.findUnique({ where: { id } })
  if (!r) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  const from = stageOf(r), note = v.stage === from // the same stage = only a note or another day
  if (from === 'HIRED' || (!note && !canMove(from, v.stage))) throw new StaffError('BAD_STEP', 'Not from here · ماينفعش من المرحلة دي', 409)
  if (!note && needsNote(v.stage) && !v.note) throw new StaffError('NEEDS_NOTE', 'Write what you saw · اكتب شفت إيه')
  if (v.nextDate && v.nextDate < cairoToday()) throw new StaffError('PAST', 'The day is over · اليوم ده عدّى')
  const step: Step = { at: new Date().toISOString(), by: by.id, stage: v.stage, note: v.note || null, score: v.score ?? null, nextDate: v.nextDate ?? null }
  const done = await prisma.staffApplicationRequest.updateMany({ where: { id, updatedAt: r.updatedAt }, data: {
    stage: v.stage, status: STATUS[v.stage] as never, history: [...steps(r.history), step].slice(-60) as never, nextDate: v.stage === 'REFUSED' ? null : v.nextDate ?? null, ownerId: r.ownerId ?? by.id, reviewedBy: by.id,
    ...(v.stage === 'REFUSED' && { declinedAt: new Date(), adminNotes: v.note }),
  } })
  if (done.count !== 1) throw new StaffError('CHANGED', 'Somebody changed it now: look again · حد عدّله دلوقتي، بص عليه تاني', 409)
  return { id }
}
/** The account is made by the same routes the screens use, so every rule of theirs applies; his file stays the same one. */
export async function hire(by: Who, id: string, v: z.infer<typeof hireSchema>, ctx: { origin: string; cookie: string }) {
  if (by.role !== 'SUPER_ADMIN') throw new StaffError('FORBIDDEN', 'Only the owner opens an account · المالك بس بيفتح حساب', 403)
  const r = await prisma.staffApplicationRequest.findUnique({ where: { id } })
  if (!r) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (stageOf(r) === 'HIRED' || stageOf(r) === 'REFUSED') throw new StaffError('BAD_STEP', 'Not from here · ماينفعش من المرحلة دي', 409)
  const nationalId = v.nationalId || (/^\d{13,14}$/.test(r.cnic) ? r.cnic : ''), old = nationalId ? await prisma.teacher.findFirst({ where: { cnic: nationalId }, select: { userId: true } }) : null
  if (old) throw new StaffError('WORKED_HERE', 'He has an account from before: open it and start it again · ليه حساب من قبل كده: افتحه وفعّله', 409)
  const { callRoute } = await import('@/lib/api/call-route')
  const { randomInt } = await import('crypto'), { generateTempPassword } = await import('@/lib/students/portal-password')
  let userId = '', password = generateTempPassword((max) => randomInt(max))
  if (v.role === 'TEACHER' || v.role === 'ACCOUNTANT') {
    if (!nationalId) throw new StaffError('NEEDS_ID', 'Write the national ID (14 digits) · اكتب الرقم القومي (14 رقم)')
    await prisma.staffApplicationRequest.update({ where: { id }, data: { email: v.email, cnic: nationalId, applicantType: v.role } })
    const { PATCH } = await import('@/app/api/staff-applications/[id]/review/route')
    const out = await callRoute(PATCH as never, ctx.origin, ctx.cookie, `/api/staff-applications/${id}/review`, 'PATCH', { action: 'approve', campusId: v.campusId, designation: v.role === 'TEACHER' ? 'Instructor' : 'Accountant' }, { id })
    if (!out.ok) throw new StaffError(out.code ?? 'REFUSED', out.message, out.status)
    userId = String(out.data?.userId ?? ''); password = String(out.data?.tempPassword ?? '')
  } else {
    const { POST } = await import('@/app/api/users/create-admin/route'), [first, ...rest] = r.fullName.trim().split(/\s+/)
    const out = await callRoute(POST as never, ctx.origin, ctx.cookie, '/api/users/create-admin', 'POST', { firstName: first, lastName: rest.join(' ') || first, email: v.email, password, role: v.role, campusId: v.campusId, mustChangePassword: true })
    if (!out.ok) throw new StaffError(out.code ?? 'REFUSED', out.message, out.status)
    userId = (await prisma.user.findUniqueOrThrow({ where: { email: v.email }, select: { id: true } })).id
  }
  const step: Step = { at: new Date().toISOString(), by: by.id, stage: 'HIRED', note: null }
  await prisma.staffApplicationRequest.update({ where: { id }, data: { stage: 'HIRED', status: 'APPROVED', approvedAt: new Date(), reviewedBy: by.id, provisionedUserId: userId, email: v.email, nextDate: null, history: [...steps(r.history), step] as never } })
  await prisma.staffFile.upsert({ where: { userId }, create: { userId, hireDate: cairoToday() }, update: {} }).catch(() => undefined)
  return { userId, password }
}
export const candidatesDue = () => prisma.staffApplicationRequest.count({ where: { status: { notIn: ['APPROVED', 'DECLINED'] }, nextDate: { lte: cairoToday() } } })
