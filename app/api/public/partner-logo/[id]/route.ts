/** S1232: a partner's logo (shown on event pages, tickets and prints). The picture only; its address changes when the logo does. */
import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'

export async function GET(_: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const l = await prisma.partnerLogo.findUnique({ where: { partnerId: (await params).id }, select: { mime: true, data: true } })
  if (!l) return new NextResponse(null, { status: 404 })
  return new NextResponse(new Uint8Array(l.data), { headers: { 'Content-Type': l.mime, 'Cache-Control': 'public, max-age=31536000, immutable', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" } })
}
