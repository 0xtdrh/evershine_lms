/**
 * Schools pack part B (owner 16/12): a school's class list → its children in their classes (groups) at the school's place.
 *
 *  preview  — read the upload (any shape), say which class goes into which group, and which child may ALREADY be ours
 *             (same name at that place, or the same parent mobile anywhere) so nobody is made twice (owner: «طفل موجود
 *             عندنا أصلاً»). Nothing is written.
 *  commit   — ≤ 25 rows per call (the screen sends batches): NEW = a light student (name only is enough: the missing birth
 *             date / gender are kept in Student.listGaps and asked from the family at activation; photos «no» by default),
 *             LINK = the existing child, SKIP. Joining a group goes through POST /api/groups/[id]/students (same rules as
 *             the screens: capacity, billing — none when the body pays, ش1). A class with no group gets one (POST /api/groups).
 *
 * The school never sees whether a child is also ours (privacy): only TechNova staff use this screen.
 */
import { hash } from '@node-rs/argon2'
import { prisma } from '@/lib/prisma'
import { asPlan } from '@/lib/partners/programme-plan'
import { cairoToday } from '@/lib/dates/cairo'
import { nextRegistrationNumber } from '@/lib/ids/sequence'
import { resolveBatchId } from '@/lib/batches/default-batch'
import { phoneVariants } from '@/lib/portal-login'
import { nameKey, nameMatch, norm, readTables, type ListRow, type Table } from './rules'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }
export const COMMIT_BATCH = 25

export interface Candidate { studentId: string; name: string; reg: string; place: string; samePlace: boolean; byPhone: boolean; inGroupIds: string[] }
export interface PreviewRow extends ListRow { candidates: Candidate[] }
export interface PreviewGroup { id: string; name: string; programmeId: string | null; students: number }

const gName = (g: { className: string; sectionName: string | null }) => `${g.className} ${g.sectionName ?? ''}`.trim()

/** The groups of a place a class may go into (active, not recorded / one-to-one). */
export async function placeGroups(campusId: string): Promise<PreviewGroup[]> {
  const gs = await prisma.classSection.findMany({
    where: { campusId, status: 'ACTIVE', isActive: true, kind: 'GROUP' },
    select: { id: true, className: true, sectionName: true, programmeId: true, _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } } },
    orderBy: { className: 'asc' },
  })
  return gs.map((g) => ({ id: g.id, name: gName(g), programmeId: g.programmeId, students: g._count.enrollments }))
}

/** A class name → the group of the same name at the place (KG2-A ↔ «KG2 A», «فصل KG2-A»). */
export function suggestGroup(className: string, groups: PreviewGroup[]): string | null {
  const c = norm(className)
  if (!c) return null
  return (groups.find((g) => norm(g.name) === c) ?? groups.find((g) => norm(g.name).endsWith(c) || norm(g.name).includes(` ${c}`)))?.id ?? null
}

export async function previewList(campusId: string, tables: Table[], chosenClass: string | null) {
  const read = readTables(tables, chosenClass)
  const groups = await placeGroups(campusId)
  // children who may already be ours: same name at this place, or the same parent mobile anywhere
  const phones = [...new Set(read.rows.map((r) => r.phone).filter((p): p is string => !!p))]
  const [atPlace, byPhone] = await Promise.all([
    prisma.student.findMany({ where: { campusId, isActive: true }, select: { id: true, firstName: true, lastName: true, registrationNumber: true, campus: { select: { name: true } }, enrollments: { where: { status: 'ACTIVE' }, select: { classSectionId: true } } } as never, take: 5000 }) as unknown as Stu[],
    phones.length ? prisma.student.findMany({ where: { OR: [{ phoneNumber: { in: phones.flatMap(phoneVariants) } }, { guardians: { some: { phoneNumber: { in: phones.flatMap(phoneVariants) } } } }] }, select: { id: true, firstName: true, lastName: true, registrationNumber: true, phoneNumber: true, campusId: true, campus: { select: { name: true } }, guardians: { select: { phoneNumber: true } }, enrollments: { where: { status: 'ACTIVE' }, select: { classSectionId: true } } } as never, take: 2000 }) as unknown as Stu[] : Promise.resolve([] as Stu[]),
  ])
  const rows: PreviewRow[] = read.rows.map((r) => {
    const out = new Map<string, Candidate>()
    if (r.name) {
      for (const s of atPlace) if (nameMatch(r.name, `${s.firstName} ${s.lastName}`) >= 0.9) out.set(s.id, cand(s, true, false))
      if (r.phone) for (const s of byPhone) {
        const ph = [s.phoneNumber, ...(s.guardians ?? []).map((g) => g.phoneNumber)].filter(Boolean).flatMap((p) => phoneVariants(p!))
        if (ph.includes(r.phone) && nameMatch(r.name, `${s.firstName} ${s.lastName}`) >= 0.75) out.set(s.id, cand(s, s.campusId === campusId, true))
      }
    }
    return { ...r, candidates: [...out.values()] }
  })
  // for «make a group for this class»: the levels, and the programmes of the place's partner (school / nursery)
  const [levels, place] = await Promise.all([
    prisma.level.findMany({ where: { isActive: true } as never, select: { id: true, name: true, subject: { select: { name: true } } } as never, orderBy: { name: 'asc' }, take: 300 }) as unknown as { id: string; name: string; subject: { name: string } | null }[],
    prisma.campus.findUnique({ where: { id: campusId }, select: { name: true, partnerId: true } }),
  ])
  const programmes = place?.partnerId ? await prisma.partnerProgramme.findMany({ where: { partnerId: place.partnerId, isActive: true }, select: { id: true, name: true, payer: true, plan: true }, orderBy: { createdAt: 'asc' } }) : []
  return {
    place: place?.name ?? '', levels: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}`.replace(/^ — /, '') })),
    // S1131: each programme's plan (school year → level) so a class takes its level by itself
    programmes: programmes.map((p) => ({ id: p.id, name: p.name, payer: p.payer, plan: asPlan(p.plan) })),
    rows, groups, repeats: read.repeats, problems: read.problems,
    classes: read.classes.map((c) => ({ ...c, suggestedGroupId: suggestGroup(c.name, groups) })),
  }
}

type Stu = { id: string; firstName: string; lastName: string; registrationNumber: string; phoneNumber?: string | null; campusId?: string; campus: { name: string } | null; guardians?: { phoneNumber: string }[]; enrollments: { classSectionId: string }[] }
const cand = (s: Stu, samePlace: boolean, byPhone: boolean): Candidate => ({
  studentId: s.id, name: `${s.firstName} ${s.lastName}`.trim(), reg: s.registrationNumber, place: s.campus?.name ?? '', samePlace, byPhone,
  inGroupIds: s.enrollments.map((e) => e.classSectionId),
})

// ── commit ──
export interface CommitRow { name: string; className: string; phone?: string | null; birthDate?: string | null; gender?: 'MALE' | 'FEMALE' | null; parentName?: string | null; action: 'NEW' | 'LINK' | 'SKIP'; studentId?: string | null }
export interface CommitResult { line: number; name: string; ok: boolean; studentId?: string; status?: 'ADDED' | 'ALREADY' | 'SKIPPED' | 'WAITING'; message?: string }

/** A guess for the gender from the Arabic first name (ends in ة / اء / ى … or a known girl's name) — kept as a gap to confirm. */
export function guessGender(first: string): 'MALE' | 'FEMALE' {
  const n = norm(first)
  if (/(ه|اء|ي)$/.test(n) && !/^(طه|حمزه|اسامه|معاويه|عطيه|عرفه|مصطفي|موسي|عيسي|يحيي|مرتضي|علي|هاني|سامي|رامي|فادي|شادي|هادي|مهدي|راضي|ناجي|زكي|صبري|فتحي|حلمي|لطفي|رمزي|مجدي|حمدي|شوقي|فوزي|حسني|عوني|تامر|جمال)$/.test(n)) return 'FEMALE'
  if (/^(مريم|زينب|سعاد|نور|هند|رحاب|ملك|جنا|جودي|ريم|ليلي|سلمي|هدي|منن|دينا|رنا|لين|تالين|كارمن|ياسمين|نسرين|شيرين|ايمان|امل|احلام|وعد|غزل|رهف|سجود|حلا|لمار|مليكه|روان|جوري|تسنيم|اسيل|ميرنا|نوران|حبيبه|فرح|نغم|ياسمينا)$/.test(n)) return 'FEMALE'
  return 'MALE'
}

async function makeStudent(r: CommitRow, campusId: string): Promise<string> {
  const words = r.name.replace(/\s+/g, ' ').trim().split(' ')
  const firstName = words[0]
  const lastName = words.slice(1).join(' ') || '-'
  const gaps: string[] = []
  if (!r.birthDate) gaps.push('BIRTH')
  if (!r.gender) gaps.push('GENDER')
  if (!r.phone) gaps.push('PHONE')
  const place = await prisma.campus.findUnique({ where: { id: campusId }, select: { city: true } as never }) as unknown as { city?: string | null } | null
  const reg = await nextRegistrationNumber()
  const passwordHash = await hash(reg.replace(/\//g, '') + Math.random().toString(36).slice(2), ARGON2_OPTIONS)
  const year = Number(cairoToday().slice(0, 4))
  const batchId = await resolveBatchId(campusId, null)
  const s = await prisma.$transaction(async (tx) => {
    let email = `${reg.replace(/\//g, '').toLowerCase()}@students.technova.local`
    if (await tx.user.findUnique({ where: { email } })) email = `${reg.replace(/\//g, '').toLowerCase()}.${Date.now()}@students.technova.local`
    const user = await tx.user.create({ data: { email, passwordHash, role: 'STUDENT', isActive: true } })
    return tx.student.create({
      data: {
        userId: user.id, registrationNumber: reg, admissionNumber: reg, firstName, lastName,
        fatherName: r.parentName?.trim() || words[1] || '-',
        // placeholders the family completes at activation (listGaps): 1 Jan of a child's likely year, a gender guess
        dateOfBirth: new Date(`${r.birthDate ?? `${year - 6}-01-01`}T00:00:00Z`),
        gender: r.gender ?? guessGender(firstName),
        address: place?.city ?? '-', city: place?.city ?? '-', phoneNumber: r.phone ?? '-', emergencyContact: r.phone ?? '-',
        campusId, batchId, rollNumber: reg.replace(/\//g, '-'), academicYear: `${year}-${year + 1}`, sourceOfInfo: 'SCHOOL_LIST',
        idCardQRCode: `TN-QR-${reg.replace(/\//g, '-')}`, noMarketing: true, // photos «no» until the family says yes (owner)
        listGaps: gaps.length ? gaps : undefined,
        // NEVER linked to a family here, even when the list's mobile is one we know: a wrong number in a school list would show
        // a stranger's child to that family. The family confirms the child itself at activation (schools pack B, piece 2).
      } as never,
    })
  })
  await (await import('@/lib/accounts/username-engine')).ensureUsername(s.userId, s.firstName).catch(() => null)
  return s.id
}

/**
 * Save a batch. `join(studentId, groupId)` adds a child to a group through the real route (the caller passes it, with the
 * signed-in person's cookie). `classGroups` = class name → group id (already made by the screen).
 */
export async function commitList(campusId: string, rows: (CommitRow & { line: number })[], classGroups: Record<string, string>, join: (studentId: string, groupId: string) => Promise<{ ok: boolean; message: string; waiting?: boolean }>): Promise<CommitResult[]> {
  const groupIds = [...new Set(Object.values(classGroups))]
  const okGroups = new Set((await prisma.classSection.findMany({ where: { id: { in: groupIds }, campusId }, select: { id: true } })).map((g) => g.id))
  const out: CommitResult[] = []
  for (const r of rows.slice(0, COMMIT_BATCH)) {
    const base = { line: r.line, name: r.name }
    try {
      if (r.action === 'SKIP') { out.push({ ...base, ok: true, status: 'SKIPPED' }); continue }
      const name = String(r.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
      if (name.length < 2) { out.push({ ...base, ok: false, message: 'Write the name · اكتب الاسم' }); continue }
      const groupId = classGroups[r.className]
      if (!groupId || !okGroups.has(groupId)) { out.push({ ...base, ok: false, message: 'Choose the group of this class · اختار جروب الفصل ده' }); continue }
      let studentId: string
      if (r.action === 'LINK') {
        if (!r.studentId) { out.push({ ...base, ok: false, message: 'Choose the child · اختار الطفل' }); continue }
        const s = await prisma.student.findUnique({ where: { id: r.studentId }, select: { id: true } })
        if (!s) { out.push({ ...base, ok: false, message: 'Child not found · الطفل مش موجود' }); continue }
        studentId = s.id
      } else {
        studentId = await makeStudent({ ...r, name }, campusId)
        // piece 2: the family code (paper in the bag / link) that activates the parent's account
        await (await import('./invites')).ensureInvites([{ studentId, campusId, groupId, listPhone: r.phone ?? null }])
      }
      const had = await prisma.studentEnrollment.findFirst({ where: { studentId, classSectionId: groupId, status: 'ACTIVE' }, select: { id: true } })
      if (had) { out.push({ ...base, ok: true, studentId, status: 'ALREADY' }); continue }
      const j = await join(studentId, groupId)
      out.push(j.ok ? { ...base, ok: true, studentId, status: j.waiting ? 'WAITING' : 'ADDED' } : { ...base, ok: false, studentId, message: j.message })
    } catch (e) {
      console.error('[CLASS_LIST_COMMIT]', e)
      out.push({ ...base, ok: false, message: 'Could not save this row · السطر ده ماتحفظش' })
    }
  }
  return out
}

/** For the list: how many of a group's children were made from a list and still miss something (activation fills it). */
export async function gapsCount(groupId: string) {
  const rows = await prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { student: { select: { listGaps: true } } } as never }) as unknown as { student: { listGaps: unknown } }[]
  return rows.filter((r) => Array.isArray(r.student.listGaps) && (r.student.listGaps as unknown[]).length).length
}

export { nameKey }
