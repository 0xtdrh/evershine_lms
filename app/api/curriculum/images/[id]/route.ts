/** Batch 3 (owner 30/11): GET — a question picture (signed-in people only; never a public link). */

import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { id } = await params
  const img = await prisma.lessonImage.findUnique({ where: { id }, select: { data: true, mime: true, sha256: true } })
  if (!img) return errors.notFound('Picture')
  return new Response(new Uint8Array(img.data), {
    headers: { 'Content-Type': img.mime, 'Cache-Control': 'private, max-age=86400', ETag: `"${img.sha256.slice(0, 16)}"`, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'" },
  })
}
