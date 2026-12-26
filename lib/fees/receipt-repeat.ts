/** S2669: was this receipt (the same picture, or the same transfer number) used before? Server only. Rules: ./receipt-repeat-rules.ts. */
import { createHash } from 'crypto'
import { prisma } from '@/lib/prisma'
import { isOwnCloudinaryUrl } from '@/lib/cloudinary'
import { failedQuietly } from '@/lib/errors/quiet'
import { transferNumbers, type Repeat } from './receipt-repeat-rules'

export interface ReceiptOf { source: 'INVOICE' | 'TOPUP'; sourceId: string; studentId: string; url: string | null; text?: string | null }

/** The fingerprint of the picture, kept once per file. Never throws: a picture that does not load only means no photo check. */
export async function keepFingerprint(r: Omit<ReceiptOf, 'text'>): Promise<string | null> {
  try {
    if (!r.url) return null
    const urlKey = createHash('sha256').update(r.url).digest('hex'), had = await prisma.receiptPrint.findUnique({ where: { urlKey }, select: { hash: true } })
    if (had) return had.hash
    if (!isOwnCloudinaryUrl(r.url)) return null
    const res = await fetch(r.url, { signal: AbortSignal.timeout(6000) })
    if (!res.ok || Number(res.headers.get('content-length') ?? 0) > 12_000_000) return null
    const hash = createHash('sha256').update(Buffer.from(await res.arrayBuffer())).digest('hex')
    await prisma.receiptPrint.createMany({ data: [{ urlKey, hash, source: r.source, sourceId: r.sourceId, studentId: r.studentId }], skipDuplicates: true })
    return hash
  } catch (e) { failedQuietly('RECEIPT_PRINT', e); return null }
}

export async function repeatsOf(r: ReceiptOf): Promise<Repeat[]> {
  const out: Repeat[] = []
  const child = async (id: string) => { const s = await prisma.student.findUnique({ where: { id }, select: { firstName: true, lastName: true } }); return s ? `${s.firstName} ${s.lastName}`.trim() : '' }
  const push = async (why: Repeat['why'], source: string, sourceId: string, studentId: string, at: Date) => {
    const where = source === 'INVOICE' ? (await prisma.feeInvoice.findUnique({ where: { id: sourceId }, select: { challanNumber: true } }))?.challanNumber : (await prisma.walletTopUp.findUnique({ where: { id: sourceId }, select: { topUpNumber: true } }))?.topUpNumber ?? 'WALLET'
    if (where && !out.some((x) => x.where === where && x.why === why)) out.push({ why, where, child: await child(studentId), at: at.toISOString(), studentId })
  }
  const hash = await keepFingerprint(r)
  if (hash) {
    const urlKey = createHash('sha256').update(r.url!).digest('hex')
    const same = await prisma.receiptPrint.findMany({ where: { hash, urlKey: { not: urlKey } }, orderBy: { createdAt: 'asc' }, take: 10 })
    for (const s of same) {
      // the same invoice: only when money was already taken on it (a part payment, then the same receipt again), not a second upload after «no»
      if (s.source === r.source && s.sourceId === r.sourceId && (r.source !== 'INVOICE' || !(await prisma.feePayment.count({ where: { invoiceId: r.sourceId, status: 'COMPLETED', source: 'PROOF' } })))) continue
      await push('PHOTO', s.source, s.sourceId, s.studentId, s.createdAt)
    }
  }
  for (const no of transferNumbers(r.text)) {
    const [pays, invoices, topUps] = await Promise.all([
      prisma.feePayment.findMany({ where: { status: 'COMPLETED', OR: [{ transactionId: { contains: no } }, { remarks: { contains: no } }] }, select: { invoiceId: true, studentId: true, createdAt: true }, take: 5 }),
      prisma.feeInvoice.findMany({ where: { proofRemarks: { contains: no }, proofStatus: { in: ['PENDING', 'APPROVED'] }, ...(r.source === 'INVOICE' && { id: { not: r.sourceId } }) }, select: { id: true, studentId: true, proofUploadedAt: true, createdAt: true }, take: 5 }),
      prisma.walletTopUp.findMany({ where: { status: { in: ['PENDING', 'APPROVED'] }, source: { not: 'PAYMENT' }, OR: [{ transactionId: { contains: no } }, { remarks: { contains: no } }], ...(r.source === 'TOPUP' && { id: { not: r.sourceId } }) }, select: { id: true, studentId: true, createdAt: true }, take: 5 }),
    ])
    for (const p of pays) await push('NUMBER', 'INVOICE', p.invoiceId, p.studentId, p.createdAt)
    for (const i of invoices) await push('NUMBER', 'INVOICE', i.id, i.studentId, i.proofUploadedAt ?? i.createdAt)
    for (const t of topUps) await push('NUMBER', 'TOPUP', t.id, t.studentId, t.createdAt)
  }
  return out.slice(0, 5)
}
