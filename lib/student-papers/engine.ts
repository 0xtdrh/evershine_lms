/**
 * RL06 + NG25 (owner 15/12): papers in a student's file. Office: RBAC `student_papers` + the student's place.
 * Family: their own child, only papers marked `familyVisible`, and only when the branch did not switch off the «requests» area
 * for this parent (separated parents). Every open and every change is written in the audit log.
 */
import { prisma } from '@/lib/prisma'
import { checkPermission, type Action } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { notifyFamilies } from '@/lib/notifications/events'
import { staffNames } from '@/lib/contacts/contact-log'
import { checkPaper, defaultFamilyVisible, PAPER_AR, type PaperKind } from './rules'

type Who = { id: string; role: string }
export class PaperError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const FAMILY = new Set(['PARENT', 'GUARDIAN'])
const LIST = { id: true, kind: true, title: true, fileName: true, mime: true, size: true, familyVisible: true, uploadedById: true, createdAt: true } as const

async function officeGate(who: Who, studentId: string, action: Action) {
  if (!checkPermission(who.role, 'student_papers', action)) throw new PaperError('FORBIDDEN', 'You do not have permission for student papers · مالكش صلاحية على أوراق الطلاب', 403)
  if (!(await canSeeStudent(who, studentId))) throw new PaperError('NOT_FOUND', 'Student not found · الطالب مش موجود', 404)
}

async function familyChildIds(who: Who): Promise<string[]> {
  if (!FAMILY.has(who.role)) return []
  return (await getChildrenForGuardianUser(who.id, 'REQUESTS')).map((s) => s.id)
}

async function log(who: Who, action: string, id: string, changes: Record<string, unknown>) {
  await prisma.auditLog.create({ data: { userId: who.id, action, entityType: 'StudentPaper', entityId: id, changes: changes as never } }).catch(() => undefined)
}

/** The office list of one student (with who uploaded each paper, by name). */
export async function listPapers(who: Who, studentId: string) {
  await officeGate(who, studentId, 'read')
  const rows = await prisma.studentPaper.findMany({ where: { studentId }, select: LIST, orderBy: { createdAt: 'desc' } })
  const nameOf = await staffNames([...new Set(rows.map((r) => r.uploadedById))])
  return {
    papers: rows.map((r) => ({ ...r, uploadedBy: nameOf.get(r.uploadedById) ?? null })),
    can: { add: checkPermission(who.role, 'student_papers', 'create'), share: checkPermission(who.role, 'student_papers', 'update'), remove: checkPermission(who.role, 'student_papers', 'delete') },
  }
}

export async function addPaper(who: Who, studentId: string, input: { kind?: string | null; title?: string | null; fileName?: string | null; mime?: string | null; familyVisible?: boolean | null; bytes: Buffer }) {
  await officeGate(who, studentId, 'create')
  const c = checkPaper({ ...input, bytes: new Uint8Array(input.bytes) })
  if (c.ok === false) throw new PaperError(c.code, c.message)
  const visible = input.familyVisible ?? defaultFamilyVisible(c.kind)
  // «show to the parent» is a change of its own (update); someone who may only upload keeps the paper hidden
  const familyVisible = visible && checkPermission(who.role, 'student_papers', 'update')
  const row = await prisma.studentPaper.create({
    data: { studentId, kind: c.kind, title: c.title, fileName: c.fileName, mime: c.mime, size: input.bytes.length, data: input.bytes, familyVisible, uploadedById: who.id },
    select: LIST,
  })
  await log(who, 'CREATE', row.id, { student: studentId, kind: c.kind, title: c.title, familyVisible })
  if (familyVisible) await tellFamily(studentId, c.kind, c.title)
  return row
}

async function tellFamily(studentId: string, kind: PaperKind, title: string) {
  await notifyFamilies([studentId], 'STUDENT_PAPER', (s) => ({
    title: 'A new paper in the file', message: `${title} for ${s.firstName} is in the file now — open it from «My children».`,
    titleAr: 'ورقة جديدة في الملف', messageAr: `«${title}» بتاعة ${s.firstName} بقت في ملفه — افتحها من «أولادي».`,
    relatedId: studentId,
  }))
  void kind
}

/** «show to the parent» on / off, or a new title. */
export async function updatePaper(who: Who, studentId: string, id: string, patch: { familyVisible?: unknown; title?: unknown }) {
  await officeGate(who, studentId, 'update')
  const old = await prisma.studentPaper.findFirst({ where: { id, studentId }, select: { id: true, kind: true, title: true, familyVisible: true } })
  if (!old) throw new PaperError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
  const data: { familyVisible?: boolean; title?: string } = {}
  if (typeof patch.familyVisible === 'boolean') data.familyVisible = patch.familyVisible
  if (typeof patch.title === 'string') {
    const t = patch.title.replace(/\s+/g, ' ').trim().slice(0, 160)
    if (!t) throw new PaperError('BAD_TITLE', 'Write a name for the paper · اكتب اسم للورقة')
    data.title = t
  }
  const row = await prisma.studentPaper.update({ where: { id }, data, select: LIST })
  await log(who, 'UPDATE', id, { student: studentId, from: { familyVisible: old.familyVisible, title: old.title }, to: data })
  if (data.familyVisible && !old.familyVisible) await tellFamily(studentId, old.kind as PaperKind, row.title)
  return row
}

export async function removePaper(who: Who, studentId: string, id: string) {
  await officeGate(who, studentId, 'delete')
  const n = await prisma.studentPaper.deleteMany({ where: { id, studentId } })
  if (!n.count) throw new PaperError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
  await log(who, 'DELETE', id, { student: studentId })
  return { removed: true }
}

/** Open one paper: the office (read), or the family for a paper shown to them. */
export async function openPaper(who: Who, studentId: string, id: string) {
  if (FAMILY.has(who.role)) {
    if (!(await familyChildIds(who)).includes(studentId)) throw new PaperError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
    const p = await prisma.studentPaper.findFirst({ where: { id, studentId, familyVisible: true } })
    if (!p) throw new PaperError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
    await log(who, 'READ', id, { student: studentId, by: 'FAMILY' })
    return p
  }
  await officeGate(who, studentId, 'read')
  const p = await prisma.studentPaper.findFirst({ where: { id, studentId } })
  if (!p) throw new PaperError('NOT_FOUND', 'Paper not found · الورقة مش موجودة', 404)
  await log(who, 'READ', id, { student: studentId })
  return p
}

/** «My children»: the papers shown to this parent, per child. */
export async function familyPapers(who: Who) {
  const ids = await familyChildIds(who)
  if (!ids.length) return []
  const rows = await prisma.studentPaper.findMany({
    where: { studentId: { in: ids }, familyVisible: true },
    select: { id: true, studentId: true, kind: true, title: true, mime: true, size: true, createdAt: true },
    orderBy: { createdAt: 'desc' },
  })
  return rows.map((r) => ({ ...r, kindAr: PAPER_AR[r.kind as PaperKind] ?? r.kind }))
}
