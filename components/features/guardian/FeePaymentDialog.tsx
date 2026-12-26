'use client'

import { fetchDirect } from '@/lib/api-client'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { notify } from '@/lib/notify'
import { Upload, Loader2, FileText, ImageIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { PaymentAccountsList } from '@/components/fees/PaymentAccountsList'
import { PayOnlineButton } from '@/components/fees/PayOnlineButton'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'

interface FeePaymentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  studentId: string
  invoice: {
    id: string
    challanNumber: string
    month: string
    totalAmount: number
    paidAmount: number
  } | null
}

export function FeePaymentDialog({ open, onOpenChange, studentId, invoice }: FeePaymentDialogProps) {
  const queryClient = useQueryClient()
  const [file, setFile] = useState<File | null>(null)
  const [remarks, setRemarks] = useState('')

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      const selected = e.target.files[0]
      if (selected.size > 4 * 1024 * 1024) {
        notify.error(L('File exceeds maximum size of 4MB', 'الملف أكبر من 4 ميجا'))
        e.target.value = ''
        return
      }
      setFile(selected)
    }
  }

  const uploadMutation = useMutation({
    mutationFn: async () => {
      if (!invoice || !file) throw new Error(L('Choose the receipt picture first', 'اختار صورة الإيصال الأول'))

      const formData = new FormData()
      formData.append('file', file)
      formData.append('remarks', remarks)

      const res = await fetchDirect(`/api/guardian/wards/${studentId}/fees/${invoice.id}/proof`, {
        method: 'POST',
        body: formData,
      }, 'RECEIPT')

      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.error?.message || data.message || L('Failed to upload proof', 'الإيصال ماترفعش'))
      }

      return data
    },
    onSuccess: (data) => {
      notify.success(data.message || L('Payment proof submitted successfully', 'الإيصال اتبعت'))
      queryClient.invalidateQueries({ queryKey: ['guardian-child-academic', studentId] })
      onOpenChange(false)
      setFile(null)
      setRemarks('')
    },
    onError: (err: any) => {
      notify.error(err.message || L('Failed to upload proof', 'الإيصال ماترفعش'))
    },
  })

  const remainingAmount = invoice ? Number(invoice.totalAmount) - Number(invoice.paidAmount) : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{L('Upload Payment Proof', 'ارفع إيصال الدفع')}</DialogTitle>
          <DialogDescription>
            {L('Upload a clear image or PDF of your bank deposit slip or online transfer receipt.', 'ارفع صورة واضحة أو PDF لإيصال الإيداع أو التحويل.')}
          </DialogDescription>
        </DialogHeader>

        {invoice && (
          <div className="bg-slate-50 p-4 rounded-lg border border-slate-100 mb-4">
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-slate-500">{L('Challan No.', 'رقم الفاتورة')}</span>
              <span className="font-semibold">{invoice.challanNumber}</span>
            </div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-slate-500">{L('Month', 'الشهر')}</span>
              <span className="font-semibold">{invoice.month}</span>
            </div>
            <div className="flex justify-between items-center">
              <span className="text-sm font-medium text-slate-500">{L('Remaining Due', 'المتبقي')}</span>
              <span className="font-bold text-red-600">{egp(remainingAmount)}</span>
            </div>
          </div>
        )}

        {invoice && <PayOnlineButton invoiceId={invoice.id} className="mb-3 w-full" />}
        <PaymentAccountsList className="mb-4" />

        <form onSubmit={(e) => { e.preventDefault(); uploadMutation.mutate() }} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="proof-file">Proof Document (JPG, PNG, PDF &lt; 4MB)</Label>
            <div className="flex items-center gap-3">
              <Input
                id="proof-file"
                type="file"
                accept=".jpg,.jpeg,.png,.pdf"
                onChange={handleFileChange}
                disabled={uploadMutation.isPending}
                className="flex-1"
              />
              {file && (
                <Badge variant="secondary" className="flex items-center gap-1 shrink-0">
                  {file.type.includes('pdf') ? <FileText className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
                  {(file.size / 1024 / 1024).toFixed(1)} MB
                </Badge>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="remarks">{L('Remarks / Transaction Details', 'ملاحظات / بيانات التحويل')}</Label>
            <Textarea
              id="remarks"
              placeholder={L('E.g., Transferred via HBL App on [Date], Ref: 123456789', 'مثلاً: اتحوّل من InstaPay يوم [التاريخ]، رقم العملية: 123456789')}
              value={remarks}
              onChange={(e) => setRemarks(e.target.value)}
              disabled={uploadMutation.isPending}
              rows={3}
            />
          </div>

          <Button
            type="submit"
            className="w-full mt-2"
            disabled={!file || remarks.trim().length < 5 || uploadMutation.isPending}
          >
            {uploadMutation.isPending ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                {L('Uploading...', 'بيرفع...')}
              </>
            ) : (
              <>
                <Upload className="w-4 h-4 mr-2" />
                {L('Submit Payment Proof', 'ابعت الإيصال')}
              </>
            )}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
