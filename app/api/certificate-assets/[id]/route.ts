/**
 * 9-ب batch 3 (10/12): GET one certificate design image — the team (certificates:read), and since 13/12 a person who holds an
 * open certificate (a parent / student / instructor): the design on their own certificate stayed empty without it. Cached privately for a day.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { familyStudentIds } from '@/lib/certificates/family-print'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

async function holdsCertificate(me: { id: string; role: string }): Promise<boolean> {
  const students = await familyStudentIds(me)
  if (students?.length) return !!(await prisma.certificate.findFirst({ where: { studentId: { in: students }, status: 'VALID', isRevealed: true, holdReason: null }, select: { id: true } }))
  return !!(await prisma.staffCertificate.findFirst({ where: { userId: me.id, status: 'VALID' }, select: { id: true } }))
}

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  const me = { id: session!.user.id as string, role: session!.user.role as string }
  if (!checkPermission(me.role as never, 'certificates', 'read') && !(await holdsCertificate(me))) return errors.forbidden()
  const { id } = await params
  const a = await prisma.certificateAsset.findUnique({ where: { id: id.slice(0, 40) }, select: { mime: true, bytes: true } })
  if (!a) return errors.notFound('Image')
  return new Response(new Uint8Array(a.bytes), {
    headers: { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" },
  })
}
