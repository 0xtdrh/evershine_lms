/**
 * GET /api/activity-log — the signed-in person's own last actions (home card «آخر حاجات عملتها»).
 * Training note 17 (16/12): each line says WHO / WHAT (student name, group, invoice number…) and links to it; bulk
 * changes without one row (UPDATE_MANY) and log-only rows are left out so the card stays useful.
 */

import { NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth'
import { accountLabel } from '@/lib/activity/account-label'

type Row = { id: string; action: string; entityType: string; entityId: string | null; timestamp: Date }
const name = (p?: { firstName: string; lastName: string } | null) => (p ? `${p.firstName} ${p.lastName}`.trim() : '')

export async function GET() {
  try {
    const session = await auth()
    if (!session?.user) return NextResponse.json({ success: false, error: 'Unauthorized · ادخل على حسابك تاني' }, { status: 401 })

    const auditLogs: Row[] = await prisma.auditLog.findMany({
      where: { userId: session.user.id, entityId: { not: null }, action: { notIn: ['UPDATE_MANY', 'DELETE_MANY', 'LOGIN', 'LOGOUT'] } },
      orderBy: { timestamp: 'desc' },
      take: 20,
      select: { id: true, action: true, entityType: true, entityId: true, timestamp: true },
    })

    const ids = (t: string) => [...new Set(auditLogs.filter((r) => r.entityType === t).map((r) => r.entityId!))]
    const [students, groups, enrols, invoices, payments, guardians, certs, papers, accounts] = await Promise.all([
      prisma.student.findMany({ where: { id: { in: ids('Student') } }, select: { id: true, firstName: true, lastName: true } }),
      prisma.classSection.findMany({ where: { id: { in: ids('ClassSection') } }, select: { id: true, className: true } }),
      prisma.studentEnrollment.findMany({ where: { id: { in: ids('StudentEnrollment') } }, select: { id: true, studentId: true, student: { select: { firstName: true, lastName: true } }, classSection: { select: { className: true } } } }),
      prisma.feeInvoice.findMany({ where: { id: { in: ids('FeeInvoice') } }, select: { id: true, challanNumber: true, student: { select: { firstName: true, lastName: true } } } }),
      prisma.feePayment.findMany({ where: { id: { in: ids('FeePayment') } }, select: { id: true, receiptNumber: true, amount: true, student: { select: { firstName: true, lastName: true } } } }),
      prisma.guardian.findMany({ where: { id: { in: ids('Guardian') } }, select: { id: true, firstName: true, lastName: true } }),
      // live check 16/12: certificates + student papers showed «Certificate · added» with no name
      prisma.certificate.findMany({ where: { id: { in: ids('Certificate') } }, select: { id: true, studentId: true, certificateNumber: true, student: { select: { firstName: true, lastName: true } } } }),
      prisma.studentPaper.findMany({ where: { id: { in: ids('StudentPaper') } }, select: { id: true, studentId: true, title: true } }),
      // browser check 17/12: «Account · added» had no name — show the sign-in (a family account = its mobile)
      prisma.user.findMany({ where: { id: { in: ids('User') } }, select: { id: true, email: true } }),
    ])
    const paperKids = new Map((await prisma.student.findMany({ where: { id: { in: [...new Set(papers.map((x) => x.studentId))] } }, select: { id: true, firstName: true, lastName: true } })).map((x) => [x.id, x]))
    const S = new Map(students.map((x) => [x.id, x])), G = new Map(groups.map((x) => [x.id, x])), E = new Map(enrols.map((x) => [x.id, x]))
    const I = new Map(invoices.map((x) => [x.id, x])), P = new Map(payments.map((x) => [x.id, x])), F = new Map(guardians.map((x) => [x.id, x]))
    const C = new Map(certs.map((x) => [x.id, x])), D = new Map(papers.map((x) => [x.id, x]))
    const A = new Map(accounts.map((x) => [x.id, accountLabel(x.email)]))

    const data = auditLogs.map((r) => {
      const id = r.entityId!
      let label = '', href: string | null = null
      if (r.entityType === 'Student' && S.has(id)) { label = name(S.get(id)); href = `/dashboard/students/${id}` }
      else if (r.entityType === 'ClassSection' && G.has(id)) { label = G.get(id)!.className; href = `/dashboard/groups?group=${id}` }
      else if (r.entityType === 'StudentEnrollment' && E.has(id)) { const e = E.get(id)!; label = `${name(e.student)} → ${e.classSection?.className ?? ''}`; href = `/dashboard/students/${e.studentId}` }
      else if (r.entityType === 'FeeInvoice' && I.has(id)) { const v = I.get(id)!; label = `${v.challanNumber} · ${name(v.student)}`; href = `/dashboard/fees/${id}` }
      else if (r.entityType === 'FeePayment' && P.has(id)) { const v = P.get(id)!; label = `${v.receiptNumber ?? ''} · ${name(v.student)} · ${Number(v.amount).toLocaleString('en-US')}`; href = `/receipts/${id}` }
      else if (r.entityType === 'Guardian' && F.has(id)) label = name(F.get(id))
      else if (r.entityType === 'Certificate' && C.has(id)) { const v = C.get(id)!; label = `${name(v.student)} · ${v.certificateNumber}`; href = `/dashboard/students/${v.studentId}` }
      else if (r.entityType === 'StudentPaper' && D.has(id)) { const v = D.get(id)!; label = `${v.title}${paperKids.has(v.studentId) ? ` · ${name(paperKids.get(v.studentId))}` : ''}`; href = `/dashboard/students/${v.studentId}` }
      else if (r.entityType === 'User' && A.has(id)) label = A.get(id)!
      return { ...r, label, href }
    })

    return NextResponse.json({ success: true, data })
  } catch (error) {
    console.error('[ACTIVITY_LOG_GET]', error)
    return NextResponse.json({ success: false, error: 'Failed to load activity log · السجل ماجاش، جرّب تاني' }, { status: 500 })
  }
}
