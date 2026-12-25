/** S1917: one picture / voice of a game. Open (the public puzzle needs it): the library never holds a child's photo. Never run as a page. */
import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  const m = await prisma.dailyMedia.findUnique({ where: { id }, select: { mime: true, data: true } })
  if (!m) return new Response('Not found', { status: 404 })
  return new Response(new Uint8Array(m.data), { headers: { 'Content-Type': m.mime, 'Cache-Control': 'public, max-age=604800, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } })
}
