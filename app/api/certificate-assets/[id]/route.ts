/** 9-ب batch 3 (10/12): GET one certificate design image — team only (certificates:read). Cached privately for a day. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'read')) return errors.forbidden()
  const { id } = await params
  const a = await prisma.certificateAsset.findUnique({ where: { id: id.slice(0, 40) }, select: { mime: true, bytes: true } })
  if (!a) return errors.notFound('Image')
  return new Response(new Uint8Array(a.bytes), {
    headers: { 'Content-Type': a.mime, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" },
  })
}
