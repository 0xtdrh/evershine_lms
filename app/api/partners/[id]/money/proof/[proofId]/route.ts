/** Partners B2 (staff): open the transfer picture a partner sent (partner_finance:read; every open is logged). */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { readProof } from '@/lib/partner-portal/money'

export const dynamic = 'force-dynamic'

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string; proofId: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partner_finance', 'read')
  if (denied) return denied
  const { id, proofId } = await params
  const d = await readProof(id, proofId)
  if (!d) return errors.notFound('File')
  await prisma.auditLog.create({ data: { userId: session.user.id, action: 'READ', entityType: 'PartnerPaymentProof', entityId: proofId, changes: { partner: id } } }).catch(() => undefined)
  return new Response(new Uint8Array(d.data), {
    headers: {
      'Content-Type': d.mime, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox",
      'Content-Disposition': `${d.mime === 'application/pdf' ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(d.fileName)}`,
    },
  })
}
