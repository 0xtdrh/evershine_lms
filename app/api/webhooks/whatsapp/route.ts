/**
 * Meta's WhatsApp webhook (fix batch part د, 22/12). Public, but:
 *  - GET  = Meta's one-time check (hub.verify_token must equal WHATSAPP_VERIFY_TOKEN)
 *  - POST = message statuses + family replies, signed with X-Hub-Signature-256 (WHATSAPP_APP_SECRET); a bad signature → 401
 * Without the secrets everything answers 404 (switched off).
 */
import { NextRequest, NextResponse } from 'next/server'
import { handleWebhook, signatureOk } from '@/lib/whatsapp/engine'

export async function GET(req: NextRequest) {
  const want = process.env.WHATSAPP_VERIFY_TOKEN?.trim()
  const sp = req.nextUrl.searchParams
  if (!want) return new NextResponse('not found', { status: 404 })
  if (sp.get('hub.mode') === 'subscribe' && sp.get('hub.verify_token') === want) return new NextResponse(sp.get('hub.challenge') ?? '', { status: 200 })
  return new NextResponse('forbidden', { status: 403 })
}

export async function POST(req: NextRequest) {
  if (!process.env.WHATSAPP_APP_SECRET?.trim()) return new NextResponse('not found', { status: 404 })
  const raw = await req.text()
  if (raw.length > 500_000 || !signatureOk(raw, req.headers.get('x-hub-signature-256'))) return NextResponse.json({ ok: false }, { status: 401 })
  try {
    const r = await handleWebhook(JSON.parse(raw))
    return NextResponse.json({ ok: true, ...r })
  } catch (e) {
    console.error('[WHATSAPP_WEBHOOK]', e)
    // 200 anyway: Meta retries a failing webhook for days; the error is in the log
    return NextResponse.json({ ok: false })
  }
}
