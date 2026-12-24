'use client'
/** KITS STAGE 1 (S1448): the monthly count of one place, phone first — scan each unit, count the pieces, send; the manager approves a difference. */
import { use, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import QRScannerModal from '@/components/QRScannerModal'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { L, useI18n } from '@/lib/i18n/client'
import { ClipboardCheck, Loader2, QrCode } from 'lucide-react'

interface Line { id: string; itemAr: string; itemEn: string; unitId: string | null; code: string | null; label: string | null; otherPlace: string | null; expected: number; counted: number | null }
interface Count { id: string; campusName: string; ym: string; status: string; summary: { unitsMissing: number; unitsFound: number; piecesDiff: number; notCounted: number; clean: boolean }; lines: Line[] }

export default function CountPage({ params }: { params: Promise<{ id: string }> }) {
  useI18n()
  const { id } = use(params)
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [cam, setCam] = useState(false)
  const [typed, setTyped] = useState('')
  const c = useQuery({ queryKey: ['inventory', 'count', id], queryFn: () => fetchApi<Count>(`/api/inventory/counts/${id}`) })
  const op = useMutation({
    mutationFn: (b: Record<string, unknown>) => fetchApi<{ code?: string; extra?: boolean; status?: string }>(`/api/inventory/counts/${id}`, { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => {
      if (r.code) notify.success(r.extra ? L(`${r.code} found here (was not expected)`, `${r.code} اتلقت هنا (مكانتش متوقعة)`) : `✓ ${r.code}`)
      if (r.status === 'APPROVED') notify.success(L('Count approved', 'الجرد اتوافق عليه'))
      if (r.status === 'SUBMITTED') notify.success(L('Sent for approval', 'اتبعت للموافقة'))
      qc.invalidateQueries({ queryKey: ['inventory'] })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const d = c.data
  const open = d?.status === 'OPEN'
  return (
    <PageFrame>
      <PageHeader icon={ClipboardCheck} title={d ? `${L('Count', 'جرد')} · ${d.campusName} · ${d.ym}` : L('Count', 'جرد')} help={L('Scan every unit you see; count the pieces. What is not scanned counts as not found.', 'امسح كل وحدة قدامك؛ وعدّ القطع. اللي ماتمسحش يتحسب مش لاقيينه.')} more={[{ label: L('Back to the counts', 'رجوع للجرد'), href: '/dashboard/inventory?tab=counts' }]} />
      {!d ? <Loader2 className="h-6 w-6 animate-spin" /> : (
        <div className="mx-auto max-w-lg space-y-3 text-sm">
          <p>{d.summary.clean ? L('No difference so far.', 'مفيش فرق لحد دلوقتي.') : L(`${d.summary.unitsMissing} not found · ${d.summary.unitsFound} extra · ${d.summary.piecesDiff} pieces different`, `${d.summary.unitsMissing} مش لاقيينها · ${d.summary.unitsFound} زيادة · ${d.summary.piecesDiff} قطعة فرق`)}</p>
          {open && (
            <>
              <Button size="lg" className="h-12 w-full" onClick={() => setCam(true)}><QrCode className="me-2 h-5 w-5" />{L('Scan a unit', 'امسح وحدة')}</Button>
              <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { op.mutate({ op: 'scan', code: typed }); setTyped('') } }}>
                <Input placeholder="TN-KT-00001" value={typed} onChange={(e) => setTyped(e.target.value)} /><Button type="submit" variant="outline">{L('Add', 'ضيف')}</Button>
              </form>
            </>
          )}
          <ul className="divide-y rounded-lg border border-slate-200">{d.lines.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 p-2">
              <span>{l.code ? <b className="font-mono">{l.code}</b> : null} {L(l.itemEn || l.itemAr, l.itemAr)}{l.label && ` · ${l.label}`}{l.otherPlace && <span className="block text-xs text-amber-700">{L(`belongs to ${l.otherPlace}`, `تبع ${l.otherPlace}`)}</span>}</span>
              {l.unitId ? (
                <span className="flex items-center gap-1">{l.counted === 1 ? <span className="text-emerald-700">✓</span> : l.counted === 0 ? <span className="text-red-600">{L('not here', 'مش موجودة')}</span> : <span className="text-slate-400">—</span>}
                  {open && l.counted !== 0 && <Button size="sm" variant="ghost" onClick={() => op.mutate({ op: 'line', lineId: l.id, counted: 0 })}>{L('Not here', 'مش هنا')}</Button>}</span>
              ) : (
                <span className="flex items-center gap-1 text-xs">{L('expected', 'المتوقع')} {l.expected}
                  {open ? <Input className="h-8 w-20" inputMode="numeric" defaultValue={l.counted ?? ''} onBlur={(e) => e.target.value !== '' && op.mutate({ op: 'line', lineId: l.id, counted: Number(e.target.value) })} /> : <b>{l.counted}</b>}</span>
              )}
            </li>
          ))}</ul>
          {open && <Button className="w-full" disabled={op.isPending} onClick={() => op.mutate({ op: 'submit' })}>{L('Send the count', 'ابعت الجرد')}</Button>}
          {d.status === 'SUBMITTED' && can('inventory', 'approve') && (
            <div className="flex gap-2"><Button className="flex-1" onClick={() => op.mutate({ op: 'approve' })}>{L('Approve (lost / found / pieces are updated)', 'موافقة (الضايع والمتلقي والعدد يتحدثوا)')}</Button><Button variant="outline" onClick={() => op.mutate({ op: 'reject' })}>{L('Count again', 'اعدّ تاني')}</Button></div>
          )}
        </div>
      )}
      <QRScannerModal open={cam} onClose={() => setCam(false)} onDetected={(code) => { setCam(false); op.mutate({ op: 'scan', code }) }} />
    </PageFrame>
  )
}
