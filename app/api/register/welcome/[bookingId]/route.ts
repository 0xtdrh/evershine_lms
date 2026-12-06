/** Registration د5 S420: GET — the first session as a calendar file (.ics) — the family's own booking, or the desk. */
import { NextRequest, NextResponse } from 'next/server'
import { bookingIcs } from '@/lib/register/welcome-engine'
import { fail, who } from '@/lib/register/http'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ bookingId: string }> }) {
  const w = await who()
  if (w.error) return w.error
  try {
    const ics = await bookingIcs((await params).bookingId, w.who!.kind === 'FAMILY' ? w.who!.guardianId : null)
    return new NextResponse(ics, { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="technova-first-session.ics"', 'cache-control': 'private, no-store' } })
  } catch (e) { return fail(e) }
}
