/** 6-1 forms: the answers of a form (forms:read; ?format=xlsx needs forms:export). Filters: status, q, mine, page. */
import { NextRequest, NextResponse } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { listResponses } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'
import type { Answers, FormField } from '@/lib/forms/rules'
import { logSensitive } from '@/lib/sensitive/engine'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const sp = req.nextUrl.searchParams
  const xlsx = sp.get('format') === 'xlsx'
  const { error, user } = await staff(xlsx ? 'export' : 'read')
  if (error) return error
  try {
    const page = Math.max(1, Number(sp.get('page') ?? 1) || 1)
    const data = await listResponses(user!, (await params).id, {
      status: sp.get('status') || undefined, q: sp.get('q')?.slice(0, 80) || undefined, mine: sp.get('mine') === '1',
      take: xlsx ? 200 : 50, skip: xlsx ? 0 : (page - 1) * 50,
    })
    if (!xlsx) return successResponse(data)
    const ExcelJS = (await import('exceljs')).default
    const wb = new ExcelJS.Workbook()
    const ar = sp.get('lang') !== 'en'
    const ws = wb.addWorksheet(ar ? 'الردود' : 'Answers', { views: [{ rightToLeft: ar }] })
    const fields = (data.form.fields as FormField[]).filter((f) => f.type !== 'TEXT_BLOCK')
    ws.addRow([ar ? 'التاريخ' : 'Date', ar ? 'الحالة' : 'Status', ar ? 'الاسم' : 'Name', ar ? 'الموبايل' : 'Mobile', ar ? 'المصدر' : 'Source', ...fields.map((f) => (ar ? f.labelAr || f.labelEn : f.labelEn || f.labelAr))])
    const show = (f: FormField, v: unknown): string => {
      if (v == null) return ''
      if (f.type === 'REF') return data.refNames[String(v)] ?? String(v)
      if (f.type === 'CONTACT') { const c = v as Record<string, string>; return [c.firstName, c.lastName, c.phone, c.email].filter(Boolean).join(' · ') }
      if (f.type === 'CHILDREN') return (v as { firstName?: string; dob?: string }[]).map((c) => `${c.firstName ?? ''}${c.dob ? ` (${c.dob})` : ''}`).join('، ')
      const label = (id: string) => { const o = f.options?.find((x) => x.id === id); return o ? (ar ? o.labelAr || o.labelEn : o.labelEn || o.labelAr) : id }
      if (Array.isArray(v)) return v.map((x) => label(String(x))).join('، ')
      if (f.type === 'SINGLE' || f.type === 'IMAGE_CHOICE') return label(String(v))
      if (typeof v === 'boolean') return v ? (ar ? 'أيوه' : 'Yes') : (ar ? 'لأ' : 'No')
      return String(v)
    }
    for (const r of data.rows) ws.addRow([new Date(r.createdAt).toISOString().slice(0, 16).replace('T', ' '), r.status, r.name ?? '', r.phone ?? '', r.source ?? '', ...fields.map((f) => show(f, (r.answers as Answers)[f.id]))])
    ws.getRow(1).font = { bold: true }
    await logSensitive(user!.id, 'EXPORT', null, 'form answers · ' + (await params).id) // step 8: every export is recorded
    const buf = await wb.xlsx.writeBuffer()
    return new NextResponse(buf as ArrayBuffer, { headers: { 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': 'attachment; filename="form-answers.xlsx"' } })
  } catch (e) { return fail(e) }
}
