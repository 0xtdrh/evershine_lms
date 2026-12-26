/**
 * X02 (owner 29/11): the second parent. Pure rules: ./co-parent-rules.ts.
 *   1. INVITE (the main way): the first parent invites the other one (name + mobile) from the portal → a one-time link
 *      (WhatsApp). The invited parent opens it: signs in (same mobile) or makes the account → linked to ALL the inviter's
 *      children. Children booked later are linked to both (linkCoParents).
 *   2. BRANCH (when the first parent is not there): staff check the person and link him / her from the student page; the
 *      parents already linked are told. A new account gets a password link (never a known password).
 * One mother + one father per child, never a third account.
 */

import { createHash, randomBytes } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { canSeeStudent } from '@/lib/places/server'
import { notifyUsers } from '@/lib/notifications/events'
import { accountByPhone, canonicalPhone, newSetupLink } from '@/lib/accounts/engine'
import { phoneLoginEmail } from '@/lib/accounts/rules'
import { canAddParent, INVITE_DAYS, otherRole, parentRole, ROLE_TEXT, samePhone } from './co-parent-rules'

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; status?: number; code?: string; message?: string; value?: T }
const fail = (status: number, message: string, code?: string) => ({ ok: false, status, message, code })
const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }

async function guardianOf(userId: string) {
  return prisma.guardian.findUnique({ where: { userId }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, relationship: true, selfAccount: true } })
}
const parentsOfChild = (studentId: string) => prisma.guardian.findMany({ where: { students: { some: { id: studentId } }, selfAccount: false }, select: { id: true, userId: true, relationship: true, firstName: true } })
const childrenOf = async (guardianId: string) => (await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } } }, select: { id: true, firstName: true } }))

/** Parents linked as a pair (an accepted invite or a branch link). */
export async function coParentsOf(guardianId: string): Promise<string[]> {
  const rows = await prisma.guardianInvite.findMany({ where: { status: 'ACCEPTED', OR: [{ fromGuardianId: guardianId }, { toGuardianId: guardianId }] }, select: { fromGuardianId: true, toGuardianId: true } })
  return [...new Set(rows.flatMap((r) => [r.fromGuardianId, r.toGuardianId]).filter((x): x is string => !!x && x !== guardianId))]
}

/** X01: the other parent had written the same child in his own account → that copy joins the student (twins.ts). */
const absorb = async (studentIds: string[]) => { const { absorbCopies } = await import('./twins'); for (const id of studentIds) await absorbCopies(id) }

/** A child linked to one parent is linked to that parent's partner too (new bookings, admissions). Never breaks the caller. */
export async function linkCoParents(studentId: string) {
  try {
    const parents = await parentsOfChild(studentId)
    for (const p of parents) {
      for (const other of await coParentsOf(p.id)) {
        const now = await parentsOfChild(studentId)
        const g = await prisma.guardian.findUnique({ where: { id: other }, select: { id: true, relationship: true } })
        const role = parentRole(g?.relationship)
        if (!g || role === 'OTHER') continue
        if (canAddParent(now, role, g.id).ok) await prisma.student.update({ where: { id: studentId }, data: { guardians: { connect: { id: g.id } } } })
      }
    }
    await absorb([studentId])
  } catch (e) { console.warn('[CO-PARENTS] link', e) }
}

// ── 1. invite from the portal ─────────────────────────────────────────────

export async function myFamilyParents(user: User) {
  const me = await guardianOf(user.id)
  if (!me || me.selfAccount) return null
  const kids = await childrenOf(me.id)
  const others = await prisma.guardian.findMany({ where: { id: { not: me.id }, selfAccount: false, students: { some: { id: { in: kids.map((k) => k.id) } } } }, select: { id: true, firstName: true, lastName: true, relationship: true, phoneNumber: true } })
  const pending = await prisma.guardianInvite.findFirst({ where: { fromGuardianId: me.id, status: 'PENDING', expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
  const myRole = parentRole(me.relationship)
  return {
    me: { id: me.id, role: myRole }, children: kids.map((k) => k.firstName), suggestedRole: otherRole(myRole),
    others: others.map((o) => ({ id: o.id, name: `${o.firstName} ${o.lastName}`.trim(), role: parentRole(o.relationship), phoneEnd: o.phoneNumber.slice(-3) })),
    pending: pending ? { id: pending.id, firstName: pending.firstName, role: pending.role, phoneEnd: pending.phone.slice(-3), expiresAt: pending.expiresAt } : null,
  }
}

export async function createInvite(user: User, input: { firstName: string; lastName?: string | null; phone: string; role?: 'FATHER' | 'MOTHER' | null }): Promise<Outcome<{ token: string; path: string; expiresAt: Date; firstName: string }>> {
  if (user.role !== 'PARENT' && user.role !== 'GUARDIAN') return fail(403, 'Only a parent can invite · الدعوة لولي الأمر بس')
  const me = await guardianOf(user.id)
  if (!me || me.selfAccount) return fail(403, 'Only a parent can invite · الدعوة لولي الأمر بس')
  const role = otherRole(parentRole(me.relationship)) ?? input.role ?? null
  if (!role) return fail(400, 'Choose: father or mother · اختار: الأب ولا الأم', 'ROLE_NEEDED')
  const phone = canonicalPhone(input.phone)
  if (!phone) return fail(400, 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  if (samePhone(phone, me.phoneNumber)) return fail(400, 'This is your own number · ده رقمك انت')
  const kids = await childrenOf(me.id)
  if (!kids.length) return fail(409, 'Add your child first, then invite · ضيف ابنك الأول وبعدين ادعي', 'NO_CHILDREN')
  const target = await accountByPhone(phone)
  const blocked = []
  for (const k of kids) {
    if (await limitedFor(me.id, k.id)) { blocked.push(`${k.firstName}: ${'the branch decides who follows this child · الفرع هو اللي بيحدد مين يتابع الطفل ده'}`); continue }
    const c = canAddParent(await parentsOfChild(k.id), role, target?.id)
    if (!c.ok && c.code !== 'ALREADY_LINKED') blocked.push(`${k.firstName}: ${c.message}`)
  }
  if (blocked.length === kids.length) return fail(409, blocked.join(' — '), 'ROLE_TAKEN')
  const token = randomBytes(24).toString('base64url')
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000)
  await prisma.guardianInvite.updateMany({ where: { fromGuardianId: me.id, status: 'PENDING' }, data: { status: 'CANCELLED' } })
  await prisma.guardianInvite.create({ data: { fromGuardianId: me.id, tokenHash: sha(token), firstName: input.firstName.trim(), lastName: input.lastName?.trim() || null, phone, role, expiresAt, createdById: user.id } })
  return { ok: true, value: { token, path: `/family/join/${token}`, expiresAt, firstName: input.firstName.trim() } }
}

export async function cancelInvite(user: User, id: string): Promise<Outcome> {
  const me = await guardianOf(user.id)
  const r = await prisma.guardianInvite.findUnique({ where: { id } })
  if (!me || !r || r.fromGuardianId !== me.id) return fail(404, 'Invite not found')
  if (r.status !== 'PENDING') return fail(409, 'Already used · اتستخدمت خلاص')
  await prisma.guardianInvite.update({ where: { id }, data: { status: 'CANCELLED' } })
  return { ok: true }
}

async function openInvite(token: string) {
  const r = await prisma.guardianInvite.findUnique({ where: { tokenHash: sha(token) } })
  if (!r || r.status !== 'PENDING' || !r.expiresAt || r.expiresAt < new Date() || !r.fromGuardianId) return null
  return r
}

export async function inviteInfo(token: string) {
  const r = await openInvite(token)
  if (!r) return null
  const from = await prisma.guardian.findUnique({ where: { id: r.fromGuardianId! }, select: { firstName: true } })
  const kids = await childrenOf(r.fromGuardianId!)
  return { from: from?.firstName ?? '', firstName: r.firstName, role: r.role, phoneEnd: r.phone.slice(-3), children: kids.map((k) => k.firstName), hasAccount: !!(await accountByPhone(r.phone)) }
}

/** Links `guardianId` to every child of the inviter it may join; returns the names linked / skipped. */
/** X13: the branch switched something off for this parent and child → that child is not shared by this parent's invite. */
async function limitedFor(guardianId: string, studentId: string): Promise<boolean> {
  const a = await prisma.guardianAccess.findUnique({ where: { guardianId_studentId: { guardianId, studentId } } }).catch(() => null)
  return !!a && (!a.money || !a.learning || !a.media || !a.requests || a.noPickup)
}

async function linkToChildrenOf(fromGuardianId: string, guardianId: string, role: 'FATHER' | 'MOTHER') {
  const linked: string[] = [], skipped: string[] = []
  const kids = await childrenOf(fromGuardianId)
  for (const k of kids) {
    if (await limitedFor(fromGuardianId, k.id)) { skipped.push(k.firstName); continue }
    const c = canAddParent(await parentsOfChild(k.id), role, guardianId)
    if (c.ok) { await prisma.student.update({ where: { id: k.id }, data: { guardians: { connect: { id: guardianId } } } }); linked.push(k.firstName) }
    else if (c.code === 'ALREADY_LINKED') linked.push(k.firstName)
    else skipped.push(k.firstName)
  }
  await absorb(kids.map((k) => k.id))
  return { linked, skipped }
}

/**
 * The invited parent accepts. Signed in: the account's mobile must be the invited one. Not signed in: makes the account
 * (password chosen here); an account that already exists for that mobile must sign in first.
 */
export async function acceptInvite(token: string, by: { userId?: string | null; password?: string | null; lastName?: string | null }): Promise<Outcome<{ phone: string; linked: string[]; skipped: string[]; newAccount: boolean }>> {
  const r = await openInvite(token)
  if (!r) return fail(410, 'This invite has expired or was used. Ask for a new one · الدعوة دي انتهت أو اتستخدمت. اطلب واحدة جديدة', 'LINK_BAD')
  const role = r.role === 'MOTHER' ? 'MOTHER' : 'FATHER'
  // test 16/12: the mother's invite speaks to her in the feminine, refusals too
  const she = role === 'MOTHER'
  let guardianId: string
  let newAccount = false
  if (by.userId) {
    const g = await guardianOf(by.userId)
    if (!g) return fail(403, she ? 'Sign out, then open the invite again · اخرجي من الحساب ده وافتحي الدعوة تاني (ده مش حساب ولي أمر)' : 'Sign out, then open the invite again · اخرج من الحساب ده وافتح الدعوة تاني (ده مش حساب ولي أمر)', 'NOT_PARENT')
    if (!samePhone(g.phoneNumber, r.phone)) return fail(403, 'This invite is for another mobile number · الدعوة دي لرقم موبايل تاني', 'OTHER_PHONE')
    if (parentRole(g.relationship) === 'OTHER') await prisma.guardian.update({ where: { id: g.id }, data: { relationship: ROLE_TEXT[role].rel } })
    guardianId = g.id
  } else {
    if (await accountByPhone(r.phone)) return fail(409, 'This mobile already has an account: sign in, then open the invite again · الرقم ده عليه حساب: ادخل بيه وافتح الدعوة تاني', 'NEED_SIGN_IN')
    if (!by.password || by.password.length < 8) return fail(400, 'Choose a password of 8 or more · اختار باسورد 8 حروف أو أكتر')
    const passwordHash = await hash(by.password, ARGON2_OPTIONS)
    const g = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email: phoneLoginEmail(r.phone), passwordHash, role: 'GUARDIAN', isActive: true, displayName: `${r.firstName} ${by.lastName ?? r.lastName ?? ''}`.trim(), profileSource: 'INVITE' } })
      return tx.guardian.create({ data: { userId: user.id, firstName: r.firstName, lastName: by.lastName?.trim() || r.lastName || '', phoneNumber: r.phone, relationship: ROLE_TEXT[role].rel, signupSource: 'INVITE' } })
    })
    guardianId = g.id
    newAccount = true
  }
  const res = await linkToChildrenOf(r.fromGuardianId!, guardianId, role)
  await prisma.guardianInvite.update({ where: { id: r.id }, data: { status: 'ACCEPTED', toGuardianId: guardianId, acceptedAt: new Date(), studentIds: res.linked as never } })
  const from = await prisma.guardian.findUnique({ where: { id: r.fromGuardianId! }, select: { userId: true } })
  const t = ROLE_TEXT[role]
  await notifyUsers([from?.userId], 'FAMILY_PARENT_LINKED', {
    title: `${r.firstName} joined your family account`, titleAr: `${r.firstName} (${t.ar}) انضم لحساب العيلة`,
    message: `Now follows: ${res.linked.join(', ')}`, messageAr: `بقى يتابع: ${res.linked.join('، ')}`,
  })
  return { ok: true, value: { phone: r.phone, ...res, newAccount } }
}

// ── 2. at the branch (the first parent is not there) ───────────────────────

export async function branchLinkParent(user: User, input: { studentId: string; firstName: string; lastName?: string | null; phone: string; role: 'FATHER' | 'MOTHER'; siblings?: boolean }): Promise<Outcome<{ guardianId: string; linked: string[]; skipped: string[]; setupPath: string | null }>> {
  if (!checkPermission(user.role as Role, 'students', 'update') || !(await canSeeStudent(user as never, input.studentId))) return fail(403, 'Not allowed · مش من صلاحيتك')
  const phone = canonicalPhone(input.phone)
  if (!phone) return fail(400, 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  const first = await parentsOfChild(input.studentId)
  const existing = await accountByPhone(phone)
  const c = canAddParent(first, input.role, existing?.id)
  if (!c.ok) return fail(409, c.message ?? '', c.code)
  let guardianId = existing?.id ?? null
  let setupPath: string | null = null
  if (!guardianId) {
    // a new account opens only from a password link the parent receives (staff never know the password)
    const passwordHash = await hash(randomBytes(24).toString('hex'), ARGON2_OPTIONS)
    const g = await prisma.$transaction(async (tx) => {
      const u = await tx.user.create({ data: { email: phoneLoginEmail(phone), passwordHash, role: 'GUARDIAN', isActive: true, displayName: `${input.firstName} ${input.lastName ?? ''}`.trim(), profileSource: 'STAFF' } })
      return tx.guardian.create({ data: { userId: u.id, firstName: input.firstName.trim(), lastName: input.lastName?.trim() || '', phoneNumber: phone, relationship: ROLE_TEXT[input.role].rel, signupSource: 'STAFF' } })
    })
    guardianId = g.id
    setupPath = (await newSetupLink(g.id, user.id)).path
  } else if (parentRole((await prisma.guardian.findUnique({ where: { id: guardianId }, select: { relationship: true } }))?.relationship) === 'OTHER') {
    await prisma.guardian.update({ where: { id: guardianId }, data: { relationship: ROLE_TEXT[input.role].rel } })
  }
  // this child, and (when asked) the brothers / sisters of the parents already linked
  const ids = new Set([input.studentId])
  if (input.siblings) for (const p of first) for (const k of await childrenOf(p.id)) ids.add(k.id)
  const linked: string[] = [], skipped: string[] = []
  for (const id of ids) {
    if (id !== input.studentId && !(await canSeeStudent(user as never, id))) continue
    const s = await prisma.student.findUnique({ where: { id }, select: { firstName: true } })
    const cc = canAddParent(await parentsOfChild(id), input.role, guardianId)
    if (cc.ok) { await prisma.student.update({ where: { id }, data: { guardians: { connect: { id: guardianId } } } }); linked.push(s?.firstName ?? '') }
    else if (cc.code === 'ALREADY_LINKED') linked.push(s?.firstName ?? '')
    else skipped.push(s?.firstName ?? '')
  }
  await absorb([...ids])
  await prisma.guardianInvite.create({ data: { fromGuardianId: first[0]?.id ?? null, toGuardianId: guardianId, firstName: input.firstName.trim(), lastName: input.lastName?.trim() || null, phone, role: input.role, status: 'ACCEPTED', viaBranch: true, createdById: user.id, acceptedAt: new Date(), studentIds: linked as never } })
  const t = ROLE_TEXT[input.role]
  // owner: the parent already there is told
  await notifyUsers(first.map((p) => p.userId), 'FAMILY_PARENT_LINKED', {
    title: `The branch linked ${input.firstName} (${t.en.toLowerCase()})`, titleAr: `الفرع ربط ${input.firstName} (${t.ar}) بحساب العيلة`,
    message: `Now follows: ${linked.join(', ')}. Not you? Call the branch.`, messageAr: `بقى يتابع: ${linked.join('، ')}. لو مش انت اللي طلبت كلّم الفرع.`,
  })
  return { ok: true, value: { guardianId, linked, skipped, setupPath } }
}
