/**
 * X01 (owner 29/11): merging two records of one child. Pure rules: ./merge-rules.ts.
 *   - possibleDuplicates: pairs inside the person's places (same name + birth date / parent phone).
 *   - previewMerge: what moves, what clashes, what stops it.
 *   - requestMerge: the secretary asks (student_merge:create); a person with student_merge:approve merges at once.
 *   - decideMerge: a manager approves / rejects. markNotSame: «not the same child» (never suggested again).
 * The merge itself moves EVERY row that points at the copy (found from the database's own column list, so new tables
 * are included automatically), joins the parents, fills the kept record's empty fields, then removes the copy and
 * switches its sign-in off. Rows that would clash (the same day / the same lesson twice) keep the kept record's row;
 * money rows never clash silently: the merge stops instead.
 */

import { accountName } from '@/lib/staff/account-name'
import { withNamedLock } from '@/lib/db/named-lock'
import { Prisma, type Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { canSeeStudent, requestPlaces } from '@/lib/places/server'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { findPairs, fillFromCopy, isMoneyTable, pairKey, suggestKeep, type MergeCandidate } from './merge-rules'

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; status?: number; message?: string; value?: T }
const fail = (status: number, message: string) => ({ ok: false, status, message })
const can = (u: User, a: 'create' | 'read' | 'approve') => checkPermission(u.role as Role, 'student_merge', a)

const CAND_SELECT = {
  id: true, firstName: true, lastName: true, registrationNumber: true, dateOfBirth: true, createdAt: true, enrollmentStatus: true,
  phoneNumber: true, fatherPhoneNumber: true, emergencyContact: true, campus: { select: { name: true } },
  guardians: { select: { phoneNumber: true } },
  _count: { select: { enrollments: true, feeInvoices: true, attendance: true } },
} satisfies Prisma.StudentSelect

type CandRow = Prisma.StudentGetPayload<{ select: typeof CAND_SELECT }>
const toCand = (r: CandRow): MergeCandidate => ({
  id: r.id, firstName: r.firstName, lastName: r.lastName, registrationNumber: r.registrationNumber, dateOfBirth: r.dateOfBirth, createdAt: r.createdAt,
  campus: r.campus?.name ?? null, status: String(r.enrollmentStatus),
  phones: [r.phoneNumber, r.fatherPhoneNumber, r.emergencyContact, ...r.guardians.map((g) => g.phoneNumber)],
  weight: r._count.enrollments * 10 + r._count.feeInvoices * 5 + r._count.attendance,
})

async function skipKeys() {
  const rows = await prisma.studentMerge.findMany({ where: { status: { in: ['NOT_SAME', 'PENDING'] } }, select: { keepId: true, dupId: true } })
  return new Set(rows.map((r) => pairKey(r.keepId, r.dupId)))
}

export async function possibleDuplicates(user: User) {
  if (!can(user, 'read')) return fail(403, 'Not allowed · مش من صلاحيتك')
  const places = await requestPlaces(user as never)
  const { studentWhere } = await import('@/lib/places/rules')
  const rows = await prisma.student.findMany({ where: studentWhere(places as never), select: CAND_SELECT, take: 20000 })
  const pairs = findPairs(rows.map(toCand), await skipKeys())
  return { ok: true, value: pairs.map((p) => ({ ...suggestKeep(p.a, p.b), level: p.level, key: p.key })) }
}

/** Every (table, column) that points at a student — from the database itself, so a new table is never forgotten. */
let colsCache: { t: string; c: string }[] | null = null
async function studentColumns() {
  if (colsCache) return colsCache
  const fk = await prisma.$queryRaw<{ t: string; c: string }[]>(Prisma.sql`
    SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND REFERENCED_TABLE_NAME IN ('Student', 'student') AND REFERENCED_COLUMN_NAME = 'id'`)
  const named = await prisma.$queryRaw<{ t: string; c: string }[]>(Prisma.sql`
    SELECT TABLE_NAME AS t, COLUMN_NAME AS c FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = DATABASE() AND COLUMN_NAME = 'studentId'`)
  const seen = new Set<string>()
  const out: { t: string; c: string }[] = []
  for (const r of [...fk, ...named]) {
    const t = String(r.t), c = String(r.c), k = `${t.toLowerCase()}.${c.toLowerCase()}`
    if (seen.has(k) || ['student', 'studentmerge'].includes(t.toLowerCase())) continue
    seen.add(k)
    out.push({ t, c })
  }
  colsCache = out
  return out
}
const q = (s: string) => `\`${s.replace(/`/g, '')}\``

/** Rows of the copy that could NOT move because the kept record has the same one (a unique key). */
async function clashes(keepId: string, dupId: string) {
  const out: { table: string; rows: number }[] = []
  const uniq = await prisma.$queryRaw<{ t: string; i: string; c: string; s: number }[]>(Prisma.sql`
    SELECT TABLE_NAME AS t, INDEX_NAME AS i, COLUMN_NAME AS c, SEQ_IN_INDEX AS s FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE() AND NON_UNIQUE = 0 AND INDEX_NAME <> 'PRIMARY' ORDER BY TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX`)
  const idx = new Map<string, { t: string; cols: string[] }>()
  for (const u of uniq) {
    const k = `${u.t}.${u.i}`
    const x = idx.get(k) ?? { t: String(u.t), cols: [] }
    x.cols.push(String(u.c))
    idx.set(k, x)
  }
  for (const { t, c } of await studentColumns()) {
    for (const ix of idx.values()) {
      if (ix.t.toLowerCase() !== t.toLowerCase() || !ix.cols.some((x) => x.toLowerCase() === c.toLowerCase())) continue
      if (ix.cols.length === 1) continue // a column unique by itself (one row per student): handled as a clash below if both have it
      const others = ix.cols.filter((x) => x.toLowerCase() !== c.toLowerCase())
      const on = others.map((o) => `d.${q(o)} <=> k.${q(o)}`).join(' AND ')
      const n = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM ${q(t)} d JOIN ${q(t)} k ON ${on} WHERE d.${q(c)} = ? AND k.${q(c)} = ?`, dupId, keepId)
      const rows = Number(n[0]?.n ?? 0)
      if (rows) out.push({ table: t, rows })
    }
    // single-column unique (e.g. one profile per student)
    for (const ix of idx.values()) {
      if (ix.t.toLowerCase() !== t.toLowerCase() || ix.cols.length !== 1 || ix.cols[0].toLowerCase() !== c.toLowerCase()) continue
      const n = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT (SELECT COUNT(*) FROM ${q(t)} WHERE ${q(c)} = ?) * (SELECT COUNT(*) FROM ${q(t)} WHERE ${q(c)} = ?) AS n`, dupId, keepId)
      const rows = Number(n[0]?.n ?? 0)
      if (rows) out.push({ table: t, rows })
    }
  }
  return out
}

export interface MergePreview {
  keep: { id: string; name: string; reg: string; campus: string | null; status: string }
  dup: { id: string; name: string; reg: string; campus: string | null; status: string }
  moves: { table: string; rows: number }[]
  clashes: { table: string; rows: number }[]
  blockers: string[]
  fill: string[]
}

export async function previewMerge(user: User, keepId: string, dupId: string): Promise<Outcome<MergePreview>> {
  if (!can(user, 'read') && !can(user, 'create')) return fail(403, 'Not allowed · مش من صلاحيتك')
  if (keepId === dupId) return fail(400, 'Choose two different students · اختار طالبين مختلفين')
  if (!(await canSeeStudent(user as never, keepId)) || !(await canSeeStudent(user as never, dupId))) return fail(404, 'Student not found · الطالب مش موجود')
  const [k, d] = await Promise.all([prisma.student.findUnique({ where: { id: keepId }, include: { campus: { select: { name: true } } } }), prisma.student.findUnique({ where: { id: dupId }, include: { campus: { select: { name: true } } } })])
  if (!k || !d) return fail(404, 'Student not found · الطالب مش موجود')
  const moves: { table: string; rows: number }[] = []
  for (const { t, c } of await studentColumns()) {
    const n = await prisma.$queryRawUnsafe<{ n: bigint }[]>(`SELECT COUNT(*) AS n FROM ${q(t)} WHERE ${q(c)} = ?`, dupId)
    const rows = Number(n[0]?.n ?? 0)
    if (rows) moves.push({ table: t, rows })
  }
  const cl = await clashes(keepId, dupId)
  const blockers: string[] = []
  // both in the same group at the same time: one place must be left first (else two seats + two invoices)
  const both = await prisma.$queryRaw<{ n: bigint }[]>(Prisma.sql`
    SELECT COUNT(*) AS n FROM StudentEnrollment a JOIN StudentEnrollment b ON a.classSectionId = b.classSectionId
    WHERE a.studentId = ${keepId} AND b.studentId = ${dupId}`)
  if (Number(both[0]?.n ?? 0)) blockers.push('Both records are in the same group: withdraw the copy from it first · الاتنين في نفس الجروب: خرّج النسخة التانية منه الأول')
  for (const c of cl) if (isMoneyTable(c.table)) blockers.push(`Money rows clash in ${c.table}: ask the accountant to fix them first · فيه فلوس متكررة في ${c.table}: المحاسب يظبطها الأول`)
  // X02 (owner): one mother + one father per child — after the merge the parents of both records are joined
  const parents = await prisma.guardian.findMany({ where: { selfAccount: false, students: { some: { id: { in: [keepId, dupId] } } } }, select: { id: true, relationship: true, firstName: true } })
  const { parentRole } = await import('@/lib/family/co-parent-rules')
  const roles = parents.map((g) => parentRole(g.relationship))
  if (roles.filter((r) => r === 'MOTHER').length > 1 || roles.filter((r) => r === 'FATHER').length > 1 || parents.length > 2) {
    blockers.push(`After the merge the child would have ${parents.length} parent accounts (${parents.map((g) => g.firstName).join(', ')}): unlink the extra one first · بعد الدمج الطفل هيبقى عنده ${parents.length} حسابات أولياء أمور (${parents.map((g) => g.firstName).join('، ')}): شيل الزيادة الأول (أم واحدة وأب واحد)`)
  }
  const pending = await prisma.onlinePayment.count({ where: { studentId: dupId, status: 'PENDING' } }).catch(() => 0)
  if (pending) blockers.push('The copy has an online payment in progress: wait until it finishes · النسخة التانية عليها دفع أونلاين لسه شغال: استنى لما يخلص')
  const fill = Object.keys(fillFromCopy(k as never, d as never))
  const brief = (s: typeof k) => ({ id: s.id, name: `${s.firstName} ${s.lastName}`, reg: s.registrationNumber, campus: s.campus?.name ?? null, status: String(s.enrollmentStatus) })
  return { ok: true, value: { keep: brief(k), dup: brief(d), moves, clashes: cl, blockers, fill } }
}

/** The merge itself (one transaction). Returns rows moved / dropped per table. */
async function runMerge(keepId: string, dupId: string) {
  const [k, d] = await Promise.all([prisma.student.findUnique({ where: { id: keepId } }), prisma.student.findUnique({ where: { id: dupId } })])
  if (!k || !d) throw new Error('missing student')
  const cols = await studentColumns()
  const fill = fillFromCopy(k as never, d as never)
  return prisma.$transaction(async (tx) => {
    const moved: Record<string, number> = {}, dropped: Record<string, number> = {}
    for (const { t, c } of cols) {
      const m = await tx.$executeRawUnsafe(`UPDATE IGNORE ${q(t)} SET ${q(c)} = ? WHERE ${q(c)} = ?`, keepId, dupId)
      if (m) moved[t] = (moved[t] ?? 0) + m
      const left = await tx.$executeRawUnsafe(`DELETE FROM ${q(t)} WHERE ${q(c)} = ?`, dupId)
      if (left) {
        if (isMoneyTable(t)) throw new Error(`money rows clash in ${t}`)
        dropped[t] = (dropped[t] ?? 0) + left
      }
    }
    if (Object.keys(fill).length) await tx.student.update({ where: { id: keepId }, data: fill as never })
    await tx.$executeRawUnsafe(`DELETE FROM ${q('Student')} WHERE id = ?`, dupId)
    // the copy cannot sign in any more; its e-mail is freed (it is built from the registration number)
    await tx.user.update({ where: { id: d.userId }, data: { isActive: false, sessionsRevokedAt: new Date(), email: `merged.${d.userId}@merged.technova.local` } }).catch(() => null)
    return { moved, dropped, filled: Object.keys(fill), dupUserId: d.userId }
  }, { timeout: 60_000 })
}

async function doMerge(id: string, deciderId: string) {
  return withNamedLock('tn-student-merge', () => doMergeOnce(id, deciderId), () => fail(409, 'Another merge is running, try again · فيه دمج شغال دلوقتي، جرّب تاني'), 60)
}

async function doMergeOnce(id: string, deciderId: string) {
  const r = await prisma.studentMerge.findUnique({ where: { id } })
  if (!r) return fail(404, 'Request not found')
  if (r.status !== 'PENDING') return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
  try {
    const result = await runMerge(r.keepId, r.dupId)
    await prisma.studentMerge.update({ where: { id }, data: { status: 'DONE', decidedById: deciderId, decidedAt: new Date(), result: result as never } })
    // other open requests that named the removed copy can no longer run
    await prisma.studentMerge.updateMany({ where: { id: { not: id }, status: 'PENDING', OR: [{ keepId: r.dupId }, { dupId: r.dupId }] }, data: { status: 'FAILED', decisionNote: 'The record was merged in another request · السجل اتدمج في طلب تاني' } })
    return { ok: true, value: { id, status: 'DONE', result } }
  } catch (e) {
    await prisma.studentMerge.update({ where: { id }, data: { status: 'FAILED', decidedById: deciderId, decidedAt: new Date(), decisionNote: String((e as Error).message).slice(0, 290) } })
    return fail(409, 'The merge did not go through, nothing was changed · الدمج ماتمّش ومفيش حاجة اتغيرت')
  }
}

export async function requestMerge(user: User, input: { keepId: string; dupId: string; reason?: string | null }): Promise<Outcome<{ id: string; status: string }>> {
  if (!can(user, 'create')) return fail(403, 'You cannot ask for a merge · مش من صلاحيتك تطلب دمج')
  const p = await previewMerge(user, input.keepId, input.dupId)
  if (!p.ok || !p.value) return p as never
  if (p.value.blockers.length) return fail(409, p.value.blockers.join(' — '))
  const open = await prisma.studentMerge.findFirst({ where: { status: 'PENDING', OR: [{ keepId: { in: [input.keepId, input.dupId] } }, { dupId: { in: [input.keepId, input.dupId] } }] } })
  if (open) return fail(409, 'There is already a merge request for one of them · فيه طلب دمج مفتوح لواحد منهم')
  const st = await prisma.student.findUnique({ where: { id: input.keepId }, select: { campusId: true } })
  const r = await prisma.studentMerge.create({
    data: {
      keepId: input.keepId, dupId: input.dupId, reason: input.reason?.trim() || null, keepName: p.value.keep.name, dupName: p.value.dup.name,
      keepReg: p.value.keep.reg, dupReg: p.value.dup.reg, campusId: st?.campusId ?? null, requestedById: user.id, preview: { moves: p.value.moves, clashes: p.value.clashes } as never,
    },
  })
  // owner: the secretary asks, a manager approves — a manager's own request is done at once
  if (can(user, 'approve')) return (await doMerge(r.id, user.id)) as never
  await notifyUsers(await usersWithPermission('student_merge', 'approve', st?.campusId), 'STUDENT_MERGE', {
    title: 'A merge waits for you', titleAr: 'طلب دمج مستني موافقتك',
    message: `${p.value.dup.name} (${p.value.dup.reg}) → ${p.value.keep.name} (${p.value.keep.reg})`,
    messageAr: `${p.value.dup.name} (${p.value.dup.reg}) ← يتدمج في ${p.value.keep.name} (${p.value.keep.reg})`, relatedId: r.id,
  })
  return { ok: true, value: { id: r.id, status: 'PENDING' } }
}

export async function decideMerge(user: User, id: string, approve: boolean, note?: string | null): Promise<Outcome<unknown>> {
  if (!can(user, 'approve')) return fail(403, 'Only a manager approves a merge · الموافقة على الدمج للمدير بس')
  const r = await prisma.studentMerge.findUnique({ where: { id } })
  if (!r || !(await canSeeStudent(user as never, r.keepId))) return fail(404, 'Request not found')
  if (r.status !== 'PENDING') return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
  if (!approve) {
    const claimed = await prisma.studentMerge.updateMany({ where: { id, status: 'PENDING' }, data: { status: 'REJECTED', decidedById: user.id, decidedAt: new Date(), decisionNote: note?.trim() || null } })
    if (claimed.count !== 1) return fail(409, 'This request is already decided · الطلب ده اتقرر خلاص')
    await notifyUsers([r.requestedById], 'STUDENT_MERGE', { title: 'Merge rejected', titleAr: 'طلب الدمج اترفض', message: `${r.dupName} → ${r.keepName}${note ? `: ${note}` : ''}`, messageAr: `${r.dupName} ← ${r.keepName}${note ? `: ${note}` : ''}`, relatedId: id })
    return { ok: true, value: { id, status: 'REJECTED' } }
  }
  const p = await previewMerge(user, r.keepId, r.dupId)
  if (!p.ok || !p.value) return p as never
  if (p.value.blockers.length) return fail(409, p.value.blockers.join(' — '))
  const out = await doMerge(id, user.id)
  if (out.ok) await notifyUsers([r.requestedById], 'STUDENT_MERGE', { title: 'Merge done', titleAr: 'الدمج اتعمل', message: `${r.dupName} (${r.dupReg}) is now ${r.keepName} (${r.keepReg})`, messageAr: `${r.dupName} (${r.dupReg}) بقى ${r.keepName} (${r.keepReg})`, relatedId: id })
  return out as never
}

export async function markNotSame(user: User, aId: string, bId: string): Promise<Outcome> {
  if (!can(user, 'create')) return fail(403, 'Not allowed · مش من صلاحيتك')
  if (!(await canSeeStudent(user as never, aId)) || !(await canSeeStudent(user as never, bId))) return fail(404, 'Student not found · الطالب مش موجود')
  const [a, b] = await Promise.all([prisma.student.findUnique({ where: { id: aId } }), prisma.student.findUnique({ where: { id: bId } })])
  if (!a || !b) return fail(404, 'Student not found · الطالب مش موجود')
  await prisma.studentMerge.create({ data: { keepId: aId, dupId: bId, status: 'NOT_SAME', keepName: `${a.firstName} ${a.lastName}`, dupName: `${b.firstName} ${b.lastName}`, keepReg: a.registrationNumber, dupReg: b.registrationNumber, campusId: a.campusId, requestedById: user.id, decidedById: user.id, decidedAt: new Date() } })
  return { ok: true }
}

export async function listMerges(user: User, status: 'PENDING' | 'DONE' | 'ALL' = 'ALL') {
  if (!can(user, 'read')) return []
  const places = await requestPlaces(user as never)
  const rows = await prisma.studentMerge.findMany({ where: status === 'ALL' ? { status: { not: 'NOT_SAME' } } : { status }, orderBy: { createdAt: 'desc' }, take: 200 })
  const all = (places as { all?: boolean }).all
  const ids = all ? null : new Set((places as { campusIds?: string[] }).campusIds ?? [])
  const users = await prisma.user.findMany({ where: { id: { in: [...new Set(rows.flatMap((r) => [r.requestedById, r.decidedById].filter(Boolean) as string[]))] } }, select: { id: true, displayName: true, email: true } })
  const nameOf = new Map(users.map((u) => [u.id, accountName(u)]))
  return rows.filter((r) => !ids || !r.campusId || ids.has(r.campusId)).map((r) => ({ ...r, requestedBy: nameOf.get(r.requestedById) ?? null, decidedBy: r.decidedById ? nameOf.get(r.decidedById) ?? null : null }))
}

export async function pendingMergeCount(user: User) {
  if (!can(user, 'approve')) return 0
  return (await listMerges(user, 'PENDING')).length
}
