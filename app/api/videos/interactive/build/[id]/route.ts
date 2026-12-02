/** Item 7: one «build it» photo — only for the student, the family, and staff who manage the group's lessons. Never cached. */
import { NextRequest, NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { buildPhotoFile } from '@/lib/videos/build-engine'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const f = await buildPhotoFile({ id: session.user.id, role: session.user.role as string, campusId: (session.user as { campusId?: string | null }).campusId ?? null }, (await params).id)
  if (!f) return errors.notFound('Photo')
  return new NextResponse(new Uint8Array(f.data), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Disposition': 'inline' } })
}
