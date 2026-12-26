'use client'

/** The two small forms of the schools board: a new school, and the board's settings (S1728 / S1730 / S1731). */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName } from '@/lib/i18n/client'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { BoardSettings } from './board-types'

const box = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const lab = 'flex flex-col gap-1.5 text-xs font-medium text-slate-600'

export function NewSchool({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (id: string) => void }) {
  const qc = useQueryClient()
  const [v, setV] = useState({ name: '', contactName: '', phone: '', campusId: '', note: '' })
  const { data } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<{ campuses: { id: string; name: string }[] }>('/api/crm/options'), enabled: open, staleTime: 300_000 })
  const add = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/schools-board', { method: 'POST', body: JSON.stringify({ ...v, contactName: v.contactName || null, campusId: v.campusId || null, note: v.note || null }) }),
    onSuccess: (r) => { notify.success(L('Added', 'اتضافت')); setV({ name: '', contactName: '', phone: '', campusId: '', note: '' }); void qc.invalidateQueries({ queryKey: ['schools-board'] }); onMade(r.id) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <BottomSheet open={open} onClose={onClose} title={L('New school', 'مدرسة جديدة')}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); add.mutate() }}>
        <label className={lab}><span>{L('School name', 'اسم المدرسة')}</span><Input autoFocus className="h-11" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></label>
        <label className={lab}><span>{L('Who we talk to', 'بنكلم مين')}</span><Input className="h-11" value={v.contactName} onChange={(e) => setV({ ...v, contactName: e.target.value })} /></label>
        <label className={lab}><span>{L('Mobile (needed, so we can call)', 'الموبايل (لازم، علشان نكلمهم)')}</span><Input className="h-11" dir="ltr" inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value })} /></label>
        {(data?.campuses.length ?? 0) > 1 && <label className={lab}><span>{L('Branch in charge', 'الفرع المسؤول')}</span><select className={box} value={v.campusId} onChange={(e) => setV({ ...v, campusId: e.target.value })}><option value="">{L('Choose later', 'أختار بعدين')}</option>{data!.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
        <label className={lab}><span>{L('Note (optional)', 'ملاحظة (اختياري)')}</span><Input className="h-11" value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
        <Button type="submit" className="h-11 w-full" disabled={v.name.trim().length < 2 || v.phone.trim().length < 8 || add.isPending}>{L('Add the school', 'ضيف المدرسة')}</Button>
      </form>
    </BottomSheet>
  )
}

export function BoardSettingsSheet({ open, onClose, now }: { open: boolean; onClose: () => void; now: BoardSettings }) {
  const qc = useQueryClient()
  const [v, setV] = useState(now)
  useEffect(() => { if (open) setV(now) }, [open, now])
  const save = useMutation({ mutationFn: () => fetchApi('/api/schools-board/settings', { method: 'PUT', body: JSON.stringify(v) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['schools-board'] }); onClose() }, onError: (e: Error) => notify.error(e.message) })
  const n = (k: 'worthPaid' | 'worthPct' | 'worthMinCame' | 'quietDays', t: string) => <label className={lab}><span>{t}</span><Input className="h-11" inputMode="numeric" value={String(v[k])} onChange={(e) => setV({ ...v, [k]: Number(e.target.value.replace(/\D/g, '') || 0) })} /></label>
  return (
    <BottomSheet open={open} onClose={onClose} title={L('Schools board settings', 'إعدادات لوحة المدارس')}>
      <div className="space-y-3">
        <p className="text-sm font-semibold text-slate-800">{L('A school is worth a contract when', 'المدرسة تستاهل عقد لما')}</p>
        {n('worthPaid', L('this many children paid', 'العدد ده من الأطفال يدفع'))}
        <div className="grid grid-cols-2 gap-2">{n('worthPct', L('or this % of who came paid', 'أو النسبة دي % من اللي حضروا تدفع'))}{n('worthMinCame', L('from this many who came', 'من أول ما يحضر العدد ده'))}</div>
        <p className="pt-1 text-sm font-semibold text-slate-800">{L('Reminders', 'التذكير')}</p>
        {n('quietDays', L('Days with no workshop before a reminder (0 = off)', 'كام يوم من غير ورشة قبل التذكير (0 = متوقف)'))}
        <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={v.weekly} onChange={(e) => setV({ ...v, weekly: e.target.checked })} />{L('Weekly summary to you and the branch managers', 'ملخص أسبوعي ليك ولمديري الفروع')}</label>
        {v.weekly && <label className={lab}><span>{L('Which day', 'يوم إيه')}</span><select className={box} value={v.weeklyDay} onChange={(e) => setV({ ...v, weeklyDay: Number(e.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map((d) => <option key={d} value={d}>{dayName(d)}</option>)}</select></label>}
        <Button className="h-11 w-full" disabled={save.isPending || v.worthPaid < 1 || v.worthPct < 1 || v.worthMinCame < 1} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
      </div>
    </BottomSheet>
  )
}
