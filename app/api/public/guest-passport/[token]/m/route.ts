/** S1331: the list of video pieces of the guest's gift for one viewing (?v=<viewing>). The viewing belongs to this passport only. */
import { NextRequest } from 'next/server'
import { fail } from '@/lib/events/http'
import { giftManifest } from '@/lib/events/guest-passport'
import { VideoError } from '@/lib/videos/engine'
import { videoError } from '@/lib/videos/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    return new Response(await giftManifest((await params).token, req.nextUrl.searchParams.get('v') ?? ''), { headers: { 'Content-Type': 'application/vnd.apple.mpegurl', 'Cache-Control': 'private, no-store' } })
  } catch (e) { return e instanceof VideoError ? videoError(e) : fail(e) }
}
