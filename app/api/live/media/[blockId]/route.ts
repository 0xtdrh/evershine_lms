/** Item 8-أ: a picture / file of a live step → a short signed private link (?t&k as in /api/live/content). */
import { NextRequest, NextResponse } from 'next/server'
import { errors } from '@/lib/api-response'
import { curriculumMediaUrl } from '@/lib/cloudinary'
import { liveMedia } from '@/lib/live/engine'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ blockId: string }> }) {
  const sp = request.nextUrl.searchParams
  try {
    const m = await liveMedia(String(sp.get('t') ?? '').slice(0, 64), sp.get('k') ?? 'student', (await params).blockId)
    if (!m?.publicId || !m.resourceType) return errors.notFound('File')
    const res = NextResponse.redirect(curriculumMediaUrl(m.publicId, m.resourceType, m.format, 'TechNova'), 302)
    res.headers.set('Cache-Control', 'private, no-store')
    res.headers.set('Referrer-Policy', 'no-referrer')
    return res
  } catch (e) { return liveFail(e) }
}
