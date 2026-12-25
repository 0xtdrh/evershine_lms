'use client'

import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { notify } from '@/lib/notify'
import { FileText, ImageIcon, Upload, Loader2 } from 'lucide-react'
import { PaymentAccountsList } from '@/components/fees/PaymentAccountsList'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'

export interface FeeInvoiceSummary {
  id: string
  challanNumber: string
  month: string
  totalAmount: number | string
  paidAmount: number | string
}

type ProofUploadStrategy = 'direct' | 'signed'

interface UploadSignatureResponse {
  timestamp: number
  signature: string
  cloudName: string
  apiKey: string
  folder: string
  allowedFormats?: string
}

interface PaymentProofUploadModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  invoice: FeeInvoiceSummary | null
  uploadEndpoint: string
  uploadStrategy?: ProofUploadStrategy
  successMessage?: string
  successQueryKeys?: Array<string[]>
  maxFileSize?: number
}

export function PaymentProofUploadModal({
  open,
  onOpenChange,
  invoice,
  uploadEndpoint,
  uploadStrategy = 'direct',
  successMessage = 'Payment proof submitted successfully!',
  successQueryKeys = [],
  maxFileSize = 4 * 1024 * 1024,
}: PaymentProofUploadModalProps) {
  const queryClient = useQueryClient()
  const [proofFile, setProofFile] = useState<File | null>(null)
  const [proofRemarks, setProofRemarks] = useState('')
  const [proofAmount, setProofAmount] = useState('')
  const [isUploading, setIsUploading] = useState(false)

  if (!invoice) return null

  const remaining = Number(invoice.totalAmount) - Number(invoice.paidAmount)

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    if (!file) {
      setProofFile(null)
      return
    }

    const allowedTypes = ['image/jpeg', 'image/png', 'application/pdf']
    if (!allowedTypes.includes(file.type)) {
      notify.error(L('Only JPG, PNG, or PDF files are accepted', 'بيقبل JPG أو PNG أو PDF بس'))
      event.target.value = ''
      setProofFile(null)
      return
    }

    if (file.size > maxFileSize) {
      notify.error(L(`The file must be smaller than ${Math.round(maxFileSize / 1024 / 1024)} MB`, `الملف لازم يبقى أصغر من ${Math.round(maxFileSize / 1024 / 1024)} MB`))
      event.target.value = ''
      setProofFile(null)
      return
    }

    setProofFile(file)
  }

  const resetForm = () => {
    setProofFile(null)
    setProofRemarks('')
    setProofAmount('')
  }

  const invalidateSuccessQueries = () => {
    successQueryKeys.forEach((queryKey) => {
      if (queryKey.length) {
        queryClient.invalidateQueries({ queryKey })
      }
    })
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()

    if (!proofFile) {
      notify.error(L('Please select a payment proof document', 'اختار ملف الإيصال'))
      return
    }

    if (!proofRemarks.trim()) {
      notify.error(L('Please provide a brief remark about the transaction', 'اكتب ملاحظة قصيرة عن العملية'))
      return
    }

    let parsedAmount: number | undefined
    if (proofAmount.trim()) {
      const n = Number(proofAmount)
      if (!Number.isFinite(n) || n <= 0) {
        notify.error(L('Enter a valid amount, or leave it blank to pay the full remaining balance', 'اكتب مبلغ صحيح، أو سيبه فاضي علشان تدفع المتبقي كله'))
        return
      }
      if (n > remaining) {
        notify.error(L(`The amount is more than what is left (${egp(remaining)})`, `المبلغ أكبر من الفاضل (${egp(remaining)})`))
        return
      }
      parsedAmount = n
    }

    if (!uploadEndpoint) {
      notify.error(L('Upload endpoint is not configured', 'الرفع مش متظبط'))
      return
    }

    setIsUploading(true)
    try {
      if (uploadStrategy === 'signed') {
        const sigRes = await fetchApi<UploadSignatureResponse>('/api/upload?folder=challans')
        if (!sigRes.cloudName || !sigRes.signature) {
          throw new Error(L('The upload did not work, try again', 'الرفع ماتمّش، جرّب تاني'))
        }

        const cloudinaryForm = new FormData()
        cloudinaryForm.append('file', proofFile)
        cloudinaryForm.append('api_key', sigRes.apiKey)
        cloudinaryForm.append('timestamp', sigRes.timestamp.toString())
        cloudinaryForm.append('signature', sigRes.signature)
        cloudinaryForm.append('folder', sigRes.folder)
        // Part of the signature: must be sent back unchanged.
        if (sigRes.allowedFormats) cloudinaryForm.append('allowed_formats', sigRes.allowedFormats)

        const uploadRes = await fetch(`https://api.cloudinary.com/v1_1/${sigRes.cloudName}/image/upload`, {
          method: 'POST',
          body: cloudinaryForm,
        })

        const uploadJson = await uploadRes.json().catch(() => null)
        if (!uploadRes.ok || !uploadJson?.secure_url) {
          const message = uploadJson?.error?.message || uploadJson?.message || L('The picture was not uploaded, try again', 'الصورة مااترفعتش، جرّب تاني')
          throw new Error(message)
        }

        await fetchApi(uploadEndpoint, {
          method: 'POST',
          body: JSON.stringify({
            proofUrl: uploadJson.secure_url,
            proofRemarks: proofRemarks.trim(),
            ...(parsedAmount !== undefined && { amount: parsedAmount }),
          }),
        })
      } else {
        const formData = new FormData()
        formData.append('file', proofFile)
        formData.append('remarks', proofRemarks.trim())
        if (parsedAmount !== undefined) formData.append('amount', String(parsedAmount))

        const response = await fetch(uploadEndpoint, {
          method: 'POST',
          body: formData,
        })

        const payload = await response.json().catch(() => null)
        if (!response.ok) {
          throw new Error(payload?.error?.message || payload?.message || L('Upload failed', 'الرفع فشل'))
        }
      }

      notify.success(successMessage)
      resetForm()
      invalidateSuccessQueries()
      onOpenChange(false)
    } catch (error: any) {
      notify.error(error?.message || L('Failed to submit payment proof', 'الإيصال ماتبعتش'))
    } finally {
      setIsUploading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Upload className="w-5 h-5 text-blue-600" />
            {L('Upload Payment Receipt', 'ارفع إيصال الدفع')}
          </DialogTitle>
          <DialogDescription>
            {L('Submit your bank deposit slip or screenshot for verification.', 'ابعت إيصال الإيداع أو صورة الشاشة علشان نراجعه.')}
          </DialogDescription>
        </DialogHeader>

        <div className="bg-slate-50 p-4 rounded-3xl border border-slate-200 mb-4">
          <div className="flex justify-between items-center gap-3">
            <div>
              <p className="text-xs text-slate-500">{L('Challan', 'الفاتورة')}</p>
              <p className="font-semibold text-slate-900">{invoice.challanNumber}</p>
            </div>
            <div>
              <p className="text-xs text-slate-500">{L('Month', 'الشهر')}</p>
              <p className="font-semibold text-slate-900">{invoice.month}</p>
            </div>
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 text-sm text-slate-700">
            <div className="rounded-2xl bg-white p-3 border border-slate-200">
              <p className="text-xs text-slate-500">{L('Remaining Due', 'المتبقي')}</p>
              <p className="font-semibold text-red-600">{egp(remaining)}</p>
            </div>
            <div className="rounded-2xl bg-white p-3 border border-slate-200">
              <p className="text-xs text-slate-500">{L('Attachment', 'المرفق')}</p>
              <p className="font-semibold text-slate-900">JPG, PNG, PDF</p>
            </div>
          </div>
        </div>

        <PaymentAccountsList className="mb-2" />

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="proof-file">{L('Proof Document', 'الإيصال')}</Label>
            <div className="flex items-center gap-3">
              {/* final test 14/11 (L02): the browser's own file button said "Choose File / No file chosen" */}
              <input
                id="proof-file"
                type="file"
                accept="image/jpeg,image/png,application/pdf"
                onChange={handleFileChange}
                disabled={isUploading}
                className="sr-only"
              />
              <label htmlFor="proof-file" className={`flex flex-1 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-blue-300 bg-blue-50/50 px-3 py-3 text-sm font-medium text-blue-800 hover:bg-blue-50 ${isUploading ? 'pointer-events-none opacity-60' : ''}`}>
                <ImageIcon className="h-4 w-4" aria-hidden />
                <span className="truncate">{proofFile ? proofFile.name : L('Choose the receipt photo or PDF', 'اختار صورة الإيصال أو PDF')}</span>
              </label>
              {proofFile && (
                <Badge variant="secondary" className="flex items-center gap-1 shrink-0">
                  {proofFile.type === 'application/pdf' ? <FileText className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                  {(proofFile.size / 1024 / 1024).toFixed(1)} MB
                </Badge>
              )}
            </div>
            <p className="text-xs text-slate-500">{L('Max file size', 'أقصى حجم')} {Math.round(maxFileSize / 1024 / 1024)}MB.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="proof-amount">{L('Amount you are paying (optional)', 'المبلغ اللي دفعته (اختياري)')}</Label>
            <Input
              id="proof-amount"
              type="number"
              min="0"
              step="0.01"
              placeholder={L(`Full remaining balance: ${remaining.toLocaleString('en-US')}`, `الباقي كله: ${remaining.toLocaleString('en-US')}`)}
              value={proofAmount}
              onChange={(event) => setProofAmount(event.target.value)}
              disabled={isUploading}
            />
            <p className="text-xs text-slate-500">{L('Leave it empty to pay the whole remaining amount. Some groups do not allow paying part.', 'سيبها فاضية لو دفعت الباقي كله. بعض الجروبات مابتقبلش دفع جزء.')}</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="remarks">{L('Remarks / Transaction ID', 'ملاحظات / رقم العملية')}</Label>
            <Textarea
              id="remarks"
              placeholder={L('Enter bank transfer details or deposit slip notes', 'اكتب بيانات التحويل أو الإيداع')}
              value={proofRemarks}
              onChange={(event) => setProofRemarks(event.target.value)} maxLength={500}
              disabled={isUploading}
              rows={4}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => { resetForm(); onOpenChange(false) }} disabled={isUploading}>
              {L('Cancel', 'إلغاء')}
            </Button>
            <Button type="submit" className="bg-blue-600 hover:bg-blue-700 text-white" disabled={isUploading || !proofFile || !proofRemarks.trim()}>
              {isUploading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {L('Uploading...', 'بيرفع...')}
                </>
              ) : (
                L('Send the receipt', 'ابعت الإيصال')
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
