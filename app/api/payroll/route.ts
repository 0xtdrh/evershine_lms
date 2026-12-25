/** The payroll sheet of a month (?month=YYYY-MM&format=xlsx) and «approve and pay». */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { isActivePaymentMethod } from '@/lib/fees/payment-settings'
import { createBrandedWorkbook, generateExcelFilename, workbookToBuffer } from '@/lib/excel/report-generator'
import { decisionGate } from '@/lib/approvals/engine'
import { failure, gate } from '@/lib/payroll/http'
import { payMonth, paySheet } from '@/lib/payroll/engine'
import { isYm } from '@/lib/payroll/rules'

const STATE = { READY: 'جاهز', WAITING: 'مستني موافقة', PAID: 'اتصرف', NEGATIVE: 'عليه أكتر من أجره', EMPTY: 'مفيش أجر', NO_DEAL: 'من غير اتفاق' }

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams, ym = q.get('month'), excel = q.get('format') === 'xlsx'
  const g = await gate('read')
  if (g.error) return g.error
  if (!isYm(ym)) return errors.badRequest('Choose the month · اختار الشهر')
  try {
    const sheet = await paySheet(g.user, ym)
    if (!excel) return successResponse(sheet)
    const wb = await createBrandedWorkbook({
      title: `كشف المرتبات ${ym} · Payroll`, sheetName: 'Payroll',
      columns: [{ header: 'الاسم', key: 'name', width: 26 }, { header: 'التفاصيل', key: 'lines', width: 70 }, { header: 'إضافات', key: 'add', width: 14 }, { header: 'خصومات', key: 'ded', width: 14 }, { header: 'الصافي', key: 'net', width: 14 }, { header: 'الشهر اللي فات', key: 'last', width: 16 }, { header: 'على الشريك', key: 'partner', width: 14 }, { header: 'الحالة', key: 'state', width: 18 }],
      rows: sheet.rows.map((r) => ({ name: r.name, lines: r.lines.map((l) => `${l.ar} = ${l.amount}`).join(' | '), add: r.add, ded: r.ded, net: r.net, last: r.last ?? '', partner: r.partner || '', state: STATE[r.state] })),
      summaryRow: { name: 'المجموع', net: Math.round(sheet.rows.reduce((s, r) => s + Math.max(0, r.net), 0) * 100) / 100 },
    })
    return new NextResponse(new Uint8Array(await workbookToBuffer(wb)), { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${generateExcelFilename(`payroll-${ym}`)}"` } })
  } catch (e) { return failure(e) }
}

const pay = z.object({ month: z.string().refine(isYm), method: z.string().min(1).max(50), people: z.array(z.object({ userId: z.string().min(1).max(40), net: z.number() })).min(1).max(200) })
async function POST_(req: NextRequest) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = pay.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  if (!(await isActivePaymentMethod(v.data.method))) return errors.badRequest('Choose how it is paid · اختار طريقة الدفع')
  // S2683: one press is one decision, worth its total
  try { await decisionGate(g.user, { power: 'salaries:approve', kind: 'PAYROLL', amount: v.data.people.reduce((s, x) => s + Math.max(0, x.net), 0), entityType: 'PaySheet', entityId: v.data.month }) } catch (e) { return failure(e) }
  try { return successResponse(await payMonth(g.user, v.data.month, v.data.people.map((p) => ({ userId: p.userId, net: p.net })), v.data.method)) } catch (e) { return failure(e) }
}
export const POST = withMonthLock(POST_)
