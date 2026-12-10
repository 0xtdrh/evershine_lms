/**
 * 9-ب batch 3 (10/12): POST — upload a certificate design image (the body IS the image; header x-kind BACKGROUND | SIGNATURE).
 * PNG / JPEG / WEBP only (checked from the file's first bytes, not its name), ≤ 3 MB. certificates:approve (the designers).
 * Kept in our database (CertificateAsset) → works without Cloudinary; signatures never leave the team.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, createdResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { sniffImage, MAX_ASSET_BYTES } from '@/lib/certificates/assets'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'approve')) return errors.forbidden()
  const kind = request.headers.get('x-kind') === 'SIGNATURE' ? 'SIGNATURE' : 'BACKGROUND'
  if (Number(request.headers.get('content-length') ?? 0) > MAX_ASSET_BYTES) return errors.badRequest('The image is bigger than 3 MB · الصورة أكبر من 3 ميجا')
  const buf = Buffer.from(await request.arrayBuffer())
  if (buf.length > MAX_ASSET_BYTES) return errors.badRequest('The image is bigger than 3 MB · الصورة أكبر من 3 ميجا')
  const mime = sniffImage(buf)
  if (!mime) return errors.badRequest('Only PNG, JPG or WEBP images · صور PNG أو JPG أو WEBP بس')
  const a = await prisma.certificateAsset.create({ data: { kind, mime, bytes: buf, size: buf.length, createdById: session!.user.id as string }, select: { id: true } })
  return createdResponse({ id: a.id, url: `/api/certificate-assets/${a.id}` })
}
