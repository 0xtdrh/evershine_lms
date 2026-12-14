/**
 * S967 + S969 (owner 14/12): the platform fees of ALL my children in one go.
 *  GET  — every child whose lessons are closed (or close within 3 days): what is due, what the wallet covers, what is missing.
 *  POST — JSON { studentIds } : each child whose own wallet covers the fee is paid from it at once.
 *         multipart: file + studentIds (comma separated) : ONE transfer receipt for the children who are short — one line per
 *         child for the branch to check, each tied to its own invoice.
 * Money area (X13) only. The wallet of one child never pays for another here (moving money between them is in the wallet).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { sanitizeCloudinaryError, uploadPaymentProofToCloudinary } from '@/lib/cloudinary'
import { lockCard, lockInvoices, payLockFromWallet } from '@/lib/fees-extra/lock'
import { payPlan } from '@/lib/portal/pay-plan'
import { minimumTopUp, requestProofTopUp } from '@/lib/wallet/engine'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { withMonthLock } from '@/lib/month-close/with-lock'

export const dynamic = 'force-dynamic'
const MAX = 4 * 1024 * 1024

async function family(userId: string) {
  const kids = []
  for (const c of await getChildrenForGuardianUser(userId, 'MONEY')) {
    const lock = await lockCard(c.id, true)
    if (!lock?.money || lock.refunded) continue // S973: a fee given back has no invoice to pay
    const plan = payPlan(lock.money.amount, lock.money.wallet, await minimumTopUp(c.id))
    kids.push({ studentId: c.id, name: c.firstName, state: lock.state, at: lock.at, amount: lock.money.amount, wallet: lock.money.wallet, checking: lock.money.checking, covered: plan.kind === 'WALLET', transfer: plan.topUp })
  }
  return kids
}

async function parent() {
  const session = await auth()
  if (!session?.user) return { err: errors.unauthorized() }
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return { err: errors.forbidden() }
  return { userId: session.user.id }
}

export async function GET() {
  const p = await parent()
  if (p.err) return p.err
  return successResponse({ kids: await family(p.userId!) })
}

async function POST_(request: NextRequest) {
  const p = await parent()
  if (p.err) return p.err
  const limited = await rateLimit(`wallet-pay:user:${p.userId}`, 10, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)

  const multipart = !(request.headers.get('content-type') ?? '').includes('application/json')
  let ids: string[] = [], file: File | null = null
  if (multipart) {
    const form = await request.formData().catch(() => null)
    if (!form) return errors.badRequest('Invalid form data')
    ids = String(form.get('studentIds') ?? '').split(',').filter(Boolean)
    const f = form.get('file')
    if (!f || typeof f === 'string' || typeof f.arrayBuffer !== 'function') return errors.badRequest('Attach the transfer receipt · ارفق إيصال التحويل')
    if (f.size > MAX) return errors.badRequest('The receipt is too large. Maximum 4 MB. · صورة الإيصال كبيرة — 4 ميجا بالكتير.')
    file = f
  } else {
    const body = (await request.json().catch(() => null)) as { studentIds?: unknown } | null
    ids = Array.isArray(body?.studentIds) ? body.studentIds.filter((x): x is string => typeof x === 'string') : []
  }
  const mine = (await family(p.userId!)).filter((k) => ids.includes(k.studentId))
  if (!ids.length || mine.length !== new Set(ids).size) return errors.badRequest('Nothing to pay for this child any more · مفيش حاجة مطلوبة للطفل ده دلوقتي')

  const paid: { name: string; amount: number }[] = []
  const sent: { name: string; amount: number }[] = []
  for (const k of mine.filter((x) => x.covered)) {
    const amount = await payLockFromWallet(k.studentId, p.userId!, 'Paid from the wallet by the parent')
    if (amount) paid.push({ name: k.name, amount })
  }
  const short = mine.filter((k) => !k.covered && !k.checking)
  if (file && short.length) {
    let proofUrl: string
    try { proofUrl = await uploadPaymentProofToCloudinary(Buffer.from(await file.arrayBuffer()), `family-fee-${short[0].studentId}-${Date.now()}`) } catch (e) {
      console.error('[FAMILY_FEE_PROOF]', sanitizeCloudinaryError(e))
      return errors.badRequest('The receipt was not uploaded — try again · الإيصال ماترفعش، جرّب تاني')
    }
    const total = Math.round(short.reduce((s, k) => s + k.transfer, 0) * 100) / 100
    for (const k of short) {
      const first = (await lockInvoices(k.studentId))[0]
      const r = await requestProofTopUp({ studentId: k.studentId, amount: k.transfer, proofUrl, userId: p.userId!, invoiceId: first?.id ?? null, remarks: short.length > 1 ? `One receipt of ${total} EGP for ${short.length} children · إيصال واحد بـ ${total} ج.م لـ ${short.map((x) => x.name).join(' و')}` : null })
      if (r.ok) sent.push({ name: k.name, amount: k.transfer })
    }
  }
  if (!paid.length && !sent.length) return errors.badRequest('The wallet does not cover it — send a transfer receipt · المحفظة ماتكفيش، ابعت إيصال تحويل')
  return successResponse({ paid, sent })
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
