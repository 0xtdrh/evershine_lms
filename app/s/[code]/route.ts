/** S125: a short link /s/<code> → its page inside the site (counted). Unknown codes go to the home page. */
import { NextRequest, NextResponse } from 'next/server'
import { openShortLink } from '@/lib/forms/short-links'
import { publicOrigin } from '@/lib/http/origin'

export async function GET(req: NextRequest, { params }: { params: Promise<{ code: string }> }) {
  const path = await openShortLink((await params).code)
  const origin = publicOrigin(req.headers, req.nextUrl.origin, process.env)
  return NextResponse.redirect(new URL(path ?? '/', origin), 302)
}
