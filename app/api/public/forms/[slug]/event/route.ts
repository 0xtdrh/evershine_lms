/** 6-1 forms (S126): a step of the form was reached — { session, kind: VIEW | STEP, step, src }. Never fails. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { rateLimit, requestIp } from '@/lib/rate-limit-db'
import { formEvent } from '@/lib/forms/engine'

export async function POST(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const limited = await rateLimit(`form-event:ip:${requestIp(req)}`, 60, 60_000)
  if (limited.ok) {
    const b = (await req.json().catch(() => null)) as { session?: string; kind?: string; step?: number; src?: string } | null
    if (b?.session && (b.kind === 'VIEW' || b.kind === 'STEP')) {
      await formEvent((await params).slug, b.session, b.kind, Number(b.step) || 0, typeof b.src === 'string' ? b.src.replace(/[^\w-]/g, '').slice(0, 60) || null : null)
    }
  }
  return successResponse({ ok: true })
}
