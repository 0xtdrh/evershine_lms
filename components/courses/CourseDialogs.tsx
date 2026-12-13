'use client'

/** New course (track + course + levels in one step) and the edit of a course's name, ages, colour and description. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2 } from 'lucide-react'
import type { HubItem } from '@/lib/courses/hub-engine'
import { Field, field } from './parts'

const n = (v: string) => (v.trim() === '' ? null : Number(v))
const text = 'min-h-20 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm'

export function NewCourseDialog({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ name: '', minAge: '', maxAge: '', color: '#1d4ed8', levels: '6', sessions: '8', months: '2', pricingType: 'MONTHLY', price: '' })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const save = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/courses-hub', { method: 'POST', body: JSON.stringify({ name: f.name.trim(), minAge: n(f.minAge), maxAge: n(f.maxAge), color: f.color, levels: Number(f.levels), sessions: Number(f.sessions), months: Number(f.months), pricingType: f.pricingType, price: Number(f.price) }) }),
    onSuccess: async (r) => { notify.success(L('Course created', 'الكورس اتعمل')); await qc.invalidateQueries({ queryKey: ['courses-hub'] }); ['tracks', 'levels', 'academic-subjects-for-config'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onMade(r.id) },
    onError: (e: Error) => notify.error(e.message),
  })
  const ok = f.name.trim().length >= 2 && Number(f.levels) >= 1 && Number(f.sessions) >= 1 && Number(f.months) >= 1 && Number(f.price) > 0
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{L('New course', 'كورس جديد')}</DialogTitle><DialogDescription>{L('It is made with its levels. You can change each level later.', 'هيتعمل ومعاه مستوياته. وتقدر تعدّل كل مستوى بعدين.')}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Field label={L('Course name', 'اسم الكورس')}><input className={field} value={f.name} maxLength={100} onChange={set('name')} autoFocus /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label={L('Age from', 'السن من')}><input type="number" min={0} max={100} className={field} value={f.minAge} onChange={set('minAge')} /></Field>
            <Field label={L('to', 'لحد')}><input type="number" min={0} max={100} className={field} value={f.maxAge} onChange={set('maxAge')} /></Field>
            <Field label={L('Colour', 'اللون')}><input type="color" className="h-11 w-full cursor-pointer rounded-lg border border-slate-200" value={f.color} onChange={set('color')} /></Field>
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={L('Levels', 'المستويات')}><input type="number" min={1} max={24} className={field} value={f.levels} onChange={set('levels')} /></Field>
            <Field label={L('Sessions each', 'حصص كل مستوى')}><input type="number" min={1} className={field} value={f.sessions} onChange={set('sessions')} /></Field>
            <Field label={L('Months each', 'شهور كل مستوى')}><input type="number" min={1} className={field} value={f.months} onChange={set('months')} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={L('Paid', 'الدفع')}><select className={field} value={f.pricingType} onChange={set('pricingType')}><option value="MONTHLY">{L('Every month', 'كل شهر')}</option><option value="FULL_LEVEL">{L('The whole level', 'المستوى كله')}</option></select></Field>
            <Field label={L('Price (EGP)', 'السعر (ج.م)')}><input type="number" min={1} className={field} value={f.price} onChange={set('price')} /></Field>
          </div>
        </div>
        <DialogFooter><Button className="min-h-11" disabled={!ok || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Create course', 'اعمل الكورس')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function EditCourseDialog({ item, onClose }: { item: HubItem; onClose: () => void }) {
  const qc = useQueryClient()
  const track = item.kind === 'TRACK'
  const [f, setF] = useState({ name: item.name, minAge: item.minAge?.toString() ?? '', maxAge: item.maxAge?.toString() ?? '', color: item.color || '#1d4ed8', description: item.description ?? '' })
  const save = useMutation({
    mutationFn: async () => {
      const name = f.name.trim()
      const description = f.description.trim() || null
      if (!track) return fetchApi(`/api/academic-subjects/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name, description }) })
      await fetchApi(`/api/tracks/${item.id}`, { method: 'PATCH', body: JSON.stringify({ name, minAge: n(f.minAge), maxAge: n(f.maxAge), color: f.color, description }) })
      // a programme with one course of the same name: both keep one name everywhere
      const only = item.courses.length === 1 && item.courses[0].name === item.name ? item.courses[0] : null
      if (only && name !== item.name) await fetchApi(`/api/academic-subjects/${only.id}`, { method: 'PATCH', body: JSON.stringify({ name }) })
    },
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); ['courses-hub', 'tracks', 'levels', 'academic-subjects-for-config'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const badAge = track && f.minAge !== '' && f.maxAge !== '' && Number(f.minAge) > Number(f.maxAge)
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{L('Course details', 'بيانات الكورس')}</DialogTitle><DialogDescription>{item.name}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <Field label={L('Course name', 'اسم الكورس')}><input className={field} maxLength={100} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
          {track && (
            <div className="grid grid-cols-3 gap-3">
              <Field label={L('Age from', 'السن من')}><input type="number" min={0} max={100} className={field} value={f.minAge} onChange={(e) => setF({ ...f, minAge: e.target.value })} /></Field>
              <Field label={L('to', 'لحد')}><input type="number" min={0} max={100} className={field} value={f.maxAge} onChange={(e) => setF({ ...f, maxAge: e.target.value })} /></Field>
              <Field label={L('Colour', 'اللون')}><input type="color" className="h-11 w-full cursor-pointer rounded-lg border border-slate-200" value={f.color} onChange={(e) => setF({ ...f, color: e.target.value })} /></Field>
            </div>
          )}
          {badAge && <p className="text-xs font-semibold text-rose-700">{L('The smallest age is bigger than the biggest', 'أصغر سن أكبر من أكبر سن')}</p>}
          <Field label={L('Note for the team', 'ملاحظة للفريق')} hint={L('Families do not see it. What they read is in «Course page».', 'الأهالي مابيشوفوهاش. اللي بيقروه في «صفحة العرض».')}><textarea className={text} maxLength={500} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        </div>
        <DialogFooter><Button className="min-h-11" disabled={f.name.trim().length < 2 || badAge || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
