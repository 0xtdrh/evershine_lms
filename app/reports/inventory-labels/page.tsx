'use client'
/**
 * KITS STAGE 1 (S1434): printable QR labels for units (A4, 3 across). /reports/inventory-labels?ids=a,b,c
 * 2-ج: a barcode of the same number under it for a desk scanner. ?items=a,b = shelf labels of counted items (ITM-…, barcode only).
 * The QR holds a link to the scan screen, so any phone camera opens the unit; the in-app scanner reads the code from it.
 */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, L } from '@/lib/i18n/client'
import { unitQrLink } from '@/lib/inventory/rules'
import { code128Bars } from '@/lib/inventory/code128'
import { Printer } from 'lucide-react'

interface U { id: string; code: string; itemAr: string; label: string | null; campusName: string; serial: string | null }

/** The same number as a barcode (Code 128): a desk scanner reads it, the phone too. */
function Bars({ code }: { code: string }) {
  const b = code128Bars(code)
  return b && <svg viewBox={`0 0 ${b.width} 24`} preserveAspectRatio="none" className="h-7 w-full" shapeRendering="crispEdges" role="img" aria-label={code}>{b.bars.map((r) => <rect key={r.x} x={r.x} y={0} width={r.w} height={24} fill="#000" />)}</svg>
}

export default function LabelsPage() { return <I18nProvider><Labels /></I18nProvider> }

function Labels() {
  const [ids, setIds] = useState<string | null>(null)
  useEffect(() => { setIds(new URLSearchParams(window.location.search).get('ids') ?? '') }, [])
  const [items, setItems] = useState<string | null>(null)
  useEffect(() => { setItems(new URLSearchParams(window.location.search).get('items')) }, [])
  const shelf = useQuery({ queryKey: ['inventory', 'items'], enabled: !!items, queryFn: () => fetchApi<{ id: string; code: string; nameAr: string }[]>('/api/inventory/items') })
  const shelves = (shelf.data ?? []).filter((i) => items === 'all' || (items ?? '').split(',').includes(i.id))
  const units = useQuery({ queryKey: ['inventory', 'labels', ids], enabled: ids !== null && !new URLSearchParams(window.location.search).get('items'), queryFn: () => fetchApi<U[]>(`/api/inventory/units?${ids ? `ids=${ids}` : ''}`) })
  const [qr, setQr] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!units.data) return
    void Promise.all(units.data.map(async (u) => [u.id, await QRCode.toDataURL(unitQrLink(window.location.origin, u.code), { margin: 1, width: 240, errorCorrectionLevel: 'M' })] as const)).then((rows) => setQr(Object.fromEntries(rows)))
  }, [units.data])
  return (
    <div className="keep-light mx-auto max-w-[210mm] bg-white p-4 text-black" dir="rtl">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <p className="text-sm">{L(`${units.data?.length ?? shelves.length} label(s)`, `${units.data?.length ?? shelves.length} ملصق`)}</p>
        <Button onClick={() => window.print()}><Printer className="me-1 h-4 w-4" />{L('Print', 'اطبع')}</Button>
      </div>
      <div className="grid grid-cols-3 gap-2" data-document-page>
        {(units.data ?? []).map((u) => (
          <div key={u.id} className="rounded border border-slate-400 p-2" style={{ breakInside: 'avoid' }}>
           <div className="flex items-center gap-2">
            {qr[u.id] ? <img src={qr[u.id]} alt={u.code} className="h-20 w-20" /> : <div className="h-20 w-20" />}
            <div className="min-w-0 text-xs leading-tight">
              <p className="font-mono text-sm font-bold" dir="ltr">{u.code}</p>
              <p className="font-semibold">{u.itemAr}</p>
              {u.label && <p>{u.label}</p>}
              <p className="text-[10px] text-slate-600">TechNova · {u.campusName}</p>
            </div>
           </div>
           <Bars code={u.code} />
          </div>
        ))}
        {shelves.map((i) => (
          <div key={i.id} className="rounded border border-slate-400 p-2 text-center" style={{ breakInside: 'avoid' }}>
            <p className="text-sm font-semibold">{i.nameAr}</p>
            <Bars code={i.code} />
            <p className="font-mono text-xs" dir="ltr">{i.code} · TechNova</p>
          </div>
        ))}
      </div>
    </div>
  )
}
