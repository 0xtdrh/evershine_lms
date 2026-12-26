/** 3-أ (S208): a picture of the practical work. ?t=<device> in class, else the signed-in instructor / child / family. Never cached or indexed. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { evidenceFile } from '@/lib/lesson-plan/teams'
import { liveFail } from '@/lib/live/http'

export const dynamic = 'force-dynamic'
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const token = request.nextUrl.searchParams.get('t')?.slice(0, 64)
  let user = null
  if (!token) { const { session, error } = await requireSession(); if (error || !session) return error!; user = { id: session.user.id, role: String(session.user.role) } }
  try {
    const f = await evidenceFile((await params).id, { token, user })
    return new Response(new Uint8Array(f.data), { headers: { 'Content-Type': f.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'X-Robots-Tag': 'noindex' } })
  } catch (e) { return liveFail(e) }
}
