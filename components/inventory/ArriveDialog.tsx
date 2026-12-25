'use client'
/** 2-ج (S2767): an order arrived: how many really came and how much was paid → the stock, and an expense that waits for approval. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2 } from 'lucide-react'

export function ArriveDialog({ id, name, qty, unitPrice, onClose }: { id: string; name: string; qty: number; unitPrice: number | null; onClose: (ok: boolean) => void }) {
  const qc = useQueryClient()
  const [n, setN] = useState(String(qty))
  const [paid, setPaid] = useState(unitPrice === null ? '' : String(Math.round(unitPrice * qty * 100) / 100))
  const save = useMutation({
    mutationFn: () => fetchApi<{ units: { id: string }[]; expenseId: string | null }>('/api/inventory/supply', { method: 'POST', body: JSON.stringify({ op: 'arrive', id, qty: Number(n), paid: Number(paid) || 0 }) }),
    onSuccess: (r) => {
      notify.success(r.expenseId ? L('In the stock. The cost waits for approval in the expenses.', 'دخل المخزون. والمبلغ مستني الموافقة في المصاريف.') : L('In the stock', 'دخل المخزون'))
      if (r.units.length) window.open(`/reports/inventory-labels?ids=${r.units.map((u) => u.id).join(',')}`, '_blank')
      qc.invalidateQueries({ queryKey: ['inventory'] }); onClose(true)
    },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>{L('It arrived', 'وصل')}: {name}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block">{L(`How many came (ordered ${qty})`, `وصل كام (كان مطلوب ${qty})`)}<Input inputMode="numeric" value={n} onChange={(e) => setN(e.target.value.replace(/\D/g, ''))} /></label>
          <label className="block">{L('Paid for all of it (EGP, 0 = nothing)', 'اتدفع كام فيهم كلهم (ج.م، 0 = مفيش)')}<Input inputMode="decimal" value={paid} onChange={(e) => setPaid(e.target.value.replace(/[^\d.]/g, ''))} /></label>
          <Button className="w-full" disabled={save.isPending || !Number(n) || paid === ''} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Put it in the stock', 'دخّله المخزون')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
