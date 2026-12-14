'use client'

/** The One-to-One price list per level, place and plan. Used by One-to-One (all levels) and by the courses page (one course) — 13/12. */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { campusLabel } from '@/lib/places/label'
import { Plus, Trash2 } from 'lucide-react'
import { PLAN_LABEL, type Plan, type PriceRow } from '@/lib/one-to-one/rules'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

interface Campus { id: string; name: string; kind?: string }
interface LevelRow { id: string; name: string; subject: { id: string; name: string } }

const sel = 'h-9 rounded-md border border-slate-200 bg-white px-2 text-sm'
const planText = (p: string | null, ar: boolean) => (p && PLAN_LABEL[p as Plan] ? PLAN_LABEL[p as Plan][ar ? 'ar' : 'en'] : '—')
const levelName = (l: LevelRow) => `${l.subject?.name ?? ''} — ${l.name}`
const useCampuses = () => useQuery({ queryKey: ['campuses-all'], queryFn: () => fetchPaginatedApi<Campus>('/api/campuses?limit=100') })

/** `levelIds` = only these levels (the courses page shows one course); none = the whole list. */
export function OneToOnePrices({ canEdit, levelIds }: { canEdit: boolean; levelIds?: string[] }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data: campuses } = useCampuses()
  const { data: allLevels } = useQuery({ queryKey: ['levels-all'], queryFn: () => fetchApi<LevelRow[]>('/api/levels') })
  const levels = levelIds ? allLevels?.filter((l) => levelIds.includes(l.id)) : allLevels
  const { data: allRows } = useQuery({ queryKey: ['one-to-one-prices'], queryFn: () => fetchApi<(PriceRow & { id: string })[]>('/api/one-to-one/prices') })
  const rows = levelIds ? allRows?.filter((r) => levelIds.includes(r.levelId)) : allRows
  const empty = { levelId: '', campusId: '', plan: 'MONTH' as Plan, sessions: '', price: '', siblingPrice: '', minutes: '' }
  const [f, setF] = useState(empty)
  const n = (v: string) => (v === '' ? null : Number(v))
  const save = useMutation({
    mutationFn: () => fetchApi('/api/one-to-one/prices', { method: 'POST', body: JSON.stringify({ levelId: f.levelId, campusId: f.campusId || null, plan: f.plan, sessions: n(f.sessions), price: Number(f.price), siblingPrice: n(f.siblingPrice), minutes: n(f.minutes) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setF({ ...empty, levelId: f.levelId, campusId: f.campusId }); qc.invalidateQueries({ queryKey: ['one-to-one-prices'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const del = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/one-to-one/prices/${id}`, { method: 'DELETE' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['one-to-one-prices'] }), onError: (e: Error) => notify.error(e.message),
  })
  const lv = new Map((levels ?? []).map((l) => [l.id, levelName(l)]))
  const pl = new Map((campuses?.data ?? []).map((c) => [c.id, campusLabel(c)]))
  return (
    <div className="space-y-4">
      {canEdit && (
        <Card><CardContent className="flex flex-wrap items-end gap-2 pt-4 text-sm">
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Level', 'المستوى')}</span>
            <select className={sel} value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })}><option value="">—</option>{(levels ?? []).map((l) => <option key={l.id} value={l.id}>{levelName(l)}</option>)}</select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Place', 'المكان')}</span>
            <select className={sel} value={f.campusId} onChange={(e) => setF({ ...f, campusId: e.target.value })}><option value="">{L('Everywhere', 'كل الأماكن')}</option>{(campuses?.data ?? []).map((c) => <option key={c.id} value={c.id}>{campusLabel(c)}</option>)}</select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Plan', 'النظام')}</span>
            <select className={sel} value={f.plan} onChange={(e) => setF({ ...f, plan: e.target.value as Plan })}>{(['MONTH', 'PACKAGE', 'SESSION'] as Plan[]).map((p) => <option key={p} value={p}>{planText(p, ar)}</option>)}</select></label>
          {f.plan !== 'SESSION' && <label className="space-y-1"><span className="block text-xs text-slate-500">{f.plan === 'PACKAGE' ? L('Sessions', 'عدد الحصص') : L('Sessions (empty = the level)', 'الحصص (فاضي = زي المستوى)')}</span><Input type="number" min={1} className="h-9 w-28" value={f.sessions} onChange={(e) => setF({ ...f, sessions: e.target.value })} /></label>}
          <label className="space-y-1"><span className="block text-xs text-slate-500">{f.plan === 'SESSION' ? L('Price of a session', 'سعر الحصة') : L('Price', 'السعر')}</span><Input type="number" min={0} className="h-9 w-28" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Each sibling (same session)', 'لكل أخ (نفس الحصة)')}</span><Input type="number" min={0} className="h-9 w-28" value={f.siblingPrice} onChange={(e) => setF({ ...f, siblingPrice: e.target.value })} /></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Minutes', 'الدقايق')}</span><Input type="number" min={10} className="h-9 w-20" value={f.minutes} onChange={(e) => setF({ ...f, minutes: e.target.value })} /></label>
          <Button disabled={!f.levelId || f.price === '' || save.isPending} onClick={() => save.mutate()}><Plus className="me-1 h-4 w-4" />{L('Save', 'احفظ')}</Button>
        </CardContent></Card>
      )}
      <div className="space-y-2">
        {(rows ?? []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
            <p><b>{lv.get(r.levelId) ?? '—'}</b> · {r.scopeKey === 'ALL' ? L('everywhere', 'كل الأماكن') : pl.get(r.scopeKey) ?? '—'} · {planText(r.plan, ar)}{r.plan !== 'SESSION' ? ` (${L(`${r.sessions} sessions`, arCount(r.sessions, AR_NOUN.session))})` : ''} · <b>{r.price.toLocaleString('en-US')} {L('EGP', 'ج.م')}</b>{r.siblingPrice != null ? ` · ${L(`each sibling ${r.siblingPrice.toLocaleString('en-US')}`, `لكل أخ ${r.siblingPrice.toLocaleString('en-US')} ج.م`)}` : ''}{r.minutes ? ` · ${L(`${r.minutes} min`, arCount(r.minutes, AR_NOUN.minute))}` : ''}</p>
            {canEdit && <Button aria-label={L('Delete', 'امسح')} disabled={del.isPending} size="sm" variant="ghost" onClick={async () => { if (await ask(L('Delete this price?', 'تمسح السعر ده؟'))) del.mutate(r.id) }}><Trash2 className="h-4 w-4 text-rose-500" /></Button>}
          </div>
        ))}
        {rows && !rows.length && <p className="py-6 text-center text-sm text-slate-500">{L('No prices yet. Add one for each level.', 'لسه مفيش أسعار. ضيف سعر لكل مستوى.')}</p>}
      </div>
    </div>
  )
}
