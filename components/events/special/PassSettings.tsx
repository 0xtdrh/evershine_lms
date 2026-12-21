'use client'

/** S1402 / S1403: the passes the families may buy (a pass is not sold while its price is 0) and the gift tickets switch. */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus, Ticket, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { PassSettings } from '@/lib/events/pass-rules'

const lab = 'mb-0.5 block text-xs text-slate-600'
const n = (s: string) => (s.trim() === '' ? null : Number(s.replace(/[^\d.]/g, '')))

export function PassSettingsCard() {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const may = can('events', 'approve')
  const { data } = useQuery({ queryKey: ['event-pass-settings'], queryFn: () => fetchApi<PassSettings>('/api/events/passes') })
  const [v, setV] = useState<PassSettings | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => { if (data) setV(data) }, [data])
  if (!v) return null
  const setPack = (i: number, p: Partial<PassSettings['packs'][number]>) => setV({ ...v, packs: v.packs.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/passes', { method: 'PUT', body: JSON.stringify(v) }); await qc.invalidateQueries({ queryKey: ['event-pass-settings'] }); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="flex items-center gap-1 font-semibold text-slate-900"><Ticket className="h-4 w-4" /> {L('Events pass and gift tickets', 'كارنيه الفعاليات وتذاكر الهدية')}</h2>
      <p className="text-xs text-slate-600">{L('A family buys N events at once (paid by its wallet or an invoice) and each booking takes one. A pass is not shown to families while its price is 0.', 'العيلة بتشتري كذا فعالية مرة واحدة (من المحفظة أو بفاتورة) وكل حجز بياخد واحدة. الكارنيه مابيظهرش للعيلات طول ما سعره 0.')}</p>
      {v.packs.map((p, i) => (
        <div key={p.key} className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-2 sm:grid-cols-6">
          <label className="col-span-2"><span className={lab}>{L('Name', 'الاسم')}</span><Input value={p.ar} maxLength={120} disabled={!may} onChange={(e) => setPack(i, { ar: e.target.value })} /></label>
          <label><span className={lab}>{L('Events', 'عدد الفعاليات')}</span><Input inputMode="numeric" value={p.count} disabled={!may} onChange={(e) => setPack(i, { count: n(e.target.value) ?? 0 })} /></label>
          <label><span className={lab}>{L('Price', 'السعر')}</span><Input inputMode="decimal" value={p.price} disabled={!may} onChange={(e) => setPack(i, { price: n(e.target.value) ?? 0 })} /></label>
          <label><span className={lab}>{L('Months', 'كام شهر')}</span><Input inputMode="numeric" value={p.months} disabled={!may} onChange={(e) => setPack(i, { months: n(e.target.value) ?? 1 })} /></label>
          <label><span className={lab}>{L('Ticket up to (optional)', 'لتذكرة لحد (اختياري)')}</span><Input inputMode="decimal" value={p.maxTicket ?? ''} disabled={!may} onChange={(e) => setPack(i, { maxTicket: n(e.target.value) })} /></label>
          {!(p.price > 0) && <p className="col-span-2 text-xs font-semibold text-amber-800 sm:col-span-6">{L('Write a price so families can buy it (at 0 it is not shown).', 'حط سعر علشان يتعرض للبيع (وهو 0 مش بيظهر للعيلات).')}</p>}
          {may && <button type="button" aria-label={L('Remove', 'شيل')} className="col-span-2 justify-self-end p-1 text-slate-400 hover:text-rose-600 sm:col-span-6" onClick={() => setV({ ...v, packs: v.packs.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      {may && v.packs.length < 6 && <Button size="sm" variant="outline" onClick={() => setV({ ...v, packs: [...v.packs, { key: `p${Date.now().toString(36).slice(-6)}`, ar: L('New pass', 'كارنيه جديد'), en: '', count: 5, price: 0, months: 6, maxTicket: null }] })}><Plus className="me-1 h-4 w-4" /> {L('Add a pass', 'ضيف كارنيه')}</Button>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" disabled={!may} checked={v.gifts} onChange={(e) => setV({ ...v, gifts: e.target.checked })} /> {L('Families may buy a gift ticket for a friend\'s child', 'العيلات تقدر تشتري تذكرة هدية لطفل صاحبهم')}</label>
      {may && <div className="flex justify-end"><Button disabled={busy} onClick={save}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button></div>}
    </section>
  )
}
