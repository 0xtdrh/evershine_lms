/**
 * POST /api/guardian-portal/family/child-password — registration د2 (owner 5/12): the parent chooses a new password for
 * one of HIS children who is a student (the child signs in with the username «ahmed.tn24» shown in the family account).
 * The system never shows a password; the child's open sessions are signed out.
 */
import { NextRequest } from 'next/server'
import { hash } from '@node-rs/argon2'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { successResponse, errorResponse, errors } from '@/lib/api-response'
import { familyOf } from '@/lib/accounts/engine'
import { familySession } from '@/lib/accounts/portal'
import { passwordProblem } from '@/lib/security/password-policy'
import { rateLimit, HOUR } from '@/lib/rate-limit-db'

const ARGON2_OPTIONS = { memoryCost: 65536, timeCost: 3, parallelism: 4, outputLen: 32 }
const body = z.object({ person: z.string().min(3).max(60), password: z.string().min(1).max(100) })

export async function POST(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const rl = await rateLimit(`child-pw:${f.guardian.id}`, 20, HOUR)
  if (!rl.ok) return errorResponse('RATE_LIMITED', 'Too many tries · محاولات كتير', 429)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const person = (await familyOf(f.guardian.id)).find((p) => p.key === parsed.data.person)
  if (!person?.studentId) return errorResponse('NOT_FOUND', 'Not one of your children · مش من ولادك', 404)
  const { areasFor } = await import('@/lib/family/access')
  const a = await areasFor(f.session.user.id, person.studentId)
  if (!a.money || !a.learning || !a.media || !a.requests) return errorResponse('FORBIDDEN', "Ask the branch to change the child's password · اطلب من الفرع يغيّر باسورد الطفل", 403)
  const student = await prisma.student.findUnique({ where: { id: person.studentId }, select: { userId: true } })
  if (!student?.userId) return errorResponse('NOT_FOUND', 'No sign-in for this child yet · لسه مالوش دخول', 404)
  const weak = passwordProblem('STUDENT', parsed.data.password)
  if (weak) return errorResponse('WEAK_PASSWORD', `${weak.en} · ${weak.ar}`, 400)
  await prisma.user.update({ where: { id: student.userId }, data: { passwordHash: await hash(parsed.data.password, ARGON2_OPTIONS), mustChangePassword: false, sessionsRevokedAt: new Date() } })
  return successResponse({ ok: true })
}
