/** S1331: the key of the guest's gift video for one viewing (?v=<viewing>), only while it is still this passport's gift. */
import { NextRequest } from 'next/server'
import { fail } from '@/lib/events/http'
import { giftKey } from '@/lib/events/guest-passport'
import { VideoError } from '@/lib/videos/engine'
import { videoError } from '@/lib/videos/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const key = await giftKey((await params).token, req.nextUrl.searchParams.get('v') ?? '')
    return new Response(new Uint8Array(key), { headers: { 'Content-Type': 'application/octet-stream', 'Cache-Control': 'private, no-store' } })
  } catch (e) { return e instanceof VideoError ? videoError(e) : fail(e) }
}
