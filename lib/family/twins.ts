/**
 * X01 (owner 15/12, built 20/12): one child, two family accounts, BEFORE a second student file exists. Rules: ./twin-rules.ts.
 *   twinsOf      the children of an account that look like a child in another account (the desk sees a card in the account)
 *   linkTwin     the desk confirms «the same child» → both parents follow ONE child, the accounts are joined as mother + father
 *   absorbCopies two accounts already joined → the unbooked copy of a child gives its bookings / tests / gifts to the student
 *   childOfPair  the first booking of a child the other parent already registered uses that student, never a second file
 * Two files that already exist are merged in /dashboard/student-merge (the secretary asks, the manager approves).
 */
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { canSeeStudent } from '@/lib/places/server'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { findDuplicateStudents } from '@/lib/students/duplicates-server'
import { normName } from '@/lib/students/duplicates'
import { canAddParent, otherRole, parentRole, ROLE_TEXT } from './co-parent-rules'
import { coParentsOf, type Outcome } from './co-parents'
import { sameNameAndBirth, twinLevel, type TwinLevel } from './twin-rules'

type User = { id: string; role: string; campusId?: string | null }
type Role2 = 'FATHER' | 'MOTHER'
const fail = (status: number, message: string, code?: string) => ({ ok: false as const, status, message, code })
const G = { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, relationship: true, selfAccount: true } as const
const S = { id: true, firstName: true, lastName: true, dateOfBirth: true, registrationNumber: true, guardians: { where: { selfAccount: false }, select: G } } as const

export interface Twin {
  memberId: string; child: string; level: TwinLevel
  /** the other side: a registered student, or a child of another account not registered yet */
  studentId: string | null; otherMemberId: string | null; name: string; registrationNumber: string | null
  parents: { name: string; role: 'FATHER' | 'MOTHER' | 'OTHER'; phoneEnd: string }[]
  /** why it cannot be linked here (null = it can) */
  blocked: string | null
}

/** S1394: the desk said «not the same child» for this pair (on either side; also after the other copy became a student). */
type Copy = { id: string; studentId: string | null; notTwins: unknown }
const said = (m: { notTwins: unknown }) => (Array.isArray(m.notTwins) ? (m.notTwins as unknown[]).map(String) : [])
const notSame = (m: Copy, studentId: string | null, copies: Copy[]) => (!!studentId && said(m).includes(`s:${studentId}`)) || copies.some((o) => said(m).includes(`m:${o.id}`) || said(o).includes(`m:${m.id}`))
const COPY = { id: true, studentId: true, notTwins: true } as const
const copiesOf = (studentId: string) => prisma.familyMember.findMany({ where: { studentId }, select: COPY })

const members = (guardianId: string) => prisma.familyMember.findMany({ where: { guardianId, studentId: null, isSelf: false } })
const asParent = (g: { firstName: string; lastName: string; relationship: string | null; phoneNumber: string }) => ({ name: `${g.firstName} ${g.lastName}`.trim(), role: parentRole(g.relationship), phoneEnd: g.phoneNumber.slice(-3) })

export async function twinsOf(user: User, guardianId: string): Promise<Twin[]> {
  const me = await prisma.guardian.findUnique({ where: { id: guardianId }, select: G })
  if (!me || me.selfAccount) return []
  const out: Twin[] = []
  for (const m of await members(guardianId)) {
    const mine = { firstName: m.firstName, lastName: m.lastName, dateOfBirth: m.dateOfBirth, phones: [me.phoneNumber] }
    const child = `${m.firstName} ${m.lastName}`
    const sameBirth = await prisma.student.findMany({ where: { dateOfBirth: m.dateOfBirth }, select: { id: true, firstName: true, dateOfBirth: true }, take: 200 })
    const ids = new Set([
      ...sameBirth.filter((s) => sameNameAndBirth(m, s)).map((s) => s.id),
      ...(await findDuplicateStudents(mine)).filter((c) => c.level !== 'POSSIBLE').map((c) => c.id),
    ])
    for (const s of await prisma.student.findMany({ where: { id: { in: [...ids] }, isActive: true, guardians: { none: { id: guardianId } } }, select: S })) {
      if (notSame(m, s.id, await copiesOf(s.id))) continue
      const level = twinLevel(mine, { firstName: s.firstName, lastName: s.lastName, dateOfBirth: s.dateOfBirth, phones: s.guardians.map((g) => g.phoneNumber) }) ?? 'LIKELY'
      const blocked = (await canSeeStudent(user as never, s.id)) ? null : 'He is registered in another place: ask the management to link him · متسجّل في مكان تاني: خلّي الإدارة تربطه'
      out.push({ memberId: m.id, child, level, studentId: s.id, otherMemberId: null, name: `${s.firstName} ${s.lastName}`, registrationNumber: s.registrationNumber, parents: s.guardians.map(asParent), blocked })
    }
    const others = await prisma.familyMember.findMany({ where: { dateOfBirth: m.dateOfBirth, studentId: null, isSelf: false, guardianId: { not: guardianId } }, include: { guardian: { select: G } }, take: 200 })
    const pair = new Set(await coParentsOf(guardianId))
    for (const o of others) {
      if (notSame(m, null, [o])) continue
      const level = pair.has(o.guardianId) ? null : twinLevel(mine, { firstName: o.firstName, lastName: o.lastName, dateOfBirth: o.dateOfBirth, phones: [o.guardian.phoneNumber] })
      if (level) out.push({ memberId: m.id, child, level, studentId: null, otherMemberId: o.id, name: `${o.firstName} ${o.lastName}`, registrationNumber: null, parents: [asParent(o.guardian)], blocked: null })
    }
  }
  return out
}

/** Everything written on the copy goes to the student, then the copy is removed (nothing is lost). */
async function giveTo(memberId: string, studentId: string) {
  await prisma.$transaction(async (tx) => {
    const to = { where: { memberId }, data: { memberId: null, studentId } }
    await tx.courseBooking.updateMany(to)
    await tx.courseUnlock.updateMany(to)
    await tx.giftClaim.updateMany(to)
    await tx.eventAttendee.updateMany(to)
    await tx.guestPassport.updateMany(to)
    const key = { where: { personKey: `m:${memberId}` }, data: { personKey: `s:${studentId}` } }
    await tx.testAttempt.updateMany(key)
    await tx.scheduleWish.updateMany(key)
    // S2664: an allergy written on the copy is never lost with it
    const health = (await tx.familyMember.findUnique({ where: { id: memberId }, select: { health: true } }))?.health
    if (health) await tx.student.updateMany({ where: { id: studentId, OR: [{ medicalNotes: null }, { medicalNotes: '' }] }, data: { medicalNotes: health } })
    await tx.familyMember.deleteMany({ where: { id: memberId, studentId: null } })
  })
}

/** The unbooked copies of this student in the accounts of his own parents. Never breaks the caller. */
export async function absorbCopies(studentId: string) {
  try {
    const s = await prisma.student.findUnique({ where: { id: studentId }, select: S })
    if (!s) return 0
    const copies = (await prisma.familyMember.findMany({ where: { guardianId: { in: s.guardians.map((g) => g.id) }, studentId: null, isSelf: false } })).filter((m) => sameNameAndBirth(m, s) && !said(m).includes(`s:${s.id}`))
    for (const m of copies) await giveTo(m.id, s.id)
    return copies.length
  } catch (e) { console.warn('[FAMILY TWINS] copies', e); return 0 }
}

/** The first booking: the same child is already a student of this family (or of the other parent) → that student. */
export async function childOfPair(guardianId: string, m: { id: string; firstName: string; dateOfBirth: Date; isSelf: boolean }): Promise<string | null> {
  if (m.isSelf) return null
  const pair = await coParentsOf(guardianId)
  if (!pair.length) return null
  const kids = await prisma.student.findMany({ where: { isActive: true, dateOfBirth: m.dateOfBirth, guardians: { some: { id: { in: pair } } } }, select: S })
  const s = kids.find((k) => sameNameAndBirth(m, k))
  if (!s) return null
  const mine = await prisma.familyMember.findUnique({ where: { id: m.id }, select: COPY })
  if (mine && notSame(mine, s.id, await copiesOf(s.id))) return null
  if (!s.guardians.some((g) => g.id === guardianId)) {
    const me = await prisma.guardian.findUnique({ where: { id: guardianId }, select: { relationship: true } })
    const role = parentRole(me?.relationship)
    if (role === 'OTHER' || !canAddParent(s.guardians, role, guardianId).ok) return null
    await prisma.student.update({ where: { id: s.id }, data: { guardians: { connect: { id: guardianId } } } })
  }
  await giveTo(m.id, s.id)
  return s.id
}

/** The desk: «the same child». `role` = whose account this is, needed only when neither account says father / mother. */
/** S1394: «not the same child»: the card never asks about this pair again; `undo` brings the question back. */
export async function markNotTwin(guardianId: string, v: { memberId: string; studentId?: string | null; otherMemberId?: string | null; undo?: boolean }): Promise<Outcome> {
  const key = v.studentId ? `s:${v.studentId}` : v.otherMemberId ? `m:${v.otherMemberId}` : null
  const m = key ? await prisma.familyMember.findFirst({ where: { id: v.memberId, guardianId }, select: COPY }) : null
  if (!key || !m) return fail(404, 'Child not found · الطفل مش موجود', 'NOT_FOUND')
  const rest = said(m).filter((x) => x !== key)
  await prisma.familyMember.update({ where: { id: m.id }, data: { notTwins: (v.undo ? rest : [...rest, key]).slice(-50) } })
  return { ok: true }
}

type LinkInput = { memberId: string; studentId?: string | null; otherMemberId?: string | null; role?: Role2 | null }
/** One link at a time per account: a double press links once and tells the parents once. */
export async function linkTwin(user: User, guardianId: string, v: LinkInput): Promise<Outcome<{ name: string; studentId: string | null }>> {
  return withNamedLock(`twin:${guardianId}`, () => link(user, guardianId, v), () => fail(409, 'This account is being linked now · الحساب بيتربط دلوقتي', 'BUSY'))
}

async function link(user: User, guardianId: string, v: LinkInput): Promise<Outcome<{ name: string; studentId: string | null }>> {
  const twin = (await twinsOf(user, guardianId)).find((t) => t.memberId === v.memberId && (v.studentId ? t.studentId === v.studentId : !!v.otherMemberId && t.otherMemberId === v.otherMemberId))
  if (!twin) return fail(409, 'This child was linked or changed. Open the account again · الطفل ده اتربط أو اتغيّر. افتح الحساب تاني', 'CHANGED')
  if (twin.blocked) return fail(403, twin.blocked, 'OTHER_PLACE')
  const me = (await prisma.guardian.findUnique({ where: { id: guardianId }, select: G }))!
  const parents = twin.studentId
    ? (await prisma.student.findUnique({ where: { id: twin.studentId }, select: S }))!.guardians
    : [(await prisma.familyMember.findUnique({ where: { id: twin.otherMemberId! }, select: { guardian: { select: G } } }))!.guardian]
  const known = parentRole(me.relationship)
  const guess = parents.length === 1 ? otherRole(parentRole(parents[0].relationship)) : null
  const role = known !== 'OTHER' ? known : v.role ?? guess
  if (!role) return fail(400, 'Choose: is this the father’s or the mother’s account? · اختار: ده حساب الأب ولا الأم؟', 'ROLE_NEEDED')
  const can = canAddParent(parents, role, guardianId)
  if (!can.ok) return fail(409, can.message ?? '', can.code)
  if ((await coParentsOf(guardianId)).some((x) => !parents.some((p) => p.id === x))) return fail(409, 'This account is already joined with another parent · الحساب ده مربوط بولي أمر تاني خلاص', 'FULL')

  const t = ROLE_TEXT[role]
  if (known === 'OTHER') await prisma.guardian.update({ where: { id: me.id }, data: { relationship: t.rel } })
  for (const p of parents) if (parentRole(p.relationship) === 'OTHER' && parents.length === 1) await prisma.guardian.update({ where: { id: p.id }, data: { relationship: ROLE_TEXT[otherRole(role)!].rel } })
  if (twin.studentId) {
    await prisma.student.update({ where: { id: twin.studentId }, data: { guardians: { connect: { id: me.id } } } })
    await giveTo(twin.memberId, twin.studentId)
  }
  const other = parents.length === 1 ? parents[0] : null
  if (other && !(await coParentsOf(me.id)).includes(other.id)) {
    await prisma.guardianInvite.create({ data: { fromGuardianId: other.id, toGuardianId: me.id, firstName: me.firstName, lastName: me.lastName || null, phone: me.phoneNumber, role, status: 'ACCEPTED', viaBranch: true, createdById: user.id, acceptedAt: new Date(), studentIds: [twin.name] } })
  }
  const child = twin.child.split(' ')[0]
  await notifyUsers(parents.map((p) => p.userId), 'FAMILY_PARENT_LINKED', {
    title: `The branch linked ${me.firstName} (${t.en.toLowerCase()})`, titleAr: `الفرع ربط ${me.firstName} (${t.ar}) بحساب العيلة`,
    message: `Now follows: ${child}. Not you? Call the branch.`, messageAr: `${role === 'MOTHER' ? 'بقت تتابع' : 'بقى يتابع'}: ${child}. لو مش انتم اللي طلبتم كلّموا الفرع.`,
  })
  await notifyUsers([me.userId], 'FAMILY_PARENT_LINKED', {
    title: `${child} is in one file now`, titleAr: `${child} بقى ملف واحد ليكم انتم الاتنين`,
    message: 'You and the other parent follow the same child.', messageAr: 'انت وولي الأمر التاني بتتابعوا نفس الطفل من غير ما يتسجّل مرتين.',
  })
  return { ok: true, value: { name: twin.name, studentId: twin.studentId } }
}

/** A child just added to an account looks like a child somewhere else → the front desk hears once, before any booking. */
export async function warnTwin(memberId: string) {
  try {
    const m = await prisma.familyMember.findUnique({ where: { id: memberId }, include: { guardian: { select: G } } })
    if (!m || m.isSelf || m.guardian.selfAccount || !normName(m.firstName)) return
    const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true, role: true } })
    const t = owner ? (await twinsOf(owner, m.guardianId)).find((x) => x.memberId === m.id) : null
    if (!t) return
    const campusId = t.studentId ? (await prisma.student.findUnique({ where: { id: t.studentId }, select: { campusId: true } }))?.campusId : null
    const by = t.parents.map((p) => p.name).join(', ') || '—'
    await notifyUsers(await usersWithPermission('family_accounts', 'update', campusId), 'STUDENT_MERGE', {
      title: 'One child in two family accounts?', titleAr: 'طفل واحد في حسابين؟',
      message: `${m.guardian.firstName} added ${t.child}; it looks like ${t.name} (${by}). Family accounts → open the account → «the same child».`,
      messageAr: `${m.guardian.firstName} ضاف ${t.child}، وشكله نفس ${t.name} (${by}). من «حسابات العائلات» افتح الحساب ودوس «نفس الطفل».`,
      relatedId: m.guardianId,
    })
  } catch (e) { console.warn('[FAMILY TWINS] warn', e) }
}
