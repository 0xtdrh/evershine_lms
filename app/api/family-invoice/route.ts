/** Batch B (owner 5/12): GET ?phone= | ?guardianId= | ?studentId= — the family's open invoices on one sheet (fees:read, places). */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { canSeeStudent, requestPlaces } from '@/lib/places/server'
import { invoiceWhere } from '@/lib/places/rules'
import { prisma } from '@/lib/prisma'
import { canonicalPhone } from '@/lib/accounts/engine'
import { familySheet, FamilyInvoiceError } from '@/lib/family-invoice/engine'

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'fees', 'read')) return errors.forbidden()
  const q = req.nextUrl.searchParams
  if (q.get('late') === '1') {
    const { lateInstallmentList } = await import('@/lib/installments/engine')
    return successResponse(await lateInstallmentList(invoiceWhere(await requestPlaces(session.user))))
  }
  let guardianId = q.get('guardianId')
  if (!guardianId && q.get('phone')) guardianId = (await prisma.guardian.findFirst({ where: { phoneNumber: canonicalPhone(q.get('phone')!) ?? q.get('phone')! }, select: { id: true } }))?.id ?? null
  if (!guardianId && q.get('studentId')) {
    if (!(await canSeeStudent(session.user, q.get('studentId')!))) return errors.forbidden()
    guardianId = (await prisma.guardian.findFirst({ where: { students: { some: { id: q.get('studentId')! } } }, select: { id: true } }))?.id ?? null
  }
  if (!guardianId) return errorResponse('NOT_FOUND', 'No family with this mobile · مفيش عيلة بالموبايل ده', 404)
  try {
    const sheet = await familySheet(guardianId, { canSeeStudent: (id) => canSeeStudent(session.user, id) })
    if (!sheet.family.children.length) return errors.forbidden()
    return successResponse(sheet)
  } catch (e) {
    if (e instanceof FamilyInvoiceError) return errorResponse(e.code, e.message, e.status)
    console.error('[FAMILY_INVOICE]', e)
    return errors.internal()
  }
}
