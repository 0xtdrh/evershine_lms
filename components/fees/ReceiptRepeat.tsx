'use client'

/** S2669 (owner 25/12): «this receipt was used before» — a red line before approving; the staff member decides. */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import type { Repeat } from '@/lib/fees/receipt-repeat-rules'

export function ReceiptRepeat({ invoiceId, topUpId, typed }: { invoiceId?: string; topUpId?: string; /** a transfer number being typed */ typed?: string }) {
  const [ref, setRef] = useState(typed)
  useEffect(() => { const t = setTimeout(() => setRef(typed), 500); return () => clearTimeout(t) }, [typed])
  const q = new URLSearchParams({ ...(invoiceId && { invoiceId }), ...(topUpId && { topUpId }), ...(ref && { ref }) }).toString()
  const { data } = useQuery({ queryKey: ['receipt-check', q], queryFn: () => fetchApi<Repeat[]>(`/api/receipt-check?${q}`), enabled: !!q && (typed === undefined || (ref ?? '').length >= 8), retry: false, staleTime: 60_000 })
  if (!data?.length) return null
  return (
    <div role="alert" className="flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-2.5 text-start text-xs text-red-900" data-testid="receipt-repeat">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <span>{data.map((r) => (
        <span key={`${r.why}${r.where}`} className="block">
          <b>{r.why === 'PHOTO' ? L('The same receipt picture', 'نفس صورة الإيصال') : L('The same transfer number', 'نفس رقم التحويل')}</b> {L('was already recorded on', 'اتسجّل قبل كده على')} {r.where === 'WALLET' ? L('a wallet top-up', 'شحن محفظة') : r.where.startsWith('TN-TOPUP') ? L(`top-up ${r.where}`, `شحن ${r.where}`) : L(`invoice ${r.where}`, `فاتورة ${r.where}`)}{r.child && ` · ${r.child}`} · {new Date(r.at).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })}
        </span>
      ))}</span>
    </div>
  )
}
