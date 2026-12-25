/** GET ?invoiceId= (its waiting receipt) · ?topUpId= · ?ref= (a transfer number being typed, with &invoiceId=) — S2669: where was it used before? */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeInvoice, canSeeStudent } from '@/lib/places/server'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import type { Repeat } from '@/lib/fees/receipt-repeat-rules'
import { repeatsOf } from '@/lib/fees/receipt-repeat'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as never
  if (['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER'].includes(role) || !(checkPermission(role, 'fees', 'read') || checkPermission(role, 'wallet', 'read'))) return errors.forbidden()
  const q = req.nextUrl.searchParams, invoiceId = q.get('invoiceId'), topUpId = q.get('topUpId'), ref = q.get('ref')?.slice(0, 100)
  // a child of another branch: the invoice number only, no name
  const done = async (rows: Repeat[]) => successResponse(await Promise.all(rows.map(async ({ studentId, ...r }) => ({ ...r, child: studentId && (await canSeeStudent(session.user, studentId)) ? r.child : '' }))))
  if (topUpId) {
    const t = await prisma.walletTopUp.findUnique({ where: { id: topUpId }, select: { id: true, studentId: true, proofUrl: true, remarks: true, transactionId: true } })
    if (!t) return errors.notFound('Top-up')
    if (!(await canSeeStudent(session.user, t.studentId))) return errors.forbidden()
    return done(await repeatsOf({ source: 'TOPUP', sourceId: t.id, studentId: t.studentId, url: t.proofUrl, text: `${t.transactionId ?? ''} ${t.remarks ?? ''}` }))
  }
  if (invoiceId) {
    if (!(await canSeeInvoice(session.user, invoiceId))) return errors.forbidden()
    const i = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { id: true, studentId: true, proofUrl: true, proofRemarks: true } })
    if (!i) return errors.notFound('Invoice')
    return done(await repeatsOf({ source: 'INVOICE', sourceId: i.id, studentId: i.studentId, url: ref ? null : i.proofUrl, text: ref ?? i.proofRemarks }))
  }
  if (ref) return done(await repeatsOf({ source: 'TOPUP', sourceId: '-', studentId: '-', url: null, text: ref }))
  return errors.badRequest('invoiceId, topUpId or ref')
}
