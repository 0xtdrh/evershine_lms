/**
 * S2775: the link of an ad (/a/<code>) — counts the click, remembers the ad in this browser until it is closed, opens the page.
 * /a/puzzle = the shared card of the puzzle of the day (S2776). An unknown or stopped ad just opens the registration page.
 */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { publicOrigin } from '@/lib/http/origin'
import { clientIpFrom } from '@/lib/http/client-ip'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'
import { AD_COOKIE, PUZZLE, adPath, isPerson, validCode, whatsappText } from '@/lib/ads/rules'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toLowerCase()
  const origin = publicOrigin(req.headers, req.nextUrl.origin, process.env)
  const go = (to: string, remember?: string) => {
    const r = NextResponse.redirect(new URL(to, origin), 302)
    if (remember) r.cookies.set(AD_COOKIE, remember, { path: '/', httpOnly: true, sameSite: 'lax', secure: origin.startsWith('https') })
    r.headers.set('Cache-Control', 'no-store')
    return r
  }
  if (code === PUZZLE) return go('/gym', PUZZLE)
  const ad = validCode(code) ? await prisma.adLink.findUnique({ where: { code } }).catch(() => null) : null
  if (!ad || !ad.active) return go('/register')
  // one person pressing ten times is one click a day
  if (isPerson(req.headers.get('user-agent')) && (await rateLimit(`ad:${ad.id}:${clientIpFrom(req.headers) ?? 'unknown'}`, 1, 24 * HOUR)).ok) {
    await prisma.adLink.update({ where: { id: ad.id }, data: { clicks: { increment: 1 } } }).catch(() => null)
  }
  if (ad.target === 'WHATSAPP') {
    const { getSiteContent } = await import('@/lib/site/content-store')
    const { waHref } = await import('@/lib/ui/whatsapp')
    const phone = (await getSiteContent()).contact.whatsapp
    if (phone) return NextResponse.redirect(`${waHref(phone).split('?')[0]}?text=${encodeURIComponent(whatsappText(ad.message, ad.name, ad.code))}`, 302)
  }
  return go(adPath(ad.target, ad.targetRef), ad.code)
}
