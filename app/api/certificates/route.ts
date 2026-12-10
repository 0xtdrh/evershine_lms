/**
 * 9-ب batch 1 (10/12): GET /api/certificates — the team's certificates list (search, filters, numbers).
 * ?q=&type=&status=VALID|REVOKED&revealed=yes|no&campusId=&page=  · RBAC certificates:read, places-limited.
 * &format=xlsx (9-ب batch 4) = every matching certificate as Excel (certificates:export, recorded as a sensitive export).
 */
import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { logSensitive } from '@/lib/sensitive/engine'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { qEnum, qInt } from '@/lib/http/query'
import { listCertificates } from '@/lib/certificates/staff'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  if (!checkPermission(role, 'certificates', 'read')) return errors.forbidden()
  const sp = request.nextUrl.searchParams
  try {
    const data = await listCertificates({ id: session!.user.id as string, role: session!.user.role as string }, {
      q: sp.get('q'), type: qEnum('CertificateType', sp.get('type')) ?? null, status: sp.get('status'), revealed: sp.get('revealed'), campusId: sp.get('campusId'), held: sp.get('held'),
      page: qInt(sp.get('page'), 1, 1, 200), all: sp.get('format') === 'xlsx',
    })
    if (sp.get('format') === 'xlsx') {
      if (!checkPermission(role, 'certificates', 'export')) return errors.forbidden()
      const wb = new ExcelJS.Workbook()
      const ws = wb.addWorksheet('Certificates', { views: [{ rightToLeft: true }] })
      ws.addRow(['Number / الرقم', 'Student / الطالب', 'Reg. / القيد', 'Branch / الفرع', 'Course / الكورس', 'Title / العنوان', 'Type / النوع', 'Issued / الإصدار', 'State / الحالة', 'Copies / النسخ'])
      for (const r of data.rows) {
        const state = r.status === 'REVOKED' ? 'ملغية' : r.holdReason === 'APPROVAL' ? 'مستنية موافقة' : r.holdReason === 'INVOICE' ? 'تظهر بعد الدفع' : r.isRevealed ? 'ظاهرة' : 'مستخبية'
        ws.addRow([r.certificateNumber, r.studentName, r.registrationNumber ?? '', r.campus ?? '', r.course ?? '', r.title, r.type, new Date(r.issuedDate).toISOString().slice(0, 10), state, r.copies])
      }
      ws.getRow(1).font = { bold: true }
      ws.columns.forEach((c) => { c.width = 20 })
      await logSensitive(session!.user.id as string, 'EXPORT', null, `certificates · ${data.rows.length}`)
      const buf = await wb.xlsx.writeBuffer()
      return new NextResponse(buf as ArrayBuffer, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="certificates.xlsx"' } })
    }
    return successResponse({
      ...data,
      can: {
        update: checkPermission(role, 'certificates', 'update'),
        export: checkPermission(role, 'certificates', 'export'),
        approve: checkPermission(role, 'certificates', 'approve'),
        create: checkPermission(role, 'certificates', 'create'),
      },
    })
  } catch (err) {
    console.error('[CERTIFICATES_LIST]', err)
    return errors.internal()
  }
}
