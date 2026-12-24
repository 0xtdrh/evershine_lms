'use client'
/**
 * KITS STAGE 1 (S1434): scan a kit's QR with the phone (the same scanner as the ID cards) → the unit → take / return.
 * A phone camera opening the label link lands here with ?code=.
 */
import { Suspense, useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import QRScannerModal from '@/components/QRScannerModal'
import { fetchApi } from '@/lib/api-client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { L, useI18n } from '@/lib/i18n/client'
import { readUnitCode } from '@/lib/inventory/rules'
import { UnitView } from '@/components/inventory/UnitView'
import type { Place, UnitDetail } from '@/components/inventory/shared'
import { Loader2, QrCode } from 'lucide-react'

export default function ScanWrap() { return <Suspense><Scan /></Suspense> }

function Scan() {
  useI18n()
  const sp = useSearchParams()
  const [code, setCode] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [cam, setCam] = useState(false)
  useEffect(() => { const c = readUnitCode(sp.get('code') ?? ''); if (c) setCode(c) }, [sp])
  const head = useQuery({ queryKey: ['inventory', 'head'], queryFn: () => fetchApi<{ places: Place[]; staff: { id: string; name: string }[] }>('/api/inventory') })
  const unit = useQuery({ queryKey: ['inventory', 'unit', code], enabled: !!code, retry: false, queryFn: () => fetchApi<UnitDetail>(`/api/inventory/units/${encodeURIComponent(code!)}`) })
  const found = (raw: string) => { const c = readUnitCode(raw); setCode(c ?? raw.trim().toUpperCase()) }
  return (
    <PageFrame>
      <PageHeader icon={QrCode} title={L('Scan a kit', 'امسح كيت')} help={L('Point the camera at the QR label on the kit or device. One button does the next step.', 'وجّه الكاميرا على ملصق الـ QR اللي على الكيت أو الجهاز. زرار واحد بيعمل الخطوة الجاية.')} more={[{ label: L('Back to the stock', 'رجوع للمخزون'), href: '/dashboard/inventory' }]} />
      <div className="mx-auto max-w-md space-y-4">
        <Button size="lg" className="h-14 w-full text-lg" onClick={() => setCam(true)}><QrCode className="me-2 h-6 w-6" />{L('Open the camera', 'افتح الكاميرا')}</Button>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) found(typed) }}>
          <Input placeholder="TN-KT-00001" value={typed} onChange={(e) => setTyped(e.target.value)} />
          <Button type="submit" variant="outline">{L('Open', 'افتح')}</Button>
        </form>
        {code && (unit.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : unit.error ? <ListEmpty title={(unit.error as Error).message} failed /> : unit.data ? (
          <UnitView unit={unit.data} places={head.data?.places ?? []} staff={head.data?.staff ?? []} onDone={() => unit.refetch()} short />
        ) : null)}
      </div>
      <QRScannerModal open={cam} onClose={() => setCam(false)} onDetected={(c) => { setCam(false); found(c) }} />
    </PageFrame>
  )
}
