/**
 * Owner 4/12: student rankings for the TEAM (education_stats:read; Excel = export). Students / parents never see a ranking.
 * GET ?kind=TOP|SUPPORT|IMPROVED|COMEBACK|ATTENDANCE|HOMEWORK|QUIZ|RATING|STREAK|STAMPS|STAR&limit&campusId&levelId&groupId&ageFrom&ageTo&days&format=xlsx
 */
import { NextRequest, NextResponse } from 'next/server'
import ExcelJS from 'exceljs'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { rankRows } from '@/lib/education/engine'
import { RANK_KINDS, rank, type RankKind } from '@/lib/education/rankings'
import { eduUser } from '@/lib/education/http'
import { loadPlaces, onePlace } from '@/lib/places/server'
import { starsOf } from '@/lib/education/star'
import { logSensitive } from '@/lib/sensitive/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await eduUser('read')
  if (error) return error
  try {
    const sp = request.nextUrl.searchParams
    const kind = (RANK_KINDS as readonly string[]).includes(sp.get('kind') ?? '') ? (sp.get('kind') as RankKind) : 'TOP'
    const p = await loadPlaces(user!)
    const campusId = sp.get('campusId') ? onePlace(p, sp.get('campusId')) : null
    if (sp.get('campusId') && !campusId) return errors.forbidden()
    const num = (k: string) => (sp.get(k) ? Number(sp.get(k)) : null)
    const { rows, days } = await rankRows(user!, { campusId, levelId: sp.get('levelId'), groupId: sp.get('groupId'), ageFrom: num('ageFrom'), ageTo: num('ageTo'), days: num('days') }, p)
    const list = rank(rows, kind, Number(sp.get('limit')) || 10)
    if (sp.get('format') === 'xlsx') {
      if (!checkPermission(user!.role as never, 'education_stats', 'export')) return errors.forbidden()
      const wb = new ExcelJS.Workbook(); const ws = wb.addWorksheet(kind)
      ws.addRow(['#', 'Student / الطالب', 'Reg / القيد', 'Group / الجروب', 'Branch / الفرع', 'Value / القيمة', 'Score / الدرجة', 'Before / قبل', 'Attendance %', 'Homework %', 'Quizzes %', 'Rating', 'Streak', 'Stamps'])
      for (const r of list) ws.addRow([r.place, r.name, (r as { reg?: string }).reg ?? '', r.group, r.campus, r.value, r.score, r.before, r.parts.attendance, r.parts.homework, r.parts.quiz, r.parts.rating, r.streak, r.stamps])
      ws.getRow(1).font = { bold: true }
      await logSensitive(user!.id, 'EXPORT', null, 'student rankings · ' + kind) // step 8: every export is recorded
      const buf = await wb.xlsx.writeBuffer()
      return new NextResponse(buf as ArrayBuffer, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="ranking-${kind.toLowerCase()}.xlsx"` } })
    }
    const stars = kind === 'STAR' ? [...(await starsOf()).values()] : []
    return successResponse({ kind, days, list, stars, canExport: checkPermission(user!.role as never, 'education_stats', 'export'), canApprove: checkPermission(user!.role as never, 'education_stats', 'approve') })
  } catch (e) { console.error('[EDU_RANK]', e); return errors.internal() }
}
