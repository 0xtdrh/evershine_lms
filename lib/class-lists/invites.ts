/**
 * Schools pack B piece 2 (owner 16/12): a child from a school's class list gets a FAMILY CODE (paper in the bag, a link, the QR on
 * it). The parent opens /activate/<code> and, in under a minute: mobile → (new account: name + password | signed in: confirm) →
 * birth date + gender if the list did not give them → photos yes / no (default NO). The child is then in the family account.
 *
 * Safety (owner: «ممكن حد يكون معاه اسم و تاريخ الميلاد»): the code is the proof, never a name or a birth date. When the school
 * list gave a mobile and the parent types ANOTHER one, the link waits (HELD) for TechNova staff to approve. A family we already
 * know whose mobile is in the list (a brother at our branch) sees «is this your child?» — linked at once only when its account is
 * older than the list (so nobody can sign up with a stranger's mobile to see a child); otherwise it waits too.
 */
import { randomInt } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { prisma } from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { phoneVariants } from '@/lib/portal-login'
import { canonicalPhone, accountByPhone, AccountError } from '@/lib/accounts/engine'
import { phoneLoginEmail } from '@/lib/accounts/rules'
import { birthOf } from './rules'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }
/** no 0/O, 1/I/L, 2/Z, 5/S, 8/B: read off a paper by a parent without mistakes */
const ALPHABET = 'ACDEFGHJKMNPQRTUVWXY34679'

export function newCode(): string {
  let s = ''
  for (let i = 0; i < 8; i++) s += ALPHABET[randomInt(ALPHABET.length)]
  return `TN-${s.slice(0, 4)}-${s.slice(4)}`
}

/** What a parent typed («tn k7p4 q9xc», «K7P4Q9XC») → the stored form, or null. */
export function cleanCode(raw: string): string | null {
  const s = String(raw ?? '').toUpperCase().replace(/^TN/, '').replace(/[^A-Z0-9]/g, '').replace(/O/g, '0')
  if (s.length !== 8 || [...s].some((c) => !ALPHABET.includes(c))) return null
  return `TN-${s.slice(0, 4)}-${s.slice(4)}`
}

/**
 * LINK now or HOLD for approval. `listPhone` = the mobile in the school's list (null = none), `phone` = the parent's,
 * `withCode` = the parent has the code (paper / link), `accountOlderThanList` = the family existed before the list came.
 */
export function claimDecision(a: { listPhone: string | null; phone: string; withCode: boolean; accountOlderThanList: boolean }): 'LINK' | 'HOLD' {
  const same = !!a.listPhone && phoneVariants(a.listPhone).includes(a.phone)
  if (a.withCode) return !a.listPhone || same ? 'LINK' : 'HOLD'
  return same && a.accountOlderThanList ? 'LINK' : 'HOLD' // no code: only the «is this your child?» card of a known family
}

/** One code per child made from a list (an existing code is kept). */
export async function ensureInvites(rows: { studentId: string; campusId: string; groupId: string | null; listPhone: string | null }[]) {
  for (const r of rows) {
    const had = await prisma.familyInvite.findUnique({ where: { studentId: r.studentId }, select: { id: true } })
    if (had) continue
    for (let i = 0; i < 5; i++) {
      try { await prisma.familyInvite.create({ data: { ...r, code: newCode() } }); break } catch (e) { if (i === 4) throw e }
    }
  }
}

async function childView(inv: { studentId: string; groupId: string | null; campusId: string }) {
  const [s, g, c] = await Promise.all([
    prisma.student.findUnique({ where: { id: inv.studentId }, select: { firstName: true, lastName: true, listGaps: true, gender: true } }),
    inv.groupId ? prisma.classSection.findUnique({ where: { id: inv.groupId }, select: { className: true, sectionName: true } }) : null,
    prisma.campus.findUnique({ where: { id: inv.campusId }, select: { name: true } }),
  ])
  if (!s) return null
  const gaps = Array.isArray(s.listGaps) ? (s.listGaps as string[]) : []
  // a stranger who guesses a code learns the FIRST name and the class only
  return { firstName: s.firstName, className: g ? `${g.className} ${g.sectionName ?? ''}`.trim() : '', place: c?.name ?? '', needs: { birth: gaps.includes('BIRTH'), gender: gaps.includes('GENDER') } }
}

export async function inviteInfo(code: string) {
  const c = cleanCode(code)
  if (!c) return null
  const inv = await prisma.familyInvite.findUnique({ where: { code: c } })
  if (!inv || inv.status !== 'OPEN') return inv ? { status: inv.status as 'USED' | 'HELD' | 'CANCELLED' } : null
  const child = await childView(inv)
  return child ? { status: 'OPEN' as const, ...child } : null
}

export interface ChildFacts { birthDate?: string | null; gender?: 'MALE' | 'FEMALE' | null; photos?: boolean }

/** Fill what the list did not give + the photo answer; links the child to the family. Inside the caller's transaction. */
async function linkChild(tx: typeof prisma, studentId: string, guardianId: string, f: ChildFacts) {
  const s = await tx.student.findUnique({ where: { id: studentId }, select: { listGaps: true } })
  // the child now has a family with a mobile → PHONE is no longer missing (e2e w98 caught it staying)
  const gaps = (Array.isArray(s?.listGaps) ? (s!.listGaps as string[]) : []).filter((g) => g !== 'PHONE' && !(g === 'BIRTH' && f.birthDate) && !(g === 'GENDER' && f.gender))
  await tx.student.update({
    where: { id: studentId },
    data: {
      guardians: { connect: { id: guardianId } },
      ...(f.birthDate && { dateOfBirth: new Date(`${f.birthDate}T00:00:00Z`) }),
      ...(f.gender && { gender: f.gender }),
      ...(f.photos !== undefined && { noMarketing: !f.photos }),
      listGaps: gaps.length ? gaps : Prisma.DbNull, // a Json column is emptied with DbNull, never plain null
    } as never,
  })
}

function checkFacts(f: ChildFacts, needs: { birth: boolean; gender: boolean }) {
  if (f.birthDate != null && f.birthDate !== '') {
    const b = birthOf(f.birthDate)
    if (!b) throw new AccountError('NOT_FOUND', 'Check the birth date · راجع تاريخ الميلاد')
    f.birthDate = b
  }
  if (needs.birth && !f.birthDate) throw new AccountError('NOT_FOUND', 'Write the child\'s birth date · اكتب تاريخ ميلاد الطفل')
  if (needs.gender && !f.gender) throw new AccountError('NOT_FOUND', 'Choose boy or girl · اختار ولد ولا بنت')
}

const BAD = () => new AccountError('LINK_BAD', 'This code is wrong or was used. Ask the school or TechNova · الكود ده غلط أو اتستخدم. اسأل المدرسة أو TechNova')

/** A NEW family with the code: the account is made, then the child joins it (or waits for approval). */
export async function activateNew(code: string, v: { phone: string; firstName: string; lastName: string; password: string } & ChildFacts) {
  const c = cleanCode(code)
  const inv = c ? await prisma.familyInvite.findUnique({ where: { code: c } }) : null
  if (!inv || inv.status !== 'OPEN') throw BAD()
  const phone = canonicalPhone(v.phone)
  if (!phone) throw new AccountError('BAD_PHONE', 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  if (await accountByPhone(phone)) throw new AccountError('ACCOUNT_EXISTS', 'This number already has an account: sign in, then open the code again · الرقم ده عليه حساب: ادخل الأول وبعدين افتح الكود تاني')
  const child = await childView(inv)
  if (!child) throw BAD()
  checkFacts(v, child.needs)
  const decision = claimDecision({ listPhone: inv.listPhone, phone, withCode: true, accountOlderThanList: false })
  const passwordHash = await hash(v.password, ARGON2_OPTIONS)
  const email = phoneLoginEmail(phone)
  if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) throw new AccountError('ACCOUNT_EXISTS', 'This number already has an account · الرقم ده عليه حساب')
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.familyInvite.updateMany({ where: { id: inv.id, status: 'OPEN' }, data: { status: decision === 'LINK' ? 'USED' : 'HELD', usedAt: new Date(), heldPhone: decision === 'HOLD' ? phone : null } })
    if (claimed.count !== 1) throw BAD()
    const user = await tx.user.create({ data: { email, passwordHash, role: 'GUARDIAN', isActive: true, displayName: `${v.firstName} ${v.lastName}`, profileSource: 'SCHOOL_LIST' } })
    const g = await tx.guardian.create({ data: { userId: user.id, firstName: v.firstName, lastName: v.lastName, phoneNumber: phone, relationship: 'Guardian', signupSource: 'SCHOOL_LIST', phoneCheckNeeded: true, country: 'Egypt' } as never })
    await tx.familyInvite.update({ where: { id: inv.id }, data: { guardianId: g.id } })
    if (decision === 'LINK') await linkChild(tx as never, inv.studentId, g.id, v)
    else await tx.student.update({ where: { id: inv.studentId }, data: { ...(v.photos !== undefined && { noMarketing: !v.photos }) } })
  })
  if (decision === 'LINK') await (await import('@/lib/accounts/username-engine')).ensureUsername((await prisma.student.findUnique({ where: { id: inv.studentId }, select: { userId: true } }))!.userId, child.firstName).catch(() => null)
  else await tellStaff(inv.campusId, child.firstName)
  return { phone, held: decision === 'HOLD', child: child.firstName }
}

/** A SIGNED-IN family: with the code, or from the «is this your child?» card (no code). */
export async function claimSignedIn(guardianId: string, v: { code?: string | null; inviteId?: string | null } & ChildFacts) {
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { id: true, phoneNumber: true, createdAt: true } })
  if (!g) throw new AccountError('NOT_FOUND', 'Account not found')
  const c = v.code ? cleanCode(v.code) : null
  const inv = c ? await prisma.familyInvite.findUnique({ where: { code: c } }) : v.inviteId ? await prisma.familyInvite.findUnique({ where: { id: v.inviteId } }) : null
  if (!inv || inv.status !== 'OPEN') throw BAD()
  const phone = canonicalPhone(g.phoneNumber) ?? g.phoneNumber
  // without the code, only a child whose list mobile is this family's
  if (!c && !(inv.listPhone && phoneVariants(inv.listPhone).includes(phone))) throw BAD()
  const child = await childView(inv)
  if (!child) throw BAD()
  checkFacts(v, child.needs)
  const decision = claimDecision({ listPhone: inv.listPhone, phone, withCode: !!c, accountOlderThanList: g.createdAt < inv.createdAt })
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.familyInvite.updateMany({ where: { id: inv.id, status: 'OPEN' }, data: { status: decision === 'LINK' ? 'USED' : 'HELD', usedAt: new Date(), guardianId: g.id, heldPhone: decision === 'HOLD' ? phone : null } })
    if (claimed.count !== 1) throw BAD()
    if (decision === 'LINK') await linkChild(tx as never, inv.studentId, g.id, v)
  })
  if (decision === 'LINK') await (await import('@/lib/family/co-parents')).linkCoParents(inv.studentId).catch(() => null)
  else await tellStaff(inv.campusId, child.firstName)
  return { held: decision === 'HOLD', child: child.firstName }
}

/** «Is this your child?»: list children whose list mobile is this family's (first name + class only). */
export async function myListChildren(guardianId: string) {
  const g = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { phoneNumber: true } })
  if (!g) return []
  const invs = await prisma.familyInvite.findMany({ where: { status: 'OPEN', listPhone: { in: phoneVariants(g.phoneNumber) } }, take: 10 })
  const out = []
  for (const i of invs) { const v = await childView(i); if (v) out.push({ id: i.id, ...v }) }
  return out
}

/** Staff decide a HELD link: approve = the child joins the family that asked; refuse = the code opens again. */
export async function decideHeld(inviteId: string, staffId: string, approve: boolean) {
  const inv = await prisma.familyInvite.findUnique({ where: { id: inviteId } })
  if (!inv || inv.status !== 'HELD' || !inv.guardianId) throw BAD()
  await prisma.$transaction(async (tx) => {
    const claimed = await tx.familyInvite.updateMany({ where: { id: inv.id, status: 'HELD' }, data: approve ? { status: 'USED', decidedById: staffId } : { status: 'OPEN', guardianId: null, heldPhone: null, usedAt: null, decidedById: staffId } })
    if (claimed.count !== 1) throw BAD()
    if (approve) await linkChild(tx as never, inv.studentId, inv.guardianId!, {})
  })
  if (approve) await (await import('@/lib/family/co-parents')).linkCoParents(inv.studentId).catch(() => null)
  return { ok: true }
}

/** For the staff screen + the printed sheet: the codes of a group / place with their state. */
export async function invitesOf(where: { campusId?: string; groupId?: string }) {
  const invs = await prisma.familyInvite.findMany({ where: { ...(where.campusId && { campusId: where.campusId }), ...(where.groupId && { groupId: where.groupId }), status: { not: 'CANCELLED' } }, orderBy: { createdAt: 'asc' }, take: 3000 })
  const students = await prisma.student.findMany({ where: { id: { in: invs.map((i) => i.studentId) } }, select: { id: true, firstName: true, lastName: true } })
  const name = new Map(students.map((s) => [s.id, `${s.firstName} ${s.lastName === '-' ? '' : s.lastName}`.trim()]))
  return invs.map((i) => ({ id: i.id, studentId: i.studentId, groupId: i.groupId, name: name.get(i.studentId) ?? '', code: i.code, status: i.status, listPhone: i.listPhone, heldPhone: i.heldPhone }))
}

async function tellStaff(campusId: string, firstName: string) {
  try {
    const { notifyUsers } = await import('@/lib/notifications/events')
    const staff = await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'] } }, select: { id: true }, take: 30 })
    await notifyUsers(staff.map((u) => u.id), 'FAMILY_INVITE_HELD', {
      title: `A family asks to link ${firstName} (school list) — the mobile differs from the list`,
      message: 'Open «Upload a school list» → codes to approve.',
      titleAr: `عيلة طالبة تربط ${firstName} (كشف مدرسة) — الموبايل مختلف عن الكشف`,
      messageAr: 'افتح «ارفع كشف المدرسة» ← الأكواد اللي مستنية موافقة.',
      relatedId: campusId,
    })
  } catch (e) { console.warn('[FAMILY_INVITE] notify', e) }
}
