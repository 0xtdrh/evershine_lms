import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { isOwnCloudinaryUrl, sanitizeCloudinaryError, uploadPaymentProofToCloudinary } from '@/lib/cloudinary'
import { z } from 'zod'
import { withMonthLock } from '@/lib/month-close/with-lock'

const uploadProofSchema = z.object({
  // Only files in OUR Cloudinary account (uploaded with /api/upload); any other
  // link could send staff to a phishing or malware page when they open it.
  proofUrl: z
    .string()
    .url('Invalid image URL')
    .refine((u) => isOwnCloudinaryUrl(u), 'The proof must be uploaded through the system'),
  proofRemarks: z.string().max(500).optional(),
  amount: z.number().positive().max(10_000_000).optional(),
})

const MAX_PROOF_SIZE = 4 * 1024 * 1024

async function POST_(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()

  const { id: invoiceId } = await params

  const invoice = await prisma.feeInvoice.findUnique({
    where: { id: invoiceId },
    select: { id: true, studentId: true, status: true, totalAmount: true, paidAmount: true, classSectionId: true },
  })

  if (!invoice) return errors.notFound('Fee invoice')
  if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
    return errors.conflict(`Cannot upload proof for a ${invoice.status.toLowerCase()} invoice`)
  }

  let proofUrl: string
  let proofRemarks: string | undefined
  let declaredAmount: number | undefined

  // Verify ownership
  if (session.user.role === 'STUDENT') {
    // owner 7/12: invoices hidden by the parent are hidden here too
    const view = await (await import('@/lib/family/student-money')).studentMoneyView(session.user.id)
    if (!view?.invoices || view.studentId !== invoice.studentId) return errors.forbidden()
  } else {
    const linked = await prisma.student.findFirst({
      where: {
        id: invoice.studentId,
        OR: [
          { parents: { some: { userId: session.user.id } } },
          { guardians: { some: { userId: session.user.id } } },
        ],
      },
      select: { id: true },
    })
    if (!linked) return errors.forbidden()
    if (!(await (await import('@/lib/family/access')).parentMay(session.user.id, invoice.studentId, 'MONEY'))) return errors.forbidden() // X13
  }

  const contentType = request.headers.get('content-type') ?? ''
  if (contentType.includes('multipart/form-data') || !contentType.includes('application/json')) {
    let formData: FormData
    try {
      formData = await request.formData()
    } catch {
      return errors.validation({ errors: [{ path: [], message: 'Invalid form data' }] } as never)
    }

    const file = formData.get('file')
    const remarks = formData.get('remarks')
    const amountRaw = formData.get('amount')
    if (!file || typeof file === 'string' || typeof file.arrayBuffer !== 'function') {
      return errors.validation({ errors: [{ path: ['file'], message: 'Payment proof file is required' }] } as never)
    }
    if (file.size > MAX_PROOF_SIZE) {
      return errors.validation({ errors: [{ path: ['file'], message: 'Payment proof too large. Maximum allowed size is 4 MB. · صورة الإيصال كبيرة — 4 ميجا بالكتير.' }] } as never)
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    try {
      proofUrl = await uploadPaymentProofToCloudinary(buffer, `${invoiceId}-${Date.now()}`)
    } catch (uploadErr: unknown) {
      const message = uploadErr instanceof Error ? uploadErr.message : 'Payment proof upload failed'
      if (message.startsWith('Invalid payment proof') || message.startsWith('Payment proof too large')) {
        return errors.validation({ errors: [{ path: ['file'], message }] } as never)
      }
      console.error('[FEE_PROOF_UPLOAD]', sanitizeCloudinaryError(uploadErr))
      return errorResponse(
        'PAYMENT_PROOF_UPLOAD_FAILED',
        'Payment proof upload failed. Please verify Cloudinary configuration and try again.',
        500
      )
    }
    proofRemarks = typeof remarks === 'string' ? remarks.slice(0, 500) : undefined
    if (typeof amountRaw === 'string' && amountRaw.trim()) {
      const n = Number(amountRaw)
      if (!Number.isFinite(n) || n <= 0) {
        return errors.validation({ errors: [{ path: ['amount'], message: 'Enter a valid amount' }] } as never)
      }
      declaredAmount = n
    }
  } else {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return errors.validation({ errors: [{ path: [], message: 'Invalid JSON' }] } as never)
    }

    const parsed = uploadProofSchema.safeParse(body)
    if (!parsed.success) return errors.validation(parsed.error)

    proofUrl = parsed.data.proofUrl
    proofRemarks = parsed.data.proofRemarks
    declaredAmount = parsed.data.amount
  }

  const remaining = Number(invoice.totalAmount) - Number(invoice.paidAmount)
  if (declaredAmount !== undefined) {
    if (declaredAmount > remaining) {
      return errors.conflict(`Amount exceeds the remaining balance of ${remaining}`)
    }
    if (invoice.classSectionId) {
      const group = await prisma.classSection.findUnique({
        where: { id: invoice.classSectionId },
        select: { installmentsAllowed: true },
      })
      if (group && !group.installmentsAllowed && declaredAmount < remaining) {
        return errors.conflict('This group does not allow paying in installments — the full remaining balance must be paid at once')
      }
    }
  }

  const updatedInvoice = await prisma.$transaction(async (tx) => {
    const res = await tx.feeInvoice.update({
      where: { id: invoiceId },
      data: {
        proofUrl,
        proofRemarks,
        proofUploadedAt: new Date(),
        proofStatus: 'PENDING',
        proofDeclaredAmount: declaredAmount ?? null,
      },
    })

    await tx.auditLog.create({
      data: {
        userId: session.user.id,
        action: 'UPDATE',
        entityType: 'FeeInvoice',
        entityId: invoiceId,
        changes: { proofStatus: 'PENDING', proofUrl },
      },
    })

    return res
  })

  return successResponse(updatedInvoice, { message: 'Payment proof submitted for approval' })
}

// a03: a write into a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
