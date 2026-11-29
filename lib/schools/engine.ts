/**
 * 9-ج student schools (owner 28/11) — engine (server-only). Pure rules: ./rules.ts.
 * - Staff manage the list (students:update), merge duplicates, and turn the free-text school names already on students into
 *   real schools («written but not linked»).
 * - A family picks its child's school from the list; a school that is not there is written as text for staff to add.
 * - Student.schoolName always holds the chosen school's name too (old screens, exports, admission forms keep working).
 * - Stats (places-limited): students per school, per branch, new students per month, schools with nobody yet.
 */

import { prisma } from '@/lib/prisma'
import { requestPlaces, visibleStudentIds } from '@/lib/places/server'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { SCHOOL_DEFAULTS, cleanCity, cleanName, schoolKey, schoolShares, type SchoolSettings, type SchoolType } from './rules'

export const getSchoolSettings = async (): Promise<SchoolSettings> => ({ ...SCHOOL_DEFAULTS, ...(await getSetting<Partial<SchoolSettings>>('schools.settings', {})) })
export const saveSchoolSettings = (v: SchoolSettings, userId: string) => setSetting('schools.settings', v, userId)

/** The cities that have schools (for the filters). */
export async function schoolCities() {
  const rows = await prisma.school.groupBy({ by: ['city'], where: { isActive: true, city: { not: null } }, _count: { _all: true }, orderBy: { city: 'asc' } })
  return rows.map((r) => ({ city: r.city as string, schools: r._count._all }))
}

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; status?: number; message?: string; value?: T }
const fail = (status: number, message: string) => ({ ok: false, status, message })

async function placeFilter(user: User) {
  const ids = await visibleStudentIds(await requestPlaces(user))
  return ids ? { id: { in: ids } } : {}
}
const activeStudent = { isActive: true, enrollments: { some: { status: 'ACTIVE' as const } } }

export async function listSchools(user: User, opts: { q?: string | null; all?: boolean; city?: string | null } = {}) {
  const key = opts.q ? schoolKey(opts.q) : ''
  const schools = await prisma.school.findMany({
    where: { ...(opts.all ? {} : { isActive: true }), ...(key ? { key: { contains: key } } : {}), ...(opts.city ? { city: opts.city } : {}) },
    orderBy: [{ city: 'asc' }, { name: 'asc' }], take: 300,
  })
  const pf = await placeFilter(user)
  const counts = await prisma.student.groupBy({ by: ['schoolId'], where: { schoolId: { in: schools.map((s) => s.id) }, ...activeStudent, ...pf }, _count: { _all: true } })
  const c = new Map(counts.map((x) => [x.schoolId, x._count._all]))
  return schools.map((s) => ({ ...s, students: c.get(s.id) ?? 0 }))
}

/** Finds the school with the same key, or makes it. */
export async function ensureSchool(input: { name: string; area?: string | null; city?: string | null; type?: SchoolType }) {
  const name = cleanName(input.name)
  const key = schoolKey(name)
  if (key.length < 2) return null
  const found = await prisma.school.findUnique({ where: { key } })
  if (found) return found
  try {
    return await prisma.school.create({ data: { name, key, city: cleanCity(input.city), area: input.area?.trim() || null, type: input.type ?? 'OTHER' } })
  } catch {
    return prisma.school.findUnique({ where: { key } }) // made at the same moment
  }
}

export async function updateSchool(id: string, input: { name?: string; area?: string | null; city?: string | null; type?: SchoolType; isActive?: boolean }): Promise<Outcome> {
  const s = await prisma.school.findUnique({ where: { id } })
  if (!s) return fail(404, 'School not found')
  const data: Record<string, unknown> = {}
  if (input.name) {
    const name = cleanName(input.name), key = schoolKey(name)
    const other = await prisma.school.findUnique({ where: { key } })
    if (other && other.id !== id) return fail(409, `There is already «${other.name}» — merge them instead · فيه «${other.name}» بالفعل — ادمجهم بدل كده`)
    data.name = name; data.key = key
  }
  if (input.area !== undefined) data.area = input.area?.trim() || null
  if (input.city !== undefined) data.city = cleanCity(input.city)
  if (input.type) data.type = input.type
  if (input.isActive !== undefined) data.isActive = input.isActive
  await prisma.school.update({ where: { id }, data })
  if (data.name) await prisma.student.updateMany({ where: { schoolId: id }, data: { schoolName: data.name as string } })
  return { ok: true }
}

/** Two entries for one school: the students move to `intoId`, the other one is removed. */
export async function mergeSchools(fromId: string, intoId: string): Promise<Outcome<{ moved: number }>> {
  if (fromId === intoId) return fail(400, 'Choose another school · اختار مدرسة تانية')
  const [from, into] = await Promise.all([prisma.school.findUnique({ where: { id: fromId } }), prisma.school.findUnique({ where: { id: intoId } })])
  if (!from || !into) return fail(404, 'School not found')
  const r = await prisma.$transaction(async (tx) => {
    const m = await tx.student.updateMany({ where: { schoolId: fromId }, data: { schoolId: intoId, schoolName: into.name } })
    await tx.school.delete({ where: { id: fromId } })
    return m.count
  })
  return { ok: true, value: { moved: r } }
}

/** School names written as text on students and not linked yet, grouped by key (staff turn them into schools). */
export async function unlinkedNames(user: User) {
  const pf = await placeFilter(user)
  const rows = await prisma.student.groupBy({ by: ['schoolName', 'schoolCity'], where: { schoolId: null, schoolName: { not: null }, ...pf }, _count: { _all: true } })
  const byKey = new Map<string, { name: string; key: string; city: string | null; count: number; spellings: string[] }>()
  for (const r of rows) {
    const name = cleanName(r.schoolName ?? '')
    const key = schoolKey(name)
    if (key.length < 2) continue
    const x = byKey.get(key) ?? { name, key, city: cleanCity(r.schoolCity), count: 0, spellings: [] }
    x.count += r._count._all
    if (!x.city && r.schoolCity) x.city = cleanCity(r.schoolCity)
    if (!x.spellings.includes(name)) x.spellings.push(name)
    byKey.set(key, x)
  }
  const existing = new Map((await prisma.school.findMany({ where: { key: { in: [...byKey.keys()] } }, select: { id: true, key: true, name: true } })).map((s) => [s.key, s]))
  return [...byKey.values()].sort((a, b) => b.count - a.count).map((x) => ({ ...x, match: existing.get(x.key) ?? null }))
}

/** Turns one written name into a school (or the existing one with that key) and links every student who wrote it. */
export async function linkWrittenName(user: User, name: string, opts: { type?: SchoolType; area?: string | null; city?: string | null } = {}): Promise<Outcome<{ schoolId: string; linked: number }>> {
  const school = await ensureSchool({ name, type: opts.type, area: opts.area, city: opts.city })
  if (!school) return fail(400, 'The name is too short · الاسم قصير قوي')
  const pf = await placeFilter(user)
  const candidates = await prisma.student.findMany({ where: { schoolId: null, schoolName: { not: null }, ...pf }, select: { id: true, schoolName: true } })
  const ids = candidates.filter((c) => schoolKey(c.schoolName ?? '') === school.key).map((c) => c.id)
  if (ids.length) await prisma.student.updateMany({ where: { id: { in: ids } }, data: { schoolId: school.id, schoolName: school.name, schoolCity: null } })
  return { ok: true, value: { schoolId: school.id, linked: ids.length } }
}

/**
 * Sets a student's school. Staff may add a new school by name; a family may pick from the list, and a name not on the list is
 * kept as text («written, not linked») for staff to add — never a new school made by a family.
 */
export async function setStudentSchool(studentId: string, input: { schoolId?: string | null; newName?: string | null; newCity?: string | null; grade?: string | null }, byStaff: boolean): Promise<Outcome<{ schoolId: string | null; name: string | null }>> {
  const data: Record<string, unknown> = {}
  if (input.grade !== undefined) data.regularSchoolGrade = input.grade?.trim().slice(0, 80) || null
  if (input.schoolId) {
    const s = await prisma.school.findFirst({ where: { id: input.schoolId, isActive: true } })
    if (!s) return fail(404, 'School not found')
    Object.assign(data, { schoolId: s.id, schoolName: s.name, schoolCity: null })
  } else if (input.newName?.trim()) {
    const name = cleanName(input.newName)
    const existing = await prisma.school.findUnique({ where: { key: schoolKey(name) } })
    if (existing) Object.assign(data, { schoolId: existing.id, schoolName: existing.name, schoolCity: null })
    else if (byStaff) { const s = await ensureSchool({ name, city: input.newCity }); if (!s) return fail(400, 'The name is too short · الاسم قصير قوي'); Object.assign(data, { schoolId: s.id, schoolName: s.name, schoolCity: null }) }
    else {
      // owner 29/11: in «list» mode a school not on the list is written WITH its city for staff to review
      if ((await getSchoolSettings()).familyMode === 'LIST' && !cleanCity(input.newCity)) return fail(400, 'Write the city of the school too · اكتب مدينة المدرسة كمان')
      Object.assign(data, { schoolId: null, schoolName: name, schoolCity: cleanCity(input.newCity) })
    }
  } else if (input.schoolId === null) {
    Object.assign(data, { schoolId: null, schoolName: null, schoolCity: null })
  }
  if (!Object.keys(data).length) return fail(400, 'Choose a school · اختار مدرسة')
  const st = await prisma.student.update({ where: { id: studentId }, data, select: { schoolId: true, schoolName: true } })
  return { ok: true, value: { schoolId: st.schoolId, name: st.schoolName } }
}

/** Stats (places-limited): per school, per branch inside each school, new students per month, schools with nobody. */
export async function schoolStats(user: User, months = 6, city?: string | null) {
  const pf = { ...(await placeFilter(user)), ...(city ? { school: { city } } : {}) }
  const since = new Date(Date.now() - months * 31 * 86_400_000)
  const [bySchool, byPlace, recent, schools, totalActive] = await Promise.all([
    prisma.student.groupBy({ by: ['schoolId'], where: { ...activeStudent, ...pf }, _count: { _all: true } }),
    prisma.student.groupBy({ by: ['schoolId', 'campusId'], where: { ...activeStudent, schoolId: { not: null }, ...pf }, _count: { _all: true } }),
    prisma.student.findMany({ where: { schoolId: { not: null }, createdAt: { gte: since }, ...pf }, select: { schoolId: true, createdAt: true } }),
    prisma.school.findMany({ where: { isActive: true, ...(city ? { city } : {}) }, select: { id: true, name: true, area: true, type: true } }),
    prisma.student.count({ where: { ...activeStudent, ...(await placeFilter(user)), ...(city ? { school: { city } } : {}) } }),
  ])
  const shares = schoolShares(bySchool.map((r) => ({ schoolId: r.schoolId, count: r._count._all })))
  const names = new Map(schools.map((s) => [s.id, s]))
  const campuses = new Map((await prisma.campus.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const placesOf = (sid: string) => byPlace.filter((p) => p.schoolId === sid).map((p) => ({ place: campuses.get(p.campusId) ?? '', count: p._count._all })).sort((a, b) => b.count - a.count)
  const months_: string[] = []
  for (let i = months - 1; i >= 0; i--) { const d = new Date(); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - i); months_.push(d.toISOString().slice(0, 7)) }
  const newByMonth = months_.map((m) => ({ month: m, count: recent.filter((r) => r.createdAt.toISOString().slice(0, 7) === m).length }))
  const withStudents = new Set(bySchool.filter((r) => r.schoolId).map((r) => r.schoolId))
  return {
    totalActive, ...shares,
    head: shares.head.map((h) => ({ ...h, name: names.get(h.schoolId!)?.name ?? '?', type: names.get(h.schoolId!)?.type ?? 'OTHER', area: names.get(h.schoolId!)?.area ?? null, places: placesOf(h.schoolId!) })),
    newByMonth,
    empty: schools.filter((s) => !withStudents.has(s.id)).map((s) => ({ id: s.id, name: s.name, area: s.area, type: s.type })),
  }
}

/** A new student whose typed school name matches a school on the list is linked at once (never throws). */
export async function linkIfKnown(studentId: string) {
  try {
    const st = await prisma.student.findUnique({ where: { id: studentId }, select: { schoolId: true, schoolName: true } })
    if (!st || st.schoolId || !st.schoolName) return
    const s = await prisma.school.findUnique({ where: { key: schoolKey(st.schoolName) } })
    if (s?.isActive) await prisma.student.update({ where: { id: studentId }, data: { schoolId: s.id, schoolName: s.name } })
  } catch (e) {
    console.error('[SCHOOL_LINK]', e)
  }
}
