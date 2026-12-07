/**
 * Owner 4/12 (S300–S303): team rankings of the last finished month + the honour board.
 * GET ?month=YYYY-MM (&format=xlsx, team_rankings:export). Management (team_rankings:read) gets every list; anyone else on
 * the staff gets their own place only; families / students are refused.
 */
import { logSensitive } from '@/lib/sensitive/engine'
import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { teamRankings } from '@/lib/team/engine'
import type { Metric, Ranked } from '@/lib/team/rules'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  try {
    const data = await teamRankings(user, request.nextUrl.searchParams.get('month'))
    if (!data) return errors.forbidden()
    if (request.nextUrl.searchParams.get('format') === 'xlsx') {
      if (!data.full || !checkPermission(user.role as never, 'team_rankings', 'export')) return errors.forbidden()
      const wb = new ExcelJS.Workbook()
      const sheet = (name: string, rows: Ranked[], metrics: Metric[]) => {
        const ws = wb.addWorksheet(name.slice(0, 30))
        ws.addRow(['#', 'Name / الاسم', 'Branch / الفرع', 'Overall / الإجمالي', ...metrics.map((m) => `${m.en} / ${m.ar}`)])
        for (const r of rows) ws.addRow([r.place ?? '—', r.name, r.campus ?? '', r.score ?? '—', ...metrics.map((m) => r.values[m.key] ?? '—')])
        ws.getRow(1).font = { bold: true }
      }
      sheet('Instructors', data.instructors, data.metrics.instructors)
      for (const g of data.staff) sheet(`Staff ${g.role}`, g.rows, data.metrics.staff)
      sheet('Branches', data.branches, data.metrics.branches)
      await logSensitive(user.id, 'EXPORT', null, 'team rankings · ' + data.month) // step 8: every export is recorded
      const buf = await wb.xlsx.writeBuffer()
      return new NextResponse(buf as ArrayBuffer, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="team-rankings-${data.month}.xlsx"` } })
    }
    return successResponse({ ...data, canExport: checkPermission(user.role as never, 'team_rankings', 'export') })
  } catch (e) { console.error('[TEAM_RANK]', e); return errors.internal() }
}
