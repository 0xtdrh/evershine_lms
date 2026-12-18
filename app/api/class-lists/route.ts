/**
 * Schools pack part B (owner 16/12) — a school's class list into its classes.
 * POST multipart { campusId, chosenClass?, text?, file* }      → preview (nothing written)
 * POST json { step: 'group', campusId, className, levelId, programmeId? } → a group for a class that has none
 * POST json { step: 'commit', campusId, classGroups, rows[≤25] } → save a batch (the screen sends batches)
 * Who: students:create + the place is one of the person's places. TechNova staff only (the school never sees matches).
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { loadPlaces } from '@/lib/places/server'
import { prisma } from '@/lib/prisma'
import { callRoute } from '@/lib/api/call-route'
import { readListFile, ListFileError } from '@/lib/class-lists/read'
import { tableFromText, type Table } from '@/lib/class-lists/rules'
import { commitList, previewList, COMMIT_BATCH, type CommitRow } from '@/lib/class-lists/engine'
import { POST as groupsPost } from '@/app/api/groups/route'
import { POST as joinPost } from '@/app/api/groups/[id]/students/route'

export const maxDuration = 60

async function placeOk(user: { id: string; role: string }, campusId: string) {
  if (!campusId) return false
  const p = await loadPlaces(user as never)
  return p.all || p.campusIds.includes(campusId)
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const denied = requirePermission(session.user.role, 'students', 'create')
  if (denied) return denied
  const user = session.user
  const type = request.headers.get('content-type') ?? ''

  // ── preview: files and / or pasted text ──
  if (type.includes('multipart/form-data')) {
    let form: FormData
    try { form = await request.formData() } catch { return errors.badRequest('Attach the list · ارفع الكشف') }
    const campusId = String(form.get('campusId') ?? '')
    if (!(await placeOk(user, campusId))) return errors.forbidden()
    const tables: Table[] = []
    try {
      for (const f of form.getAll('file')) {
        if (typeof f === 'string' || typeof (f as File).arrayBuffer !== 'function') continue
        const file = f as File
        tables.push(...(await readListFile(file.name, new Uint8Array(await file.arrayBuffer()))))
      }
    } catch (e) {
      if (e instanceof ListFileError) return errors.badRequest(e.message)
      throw e
    }
    const text = String(form.get('text') ?? '').trim()
    if (text) tables.push(tableFromText(text.slice(0, 100_000), 'paste'))
    if (!tables.length) return errors.badRequest('Attach a file or paste the names · ارفع ملف أو الصق الأسامي')
    const chosen = String(form.get('chosenClass') ?? '').trim() || null
    const out = await previewList(campusId, tables, chosen)
    if (out.rows.length > 1500) return errors.badRequest('More than 1500 children in one upload — send it class by class · أكتر من 1500 طفل مرة واحدة — ابعته فصل فصل')
    return successResponse(out)
  }

  let b: Record<string, unknown>
  try { b = await request.json() } catch { return errors.badRequest('Bad request') }
  const campusId = String(b.campusId ?? '')
  if (!(await placeOk(user, campusId))) return errors.forbidden()
  const origin = request.nextUrl.origin
  const cookie = request.headers.get('cookie') ?? ''

  // ── a group for a class that has none (the same route the Groups screen uses) ──
  if (b.step === 'group') {
    const className = String(b.className ?? '').trim().slice(0, 60)
    // S1131: no level chosen → the programme's plan gives it (the class's school year, else «every class»)
    if (className && (typeof b.levelId !== 'string' || !b.levelId) && typeof b.programmeId === 'string' && b.programmeId) {
      const prog = await prisma.partnerProgramme.findUnique({ where: { id: b.programmeId }, select: { plan: true } })
      const { asPlan, guessGrade, levelFor } = await import('@/lib/partners/programme-plan')
      const plan = asPlan(prog?.plan)
      const grade = typeof b.grade === 'string' && b.grade ? b.grade : guessGrade(plan, className)
      const lv = levelFor(plan, grade)
      if (lv) { b.levelId = lv; if (grade && b.grade === undefined) b.grade = grade }
    }
    if (!className || typeof b.levelId !== 'string' || !b.levelId) return errors.badRequest('Choose the level of the class · اختار مستوى الفصل')
    // S1131: a programme with a plan allows only its levels
    if (typeof b.programmeId === 'string' && b.programmeId) {
      const p = await (await import('@/lib/partner-portal/staff')).programmeLevelProblem(b.programmeId, b.levelId)
      if (p) return errors.badRequest(p)
    }
    const r = await callRoute(groupsPost as never, origin, cookie, '/api/groups', 'POST', { campusId, className, sectionName: 'A', levelId: b.levelId })
    if (!r.ok) return errors.badRequest(r.message)
    const groupId = String(r.data?.id ?? '')
    if (groupId && typeof b.programmeId === 'string' && b.programmeId) {
      const c = await prisma.campus.findUnique({ where: { id: campusId }, select: { partnerId: true } })
      if (c?.partnerId) await (await import('@/lib/partner-portal/staff')).setGroupProgramme(c.partnerId, groupId, b.programmeId, typeof b.grade === 'string' ? b.grade : undefined)
    }
    return successResponse({ id: groupId })
  }

  // ── save a batch ──
  if (b.step === 'commit') {
    const rows = (Array.isArray(b.rows) ? b.rows : []).slice(0, COMMIT_BATCH) as (CommitRow & { line: number })[]
    const classGroups = (b.classGroups && typeof b.classGroups === 'object' ? b.classGroups : {}) as Record<string, string>
    const join = async (studentId: string, groupId: string) => {
      const r = await callRoute(joinPost as never, origin, cookie, `/api/groups/${groupId}/students`, 'POST', { studentId }, { id: groupId })
      return { ok: r.ok, message: r.message, waiting: !!r.data?.waitlisted || !!r.data?.awaitingPayment }
    }
    return successResponse({ results: await commitList(campusId, rows, classGroups, join) })
  }
  return errors.badRequest('Unknown step')
}
