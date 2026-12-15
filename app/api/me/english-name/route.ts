/**
 * S1008 (owner 15/12): «complete your data» — the signed-in person's own English name.
 * A STUDENT keeps it on the student file (fullNameEn, printed on certificates); staff and instructors on their account.
 * Parents fill their children's from the parent home card (/api/guardian-portal/profile-gaps).
 * GET → { applies, nameEn } · PUT { nameEn } saves it.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { cleanEnglishName } from '@/lib/people/english-name'

export const dynamic = 'force-dynamic'

const FAMILY = ['PARENT', 'GUARDIAN']

async function current(userId: string, role: string) {
  if (FAMILY.includes(role)) return { applies: false, nameEn: null as string | null }
  if (role === 'STUDENT') {
    const s = await prisma.student.findFirst({ where: { userId }, select: { fullNameEn: true } })
    return { applies: !!s, nameEn: s?.fullNameEn || null }
  }
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { nameEn: true } })
  return { applies: !!u, nameEn: u?.nameEn || null }
}

export async function GET() {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  return successResponse(await current(s.user.id as string, String(s.user.role)))
}

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user?.id) return errors.unauthorized()
  const userId = s.user.id as string
  const role = String(s.user.role)
  if (FAMILY.includes(role)) return errors.forbidden('Parents add their children’s names from the home page · ولي الأمر بيكتب أسامي ولاده من الصفحة الرئيسية')
  const body = await req.json().catch(() => null)
  const n = cleanEnglishName(body?.nameEn)
  if (!n.ok || !n.value) return errors.badRequest(n.message ?? 'Write the name in English · اكتب الاسم بالإنجليزي')
  if (role === 'STUDENT') {
    const st = await prisma.student.findFirst({ where: { userId }, select: { id: true } })
    if (!st) return errors.notFound('Student file not found · ملف الطالب مش موجود')
    await prisma.student.update({ where: { id: st.id }, data: { fullNameEn: n.value } })
  } else {
    await prisma.user.update({ where: { id: userId }, data: { nameEn: n.value } })
  }
  return successResponse({ applies: true, nameEn: n.value })
}
