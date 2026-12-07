/**
 * GET /api/profitability?month=YYYY-MM&dim=group|branch|course|level|track|instructor|partner|mode|age|daytime|source
 *   (&campusId=)(&lang=ar|en)(&trend=1)(&format=xlsx) — step 4 (owner 4/12): profit of every group / branch / course …
 * RBAC business_growth:read (export for Excel). Places follow the person; a branch manager sees income only.
 */
import { logSensitive } from '@/lib/sensitive/engine'
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { profitReport, profitTrend, thisMonth, type Dim } from '@/lib/profit/engine'
import { howText } from '@/lib/profit/rules'
import { createBrandedWorkbook } from '@/lib/excel/report-generator'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'read')) return errors.forbidden()
  const sp = request.nextUrl.searchParams
  const user = { id: session.user.id, role }
  const lang = sp.get('lang') === 'en' ? 'en' : 'ar'
  try {
    const data = await profitReport(user, { month: sp.get('month') ?? undefined, dim: (sp.get('dim') ?? undefined) as Dim | undefined, lang, campusId: sp.get('campusId') || null })
    if (!data) return errors.badRequest('Bad month')
    if (sp.get('format') !== 'xlsx') {
      const trend = sp.get('trend') === '1' ? await profitTrend(user, data.month, lang) : null
      return successResponse({ ...data, trend, canEdit: data.companyMoney && checkPermission(role, 'business_growth', 'update') })
    }
    if (!checkPermission(role, 'business_growth', 'export')) return errors.forbidden()
    const money = data.companyMoney
    const wb = await createBrandedWorkbook({
      title: 'Profitability', subtitle: `${data.month} · ${data.dim}`, sheetName: 'Rows',
      columns: [
        { header: 'Name', key: 'label', width: 28 }, { header: 'Branch', key: 'branch', width: 16 }, { header: 'Income', key: 'income', width: 12 },
        ...(money ? [{ header: 'Costs', key: 'costs', width: 12 }, { header: 'Profit', key: 'profit', width: 12 }, { header: 'Margin %', key: 'margin', width: 10 }, { header: 'Break-even students', key: 'breakEven', width: 12 }] : []),
        { header: 'Students', key: 'students', width: 9 }, { header: 'Sessions', key: 'sessions', width: 9 }, { header: 'Hours', key: 'hours', width: 8 },
      ],
      rows: data.rows.map((r) => ({ label: r.label, branch: r.branch ?? '', income: r.income, costs: r.costs, profit: r.profit, margin: r.margin ?? '', breakEven: r.breakEven ?? '', students: r.students, sessions: r.sessions, hours: r.hours })),
    })
    if (money) {
      const ws = wb.addWorksheet('Cost details')
      ws.addRow(['Name', 'Kind', 'Item', 'Amount', 'How']).font = { bold: true }
      for (const r of data.rows) for (const l of r.lines) ws.addRow([r.label, l.kind, l.label, l.amount, howText(l, lang)])
      ws.columns.forEach((c) => { c.width = 22 })
    }
    await logSensitive(user.id, 'EXPORT', null, 'profitability · ' + data.month) // step 8: every export is recorded
    const buf = await wb.xlsx.writeBuffer()
    return new NextResponse(Buffer.from(buf as ArrayBuffer), {
      headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="profitability-${data.month}-${data.dim}.xlsx"` },
    })
  } catch (e) {
    console.error('profitability failed', e)
    return errors.internal()
  }
}
