'use client'
/**
 * KITS STAGE 1 (S1434): printable QR labels for units (A4, 3 across). /reports/inventory-labels?ids=a,b,c
 * The QR holds a link to the scan screen, so any phone camera opens the unit; the in-app scanner reads the code from it.
 */
import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, L } from '@/lib/i18n/client'
import { unitQrLink } from '@/lib/inventory/rules'
import { Printer } from 'lucide-react'

interface U { id: string; code: string; itemAr: string; label: string | null; campusName: string; serial: string | null }

export default function LabelsPage() { return <I18nProvider><Labels /></I18nProvider> }

function Labels() {
  const [ids, setIds] = useState<string | null>(null)
  useEffect(() => { setIds(new URLSearchParams(window.location.search).get('ids') ?? '') }, [])
  const units = useQuery({ queryKey: ['inventory', 'labels', ids], enabled: ids !== null, queryFn: () => fetchApi<U[]>(`/api/inventory/units?${ids ? `ids=${ids}` : ''}`) })
  const [qr, setQr] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!units.data) return
    void Promise.all(units.data.map(async (u) => [u.id, await QRCode.toDataURL(unitQrLink(window.location.origin, u.code), { margin: 1, width: 240, errorCorrectionLevel: 'M' })] as const)).then((rows) => setQr(Object.fromEntries(rows)))
  }, [units.data])
  return (
    <div className="keep-light mx-auto max-w-[210mm] bg-white p-4 text-black" dir="rtl">
      <div className="mb-3 flex items-center justify-between print:hidden">
        <p className="text-sm">{L(`${units.data?.length ?? 0} label(s)`, `${units.data?.length ?? 0} ملصق`)}</p>
        <Button onClick={() => window.print()}><Printer className="me-1 h-4 w-4" />{L('Print', 'اطبع')}</Button>
      </div>
      <div className="grid grid-cols-3 gap-2" data-document-page>
        {(units.data ?? []).map((u) => (
          <div key={u.id} className="flex items-center gap-2 rounded border border-slate-400 p-2" style={{ breakInside: 'avoid' }}>
            {qr[u.id] ? <img src={qr[u.id]} alt={u.code} className="h-20 w-20" /> : <div className="h-20 w-20" />}
            <div className="min-w-0 text-xs leading-tight">
              <p className="font-mono text-sm font-bold" dir="ltr">{u.code}</p>
              <p className="font-semibold">{u.itemAr}</p>
              {u.label && <p>{u.label}</p>}
              <p className="text-[10px] text-slate-600">TechNova · {u.campusName}</p>
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}
