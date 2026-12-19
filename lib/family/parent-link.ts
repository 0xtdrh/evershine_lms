/**
 * Registration د2 (owner 6/12): a student who signed up ALONE asks a parent to take over — choice «أ»:
 *   1. the student writes the parent's name + mobile (optional, any time) → a one-time link /family/parent/<token>
 *      (sent by the student on WhatsApp; a parent who already has an account also gets a notification; the CRM file
 *      gets a note for the secretary);
 *   2. the parent opens it: signed in with THAT mobile → «accept»; a mobile with an account → sign in first; a new mobile
 *      → name + password → the account is made here;
 *   3. accepted → the student moves into the parent's family account: family members, bookings, course unlocks, tests and
 *      the gift claim move; real students get the parent linked (the student's own account is unlinked). The parent books
 *      and pays from now on; the child signs in with the student username (lib/accounts/username-engine.ts) once he is a
 *      student. The student's old self account is switched off then (its sessions end).
 */
import { createHash, randomBytes } from 'node:crypto'
import { hash } from '@node-rs/argon2'
import { prisma } from '@/lib/prisma'
import { notifyUsers } from '@/lib/notifications/events'
import { accountByPhone, canonicalPhone } from '@/lib/accounts/engine'
import { phoneLoginEmail } from '@/lib/accounts/rules'
import { samePhone } from './co-parent-rules'

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }
export const PARENT_LINK_DAYS = 7
export interface Outcome<T = undefined> { ok: boolean; status?: number; message?: string; value?: T }
const fail = (status: number, message: string) => ({ ok: false as const, status, message })

async function selfGuardianOf(userId: string) {
  return prisma.guardian.findUnique({ where: { userId }, select: { id: true, userId: true, firstName: true, lastName: true, phoneNumber: true, selfAccount: true, city: true, governorate: true, country: true } })
}

/** The student (self account) asks a parent. Older pending requests are cancelled. */
export async function requestParentLink(userId: string, input: { firstName: string; phone: string }): Promise<Outcome<{ token: string; path: string; firstName: string; hasAccount: boolean }>> {
  const me = await selfGuardianOf(userId)
  if (!me?.selfAccount) return fail(403, 'Only a student who signed up alone can ask a parent · ده للطالب اللي عامل حساب لوحده بس')
  const phone = canonicalPhone(input.phone)
  if (!phone) return fail(400, 'Enter a valid mobile number · اكتب رقم موبايل صحيح')
  if (samePhone(phone, me.phoneNumber)) return fail(400, 'This is your own number · ده رقمك انت')
  const first = input.firstName.trim().slice(0, 60)
  if (first.length < 2) return fail(400, 'Write the parent\'s name · اكتب اسم ولي الأمر')
  const target = await accountByPhone(phone)
  if (target && (await prisma.guardian.findUnique({ where: { id: target.id }, select: { selfAccount: true } }))?.selfAccount) return fail(409, 'This mobile is another student\'s own account · الرقم ده حساب طالب تاني')
  const token = randomBytes(24).toString('base64url')
  await prisma.parentLinkRequest.updateMany({ where: { fromGuardianId: me.id, status: 'PENDING' }, data: { status: 'CANCELLED' } })
  await prisma.parentLinkRequest.create({ data: { fromGuardianId: me.id, phone, firstName: first, tokenHash: sha(token), expiresAt: new Date(Date.now() + PARENT_LINK_DAYS * 86_400_000) } })
  const path = `/family/parent/${token}`
  // never breaks the request: the parent's bell + the CRM file (the secretary sees the request)
  try {
    if (target) {
      const u = await prisma.guardian.findUnique({ where: { id: target.id }, select: { userId: true } })
      if (u) await notifyUsers([u.userId], 'FAMILY_PARENT_LINKED', { title: `${me.firstName} wants you to follow and pay for the courses`, titleAr: `${me.firstName} عايزك تتابع وتدفع الكورسات`, message: 'Open the link they sent you on WhatsApp to accept.', messageAr: 'افتح اللينك اللي بعته لك على واتساب علشان توافق.' })
    }
  } catch (e) { console.warn('[PARENT_LINK] notify', e) }
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    await touchContact({ kind: 'STUDENT', name: `${me.firstName} ${me.lastName}`, phone: me.phoneNumber, guardianId: me.id, source: 'SIGNUP', event: { kind: 'NOTE', refType: 'PARENT_LINK', refId: me.id, note: `Asked a parent to take over: ${first} (${phone}) · طلب من ولي أمره يتابع: ${first} (${phone})` } })
  } catch (e) { console.warn('[PARENT_LINK] crm', e) }
  return { ok: true, value: { token, path, firstName: first, hasAccount: !!target } }
}

/** The student's own view: the pending request (to show / resend / cancel). */
export async function myParentLink(userId: string) {
  const me = await selfGuardianOf(userId)
  if (!me?.selfAccount) return null
  const r = await prisma.parentLinkRequest.findFirst({ where: { fromGuardianId: me.id, status: 'PENDING', expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
  return r ? { id: r.id, firstName: r.firstName, phoneEnd: r.phone.slice(-3), expiresAt: r.expiresAt } : null
}

export async function cancelParentLink(userId: string) {
  const me = await selfGuardianOf(userId)
  if (!me) return
  await prisma.parentLinkRequest.updateMany({ where: { fromGuardianId: me.id, status: 'PENDING' }, data: { status: 'CANCELLED' } })
}

async function pending(token: string) {
  const r = await prisma.parentLinkRequest.findUnique({ where: { tokenHash: sha(token) } })
  if (!r || r.status !== 'PENDING' || r.expiresAt < new Date()) return null
  return r
}

/** What the parent sees before accepting (no sign-in needed). */
export async function parentLinkInfo(token: string) {
  const r = await pending(token)
  if (!r) return null
  const from = await prisma.guardian.findUnique({ where: { id: r.fromGuardianId }, select: { firstName: true, lastName: true } })
  if (!from) return null
  return { student: `${from.firstName} ${from.lastName}`, firstName: r.firstName, phoneEnd: r.phone.slice(-3), hasAccount: !!(await accountByPhone(r.phone)) }
}

/** The parent accepts: signed in with the request's mobile, or a new account made here. */
export async function acceptParentLink(token: string, by: { userId?: string | null; password?: string | null; lastName?: string | null }): Promise<Outcome<{ phone: string; newAccount: boolean; moved: number }>> {
  const r = await pending(token)
  if (!r) return fail(410, 'This link has expired or was already used · اللينك ده انتهى أو اتستخدم')
  const from = await prisma.guardian.findUnique({ where: { id: r.fromGuardianId }, select: { id: true, userId: true, firstName: true, lastName: true, selfAccount: true, city: true, governorate: true, country: true } })
  if (!from?.selfAccount) return fail(410, 'This link has expired or was already used · اللينك ده انتهى أو اتستخدم')

  let parentId: string
  let newAccount = false
  if (by.userId) {
    const g = await prisma.guardian.findUnique({ where: { userId: by.userId }, select: { id: true, phoneNumber: true, selfAccount: true } })
    if (!g || !samePhone(g.phoneNumber, r.phone)) return fail(403, `Sign in with the mobile the student wrote (…${r.phone.slice(-3)}) · ادخل بالموبايل اللي الطالب كتبه (…${r.phone.slice(-3)})`)
    if (g.selfAccount) return fail(409, 'This mobile is another student\'s own account · الرقم ده حساب طالب تاني')
    if (g.id === from.id) return fail(400, 'This is the student\'s own account · ده حساب الطالب نفسه')
    parentId = g.id
  } else {
    if (await accountByPhone(r.phone)) return fail(409, 'This mobile already has an account: sign in first · الرقم ده عليه حساب: ادخل الأول')
    if (!by.password) return fail(400, 'Choose a password · اختار باسورد')
    const lastName = (by.lastName?.trim() || from.lastName).slice(0, 60)
    const passwordHash = await hash(by.password, ARGON2_OPTIONS)
    parentId = await prisma.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { email: phoneLoginEmail(r.phone), passwordHash, role: 'GUARDIAN', isActive: true, displayName: `${r.firstName} ${lastName}`, profileSource: 'WEBSITE' } })
      const g = await tx.guardian.create({ data: { userId: user.id, firstName: r.firstName, lastName, phoneNumber: r.phone, relationship: 'Guardian', signupSource: 'WEBSITE', selfAccount: false, country: from.country || 'Egypt', city: from.city, governorate: from.governorate } })
      return g.id
    })
    newAccount = true
  }

  // move the student into the parent's family
  const students = await prisma.student.findMany({ where: { guardians: { some: { id: from.id } } }, select: { id: true } })
  const moved = await prisma.$transaction(async (tx) => {
    const m = await tx.familyMember.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId, isSelf: false } })
    for (const s of students) await tx.student.update({ where: { id: s.id }, data: { guardians: { connect: { id: parentId }, disconnect: { id: from.id } } } })
    await tx.courseBooking.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
    await tx.courseUnlock.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
    await tx.testAttempt.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
    // the child's event tickets and passports go with him (S1331)
    await tx.eventBooking.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
    await tx.guestPassport.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
    await tx.parentLinkRequest.update({ where: { id: r.id }, data: { status: 'ACCEPTED', toGuardianId: parentId, acceptedAt: new Date() } })
    return m.count
  })
  // the gift claim moves when the parent has none (one gift per family)
  try {
    if (!(await prisma.giftClaim.count({ where: { guardianId: parentId } }))) await prisma.giftClaim.updateMany({ where: { guardianId: from.id }, data: { guardianId: parentId } })
  } catch (e) { console.warn('[PARENT_LINK] gift', e) }
  // the old self account: switched off when the child is already a student (he signs in with his student username);
  // before that it stays, so the child is never locked out (the parent books → the student sign-in is made)
  if (students.length) await prisma.user.update({ where: { id: from.userId }, data: { isActive: false, sessionsRevokedAt: new Date() } }).catch(() => null)
  try {
    const { touchContact } = await import('@/lib/crm/engine')
    await touchContact({ kind: 'FAMILY', name: `${r.firstName}`, phone: r.phone, guardianId: parentId, source: 'SIGNUP', event: { kind: 'NOTE', refType: 'PARENT_LINK', refId: r.id, note: `Took over ${from.firstName} ${from.lastName} (the student signed up alone) · استلم حساب ${from.firstName} ${from.lastName} (الطالب كان مسجّل لوحده)` } })
  } catch (e) { console.warn('[PARENT_LINK] crm', e) }
  return { ok: true, value: { phone: r.phone, newAccount, moved } }
}
