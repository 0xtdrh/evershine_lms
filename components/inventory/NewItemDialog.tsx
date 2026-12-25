'use client'
/** 2-ج (S2766): a box we do not know → a new item right from the scan: name, kind, how many, supplier and price. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { FORMS, isNumbered } from '@/lib/inventory/rules'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { formLabel, selectCls, type Place } from './shared'
import { Loader2 } from 'lucide-react'

export function NewItemDialog({ barcode, places, campusId, onClose }: { barcode: string; places: Place[]; campusId: string; onClose: (ok: boolean) => void }) {
  const qc = useQueryClient()
  const [v, setV] = useState({ nameAr: '', form: 'QTY', campusId, qty: '1', price: '', minStock: '', supplierId: '', supplierName: '', supplierPhone: '' })
  const board = useQuery({ queryKey: ['inventory', 'supply'], queryFn: () => fetchApi<{ suppliers: { id: string; name: string; isActive: boolean }[] }>('/api/inventory/supply') })
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setV({ ...v, [k]: e.target.value })
  const num = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value.replace(k === 'price' ? /[^\d.]/g : /\D/g, '') })
  const save = useMutation({
    mutationFn: () => fetchApi<{ code: string; units: { id: string }[] }>('/api/inventory/scan', {
      method: 'PUT', body: JSON.stringify({
        barcode, nameAr: v.nameAr, form: v.form, category: v.form === 'CONSUMABLE' ? 'CONSUMABLE' : v.form === 'SET' ? 'KIT' : v.form === 'UNIT' ? 'DEVICE' : 'PART', campusId: v.campusId, qty: Number(v.qty) || 0, price: v.price ? Number(v.price) : null, minStock: Number(v.minStock) || 0,
        supplierId: v.supplierId && v.supplierId !== 'NEW' ? v.supplierId : undefined, supplierName: v.supplierId === 'NEW' ? v.supplierName : undefined, supplierPhone: v.supplierId === 'NEW' ? v.supplierPhone : undefined,
      }),
    }),
    onSuccess: (r) => {
      notify.success(L(`Added: ${r.code}`, `اتضاف: ${r.code}`))
      if (r.units.length) window.open(`/reports/inventory-labels?ids=${r.units.map((u) => u.id).join(',')}`, '_blank')
      qc.invalidateQueries({ queryKey: ['inventory'] }); onClose(true)
    },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose(false)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader><DialogTitle>{L('A new item', 'صنف جديد')}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2 text-sm">
          <p className="col-span-2 truncate font-mono text-xs text-slate-500" dir="ltr">{barcode}</p>
          <label className="col-span-2">{L('Name', 'الاسم')}<Input value={v.nameAr} onChange={set('nameAr')} placeholder={L('e.g. Distance sensor', 'مثلًا حساس مسافة')} /></label>
          <label className="col-span-2">{L('How we count it', 'بنعدّه إزاي')}<select className={selectCls} value={v.form} onChange={set('form')}>{FORMS.map((f) => <option key={f} value={f}>{formLabel(f)}</option>)}</select></label>
          <label>{L('Place', 'المكان')}<select className={selectCls} value={v.campusId} onChange={set('campusId')}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
          <label>{L('How many now', 'معانا كام دلوقتي')}<Input inputMode="numeric" value={v.qty} onChange={num('qty')} /></label>
          <label>{L('Price of one (EGP)', 'سعر الواحد (ج.م)')}<Input inputMode="decimal" value={v.price} onChange={num('price')} /></label>
          <label>{L('Tell me under', 'نبّهني تحت')}<Input inputMode="numeric" value={v.minStock} onChange={num('minStock')} placeholder="0" /></label>
          <label className="col-span-2">{L('Supplier', 'المورد')}<select className={selectCls} value={v.supplierId} onChange={set('supplierId')}><option value="">{L('Not now', 'مش دلوقتي')}</option>{(board.data?.suppliers ?? []).filter((s) => s.isActive).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}<option value="NEW">{L('+ A new supplier', '+ مورد جديد')}</option></select></label>
          {v.supplierId === 'NEW' && <><Input placeholder={L('Supplier name', 'اسم المورد')} value={v.supplierName} onChange={set('supplierName')} /><Input dir="ltr" inputMode="tel" placeholder="01000000000" value={v.supplierPhone} onChange={set('supplierPhone')} /></>}
          {isNumbered(v.form) && <p className="col-span-2 text-xs text-slate-500">{L('Each one gets our own label (QR + barcode): it opens for printing after saving.', 'كل واحدة بتاخد ملصقنا (QR + باركود): بيفتح للطباعة بعد الحفظ.')}</p>}
          <Button className="col-span-2" disabled={save.isPending || !v.nameAr.trim() || (v.supplierId === 'NEW' && v.supplierName.trim().length < 2)} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
