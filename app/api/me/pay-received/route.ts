/**
 * S2421 (owner 24/12 «أي مدفوعات للمدرب هيمضي انه استلم»): my own paid salary slips that wait for «received».
 * GET — the list (month, net amount, payment day only; works even when instructors do not see their slips).
 * POST { id } — I received it (once; when, device, IP are kept). The accountants are told.
 */
import { clientIpFrom } from '@/lib/http/client-ip'
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'

const PORTAL = ['PARENT', 'GUARDIAN', 'STUDENT', 'PARTNER']

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (PORTAL.includes(session.user.role)) return successResponse([])
  const rows = await prisma.salarySlip.findMany({
    where: { employeeId: session.user.id, status: 'PAID', approvalStatus: { not: 'PENDING' }, isDeleted: false, receivedAt: null },
    orderBy: { salaryPeriodStart: 'desc' }, take: 12,
    select: { id: true, month: true, netSalary: true, paymentDate: true, paymentSource: true },
  })
  return successResponse(rows.map((r) => ({ id: r.id, month: r.month, amount: Number(r.netSalary), paidOn: r.paymentDate?.toISOString().slice(0, 10) ?? null, how: r.paymentSource })))
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (PORTAL.includes(session.user.role)) return errors.forbidden()
  const limited = await rateLimit(`pay-received:${session.user.id}`, 20, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as { id?: unknown }
  const id = String(b.id ?? '')
  const slip = await prisma.salarySlip.findFirst({ where: { id, employeeId: session.user.id, isDeleted: false }, select: { id: true, status: true, approvalStatus: true, month: true, netSalary: true, employeeName: true } })
  if (!slip) return errors.notFound('Salary slip')
  if (slip.status !== 'PAID' || slip.approvalStatus === 'PENDING') return errors.conflict('This slip is not paid yet · المرتب ده لسه مااتدفعش')
  const done = await prisma.salarySlip.updateMany({ where: { id, receivedAt: null }, data: { receivedAt: new Date(), receivedDevice: request.headers.get('user-agent')?.slice(0, 255) ?? null, receivedIp: clientIpFrom(request.headers) } })
  if (!done.count) return errors.conflict('Already confirmed · اتأكد قبل كده')
  try {
    await notifyUsers(await usersWithPermission('salaries', 'update'), 'SALARY_RECEIVED', {
      title: `${slip.employeeName} confirmed the ${slip.month} salary`, titleAr: `${slip.employeeName} أكّد استلام مرتب ${slip.month}`,
      message: `${Number(slip.netSalary).toLocaleString('en-US')} EGP`, messageAr: `${Number(slip.netSalary).toLocaleString('en-US')} جنيه`, relatedId: slip.id,
    })
  } catch (err) { console.error('[pay-received] notify failed', err) }
  return successResponse({ id }, 'Thank you · شكراً')
}
