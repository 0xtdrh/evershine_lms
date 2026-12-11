/**
 * Partners B2 (staff): the money side of one partner.
 * GET  — objections, transfer pictures (no bytes), late statements, the settings. partner_finance:read
 * POST { action } — monthly (partner_finance:create: last month's statement now) | share (partner_finance:update) | answer | proof.decide | settings (partner_finance:approve) |
 *        block (Super Admin: stop / allow new groups at a partner whose money is late)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { monthlyNow, answerObjection, decideProof, saveMoneySettings, setGroupsBlock, shareStatement, staffMoney } from '@/lib/partner-portal/money'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partner_finance', 'read')
  if (denied) return denied
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  return successResponse(await staffMoney(id))
}

async function POST_(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const { id } = await params
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const need = (action: 'update' | 'approve') => requirePermission(role, 'partner_finance', action)
  const str = (v: unknown) => (typeof v === 'string' ? v : '')
  switch (b.action) {
    case 'share': {
      const no = need('update'); if (no) return no
      // the statement must be this partner's
      if (!(await prisma.partnerStatement.count({ where: { id: str(b.statementId), partnerId: id } }))) return errors.notFound('Statement')
      return outcome(await shareStatement(str(b.statementId)), 'Sent to the partner · اتبعت للشريك')
    }
    case 'monthly': { const no = requirePermission(role, 'partner_finance', 'create'); if (no) return no; return outcome(await monthlyNow(session.user.id, id), 'Made · اتعمل') }
    case 'answer': { const no = need('approve'); if (no) return no; return outcome(await answerObjection(session.user.id, id, str(b.objectionId), b.answer), 'Answered · اترد') }
    case 'proof.decide': { const no = need('approve'); if (no) return no; return outcome(await decideProof(session.user.id, id, str(b.proofId), b.accept === true, b.note), 'Saved · اتحفظ') }
    case 'settings': { const no = need('approve'); if (no) return no; return successResponse(await saveMoneySettings(session.user.id, b.settings), 'Saved · اتحفظ') }
    case 'block': {
      if (role !== 'SUPER_ADMIN') return errors.forbidden('Only the owner stops new groups at a partner · المالك بس هو اللي يوقف الجروبات الجديدة عند شريك')
      return outcome(await setGroupsBlock(session.user.id, id, b.blocked === true), 'Saved · اتحفظ')
    }
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
// a03: accepting a transfer picture writes a payment — a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
