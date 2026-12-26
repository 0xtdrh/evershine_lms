'use client'
/**
 * KITS STAGE 1 (S1434) + 2-ج (S2766, 26/12): scan. «One unit» = open it and do its next step. «Out» / «In» = one after
 * another: the camera stays open and every scan is done at once, one line per scan. A code we do not know → add it here
 * with its supplier and price. A phone camera opening the label link lands here with ?code=; ?mode=out|in opens a mode.
 */
import { Suspense, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRScannerModal from '@/components/QRScannerModal'
import { ApiError, fetchApi } from '@/lib/api-client'
import { AccessDenied } from '@/components/AccessDenied'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { L, useI18n } from '@/lib/i18n/client'
import { readUnitCode, type ScanDir } from '@/lib/inventory/rules'
import { UnitView } from '@/components/inventory/UnitView'
import { ScanLines, type ScanLine, type ScanOrder } from '@/components/inventory/ScanLines'
import { ArriveDialog } from '@/components/inventory/ArriveDialog'
import { NewItemDialog } from '@/components/inventory/NewItemDialog'
import { selectCls, type Place, type UnitDetail } from '@/components/inventory/shared'
import { ArrowDownToLine, ArrowUpFromLine, Loader2, QrCode, Search } from 'lucide-react'

type Mode = 'ONE' | ScanDir
interface Head { places: Place[]; staff: { id: string; name: string }[]; teacher: boolean; manage: boolean }
interface ScanAnswer { kind: 'UNIT' | 'ITEM'; code: string; nameAr: string; nameEn: string; hasParts: boolean; state: 'DONE' | 'HERE' | 'OUT_ALREADY' | 'ORDER'; en: string; ar: string; order?: ScanOrder }

export default function ScanWrap() {
  const { can, ready } = useMyPermissions()
  if (ready && !can('inventory', 'read')) return <AccessDenied />
  return <Suspense><Scan /></Suspense>
}

function Scan() {
  useI18n()
  const sp = useSearchParams(), qc = useQueryClient()
  const [mode, setMode] = useState<Mode>('ONE')
  const [code, setCode] = useState<string | null>(null)
  const [typed, setTyped] = useState('')
  const [cam, setCam] = useState(false)
  const [holderId, setHolder] = useState('')
  const [campusId, setCampus] = useState('')
  const [qty, setQty] = useState('1')
  const [lines, setLines] = useState<ScanLine[]>([])
  const [fresh, setFresh] = useState<string | null>(null)
  const [arrived, setArrived] = useState<{ line: ScanLine; order: ScanOrder } | null>(null)
  const n = useRef(0), going = useRef(new Set<string>())
  useEffect(() => {
    const c = readUnitCode(sp.get('code') ?? ''), m = sp.get('mode')
    if (c) setCode(c)
    if (m === 'out' || m === 'in') setMode(m === 'out' ? 'OUT' : 'IN')
  }, [sp])
  const head = useQuery({ queryKey: ['inventory', 'head'], queryFn: () => fetchApi<Head>('/api/inventory') })
  const h = head.data, place = campusId || h?.places[0]?.id || ''
  const unit = useQuery({ queryKey: ['inventory', 'unit', code], enabled: !!code, retry: false, queryFn: () => fetchApi<UnitDetail>(`/api/inventory/units/${encodeURIComponent(code!)}`) })
  const patch = (id: number, x: Partial<ScanLine>) => setLines((l) => l.map((r) => (r.id === id ? { ...r, ...x } : r)))

  async function one(raw: string, dir: ScanDir, ignoreOrder = false) {
    if (going.current.has(raw)) return // the answer of the same label is on its way
    going.current.add(raw)
    const id = ++n.current
    setLines((l) => [{ id, raw, dir, tone: 'busy' as const, name: readUnitCode(raw) ?? raw.slice(0, 40), text: '' }, ...l].slice(0, 60))
    try {
      const r = await fetchApi<ScanAnswer>('/api/inventory/scan', { method: 'POST', body: JSON.stringify({ code: raw, dir, holderId: holderId || undefined, campusId: place || undefined, qty: Number(qty) || 1, ignoreOrder }) })
      patch(id, { tone: r.state === 'DONE' ? 'good' : 'wait', name: `${L(r.nameEn || r.nameAr, r.nameAr)} · ${r.code}`, text: L(r.en, r.ar), order: r.order, unitCode: r.kind === 'UNIT' && r.state === 'DONE' && dir === 'IN' && r.hasParts ? r.code : undefined })
      if (r.state === 'DONE') { navigator.vibrate?.(60); qc.invalidateQueries({ queryKey: ['inventory'] }) }
    } catch (e) {
      navigator.vibrate?.([80, 60, 80])
      patch(id, { tone: 'bad', text: (e as Error).message, unknown: e instanceof ApiError && e.code === 'UNKNOWN' })
    } finally { going.current.delete(raw) }
  }
  const found = (raw: string) => { if (mode === 'ONE') { setCam(false); setCode(readUnitCode(raw) ?? raw.trim().toUpperCase()) } else void one(raw.trim(), mode) }
  const done = lines.filter((l) => l.tone === 'good').length
  const MODES: [Mode, string, typeof QrCode][] = [['ONE', L('One unit', 'وحدة واحدة'), Search], ['OUT', L('Out', 'خروج'), ArrowUpFromLine], ['IN', L('In', 'دخول'), ArrowDownToLine]]
  const list = <ScanLines lines={lines} manage={!!h?.manage} onNew={(raw) => { setCam(false); setFresh(raw) }} onOpen={(c) => { setCam(false); setMode('ONE'); setCode(c) }} onArrived={(line, order) => { setCam(false); setArrived({ line, order }) }} onJustAdd={(l) => void one(l.raw, 'IN', true)} />
  return (
    <PageFrame>
      <PageHeader icon={QrCode} title={L('Scan kits', 'مسح الكيتات')} help={L('«One unit» opens a kit and does its next step. «Out» and «In» are for many: scan one after another and each is done at once. A box we do not know can be added from here.', '«وحدة واحدة» بتفتح الكيت وتعمل خطوته الجاية. «خروج» و«دخول» للكتير: امسح ورا بعض وكل واحدة بتتسجل على طول. وعلبة جديدة علينا تضيفها من هنا.')} />
      <div className="mx-auto max-w-md space-y-4">
        <div role="tablist" className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
          {MODES.map(([k, t, I]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setCode(null) }} className={`flex min-h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${mode === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}><I className="h-4 w-4" aria-hidden />{t}</button>
          ))}
        </div>
        {mode !== 'ONE' && h && (
          <div className="grid grid-cols-2 gap-2 text-sm">
            {mode === 'OUT' && !h.teacher && h.staff.length > 0 && <label className="col-span-2">{L('Who takes them', 'مين هيستلمهم')}<select className={selectCls} value={holderId} onChange={(e) => setHolder(e.target.value)}><option value="">{L('Me', 'أنا')}</option>{h.staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
            {h.manage && <label>{L('Place (for counted pieces)', 'المكان (للقطع بالعدد)')}<select className={selectCls} value={place} onChange={(e) => setCampus(e.target.value)}>{h.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
            {h.manage && <label>{L('Pieces in each scan', 'كام قطعة في كل مسحة')}<Input inputMode="numeric" value={qty} onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 5))} /></label>}
          </div>
        )}
        <Button size="lg" className="h-14 w-full text-lg" onClick={() => setCam(true)}><QrCode className="me-2 h-6 w-6" />{L('Open the camera', 'افتح الكاميرا')}</Button>
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); if (typed.trim()) { found(typed); if (mode !== 'ONE') setTyped('') } }}>
          <Input dir="ltr" placeholder="TN-KT-00001" aria-label={L('The code (or a scanner gun)', 'الكود (أو جهاز الباركود)')} value={typed} onChange={(e) => setTyped(e.target.value)} />
          <Button type="submit" variant="outline">{mode === 'ONE' ? L('Open', 'افتح') : L('Enter', 'تمام')}</Button>
        </form>
        {mode === 'ONE' && code && (unit.isLoading ? <Loader2 className="mx-auto h-6 w-6 animate-spin" /> : unit.error ? <ListEmpty title={(unit.error as Error).message} failed /> : unit.data ? (
          <UnitView unit={unit.data} places={h?.places ?? []} staff={h?.staff ?? []} onDone={() => unit.refetch()} short scanned />
        ) : null)}
        {mode !== 'ONE' && lines.length > 0 && <section className="space-y-2"><p className="text-sm font-semibold text-slate-700">{L(`Done: ${done}`, `اتسجل: ${done}`)}</p>{list}</section>}
      </div>
      <QRScannerModal open={cam} keepOpen={mode !== 'ONE'} onClose={() => setCam(false)} onDetected={found} placeholder="TN-KT-00001"
        title={mode === 'OUT' ? L('Out: scan one after another', 'خروج: امسح ورا بعض') : mode === 'IN' ? L('In: scan one after another', 'دخول: امسح ورا بعض') : L('Scan the label', 'امسح الملصق')}
        hint={L('Our QR or barcode, or the maker’s barcode on the box.', 'الـ QR أو الباركود بتاعنا، أو باركود المصنع اللي على العلبة.')}>
        {mode !== 'ONE' && lines.length > 0 && <div className="max-h-44 overflow-y-auto px-6 pt-3">{list}</div>}
      </QRScannerModal>
      {fresh !== null && h && <NewItemDialog barcode={fresh} places={h.places} campusId={place} onClose={(ok) => { setFresh(null); if (ok) setLines((l) => l.filter((x) => x.raw !== fresh || !x.unknown)) }} />}
      {arrived && <ArriveDialog id={arrived.order.id} name={arrived.line.name} qty={arrived.order.qty} unitPrice={arrived.order.unitPrice} onClose={(ok) => { if (ok) patch(arrived.line.id, { tone: 'good', order: undefined, text: L('Arrived: it is in the stock', 'وصل ودخل المخزون') }); setArrived(null) }} />}
    </PageFrame>
  )
}
