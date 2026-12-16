/**
 * Schools pack B piece 2 — PUBLIC: a parent activates the account with the child's family code (paper / link / QR).
 * GET ?code=  → the child's FIRST name + class + school (nothing else), or its state. Rate-limited (codes cannot be guessed).
 * POST { code, phone, firstName, lastName, password, birthDate?, gender?, photos } → a new family account + the child
 * (or HELD when the mobile differs from the school list). A mobile that already has an account → 409: sign in first.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, errorResponse, successResponse } from '@/lib/api-response'
import { rateLimit, requestIp, MINUTE, HOUR } from '@/lib/rate-limit-db'
import { activateNew, inviteInfo } from '@/lib/class-lists/invites'
import { AccountError } from '@/lib/accounts/engine'

const body = z.object({
  code: z.string().min(6).max(20),
  phone: z.string().min(8).max(20),
  firstName: z.string().trim().min(2).max(40),
  lastName: z.string().trim().min(2).max(40),
  password: z.string().min(8).max(100),
  birthDate: z.string().max(20).optional().nullable(),
  gender: z.enum(['MALE', 'FEMALE']).optional().nullable(),
  photos: z.boolean().optional(),
}).superRefine((v, ctx) => {
  const digits = v.phone.replace(/\D/g, '')
  if (digits && v.password.replace(/\D/g, '') === digits) ctx.addIssue({ code: 'custom', path: ['password'], message: 'Do not use your phone number as the password · متستخدمش رقم الموبايل كباسورد' })
})

const slow = () => errorResponse('TOO_MANY', 'Too many tries, wait a little · محاولات كتير، استنى شوية', 429)

export async function GET(request: NextRequest) {
  if (!(await rateLimit(`activate-look:${requestIp(request)}`, 30, 10 * MINUTE)).ok) return slow()
  const info = await inviteInfo(request.nextUrl.searchParams.get('code') ?? '')
  if (!info) return errors.notFound('This code is wrong · الكود ده غلط')
  return successResponse(info)
}

export async function POST(request: NextRequest) {
  if (!(await rateLimit(`activate:${requestIp(request)}`, 10, HOUR)).ok) return slow()
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.badRequest(parsed.error.issues[0]?.message ?? 'Check the form · راجع البيانات')
  try {
    const d = parsed.data as Parameters<typeof activateNew>[1] & { code: string }
    return successResponse(await activateNew(d.code, d))
  } catch (e) {
    if (e instanceof AccountError) return errorResponse(e.code, e.message, e.code === 'ACCOUNT_EXISTS' ? 409 : 400)
    throw e
  }
}
