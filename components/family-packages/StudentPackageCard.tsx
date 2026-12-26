'use client'

/** S2740 / S2741 (student page): the child's package per group — change it now or from next month, a free seat, or put him on one. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Package } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { PackageOffer, studentPackages } from '@/lib/family-packages/engine'
import { packageName, PackagePick, type Picked } from './PackagePick'

type Sub = Awaited<ReturnType<typeof studentPackages>>[number]
const n = (v: number) => v.toLocaleString('en-US')

export function StudentPackageCard({ studentId, groups }: { studentId: string; groups: { id: string; name: string }[] }) {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['student-packages', studentId], queryFn: () => fetchApi<Sub[]>(`/api/family-packages?student=${studentId}`), enabled: can('family_packages', 'read'), retry: false })
  const live = (data ?? []).filter((s) => s.status === 'ACTIVE'), old = (data ?? []).filter((s) => s.status !== 'ACTIVE')
  const free = groups.filter((g) => !live.some((s) => s.groupId === g.id))
  const edit = can('family_packages', 'update')
  if (!data || (!live.length && !old.length && (!edit || !free.length))) return null
  const run = async (body: object, method = 'PATCH') => {
    try { await fetchApi('/api/family-packages/subscriptions', { method, body: JSON.stringify(body) }); notify.success(L('Done', 'تم')) } catch (e) { notify.error((e as Error).message) }
    for (const k of ['student-packages', 'student-fees', 'student-extra-fees']) void qc.invalidateQueries({ queryKey: [k, studentId] })
  }
  return (
    <Card data-testid="student-package" className="[&:not(:has([data-slot=card-content]>*))]:hidden" /* no open package yet = no empty card */>
      <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Package className="h-4 w-4 text-indigo-600" aria-hidden />{L('Package', 'الباقة')}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {live.map((s) => <Row key={s.id} s={s} edit={edit} approve={can('family_packages', 'approve')} run={run} />)}
        {edit && free.map((g) => <PutOn key={g.id} g={g} onDone={(v) => run({ studentId, groupId: g.id, packageId: v.id, plan: v.plan }, 'POST')} />)}
        {old.length > 0 && <p className="text-xs text-slate-500">{L('Before', 'قبل كده')}: {old.map((s) => `${packageName(s)} (${s.group})`).join(' · ')}</p>}
      </CardContent>
    </Card>
  )
}

function Row({ s, edit, approve, run }: { s: Sub; edit: boolean; approve: boolean; run: (b: object) => Promise<void> }) {
  const [to, setTo] = useState('')
  const [busy, setBusy] = useState(false)
  const target = s.choices.find((c) => c.id === to)
  const go = async (when: 'NOW' | 'NEXT') => {
    const name = target ? packageName(target) : L('no package (the normal price)', 'من غير باقة (السعر العادي)')
    if (!(await ask(when === 'NOW' ? L(`Move to ${name} now? The difference for the rest of the month is added to his account.`, `ينقل لـ${name} دلوقتي؟ فرق باقي الشهر هيتضاف على حسابه.`) : L(`Move to ${name} from next month?`, `ينقل لـ${name} من الشهر الجاي؟`)))) return
    setBusy(true); await run({ action: 'CHANGE', id: s.id, packageId: to === 'NONE' ? null : to, when }); setBusy(false); setTo('')
  }
  return (
    <div className="space-y-2 rounded-xl border border-slate-200 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2"><span><b className="text-slate-900">{packageName(s)}</b> <span className="text-xs text-slate-500">{s.group}</span></span>
        <span className="text-slate-800">{s.freeSeat ? L('free seat', 'مقعد مجاني') : s.plan === 'LEVEL' && s.level !== null ? <><span dir="ltr">{n(s.level)}</span> {L('EGP for the level', 'ج.م للمستوى')}</> : <><span dir="ltr">{n(s.monthly)}</span> {L('EGP a month', 'ج.م في الشهر')}</>}</span></div>
      <p className="text-xs text-slate-600">{s.features.map((f) => L(f.en, f.ar)).join(' · ')}</p>
      {s.next && <p className="text-xs font-semibold text-amber-800">{L(`Moves to ${s.next.name} next month`, `هينقل لـ${s.next.nameAr || s.next.name} الشهر الجاي`)}</p>}
      {edit && (
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label={L('Change the package', 'غيّر الباقة')} className="h-10 min-w-40 flex-1 rounded-lg border border-slate-300 bg-white px-2 text-sm" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">{L('Change the package…', 'غيّر الباقة…')}</option>
            {s.choices.map((c) => <option key={c.id} value={c.id}>{packageName(c)} — {n(c.monthly)}</option>)}
            <option value="NONE">{L('Without a package', 'من غير باقة')}</option>
          </select>
          {to && <Button size="sm" className="h-10" disabled={busy} onClick={() => go('NEXT')}>{L('From next month', 'من الشهر الجاي')}</Button>}
          {target?.up && s.plan !== 'LEVEL' && !s.freeSeat && <Button size="sm" variant="outline" className="h-10" disabled={busy} onClick={() => go('NOW')}>{L('Now, with the difference', 'دلوقتي وبالفرق')}</Button>}
          {approve && s.plan !== 'LEVEL' && <Button size="sm" variant="ghost" className="h-10" disabled={busy} onClick={async () => { setBusy(true); await run({ action: 'FREE', id: s.id, on: !s.freeSeat }); setBusy(false) }}>{s.freeSeat ? L('End the free seat', 'شيل المقعد المجاني') : L('Free seat', 'مقعد مجاني')}</Button>}
        </div>
      )}
    </div>
  )
}

function PutOn({ g, onDone }: { g: { id: string; name: string }; onDone: (v: Picked) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [v, setV] = useState<Picked | null>(null)
  const [busy, setBusy] = useState(false)
  const { data } = useQuery({ queryKey: ['package-offers', g.id], queryFn: () => fetchApi<PackageOffer[]>(`/api/family-packages?group=${g.id}`), retry: false })
  if (!data?.length) return null
  return (
    <div className="space-y-2">
      <Button size="sm" variant="outline" className="h-10" onClick={() => setOpen(!open)}>{L(`Put on a package — ${g.name}`, `حطّه على باقة — ${g.name}`)}</Button>
      {open && <><PackagePick offers={data} value={v} onChange={setV} />
        <p className="text-xs text-slate-500">{L('It starts with his next invoice. An invoice already made does not change.', 'بتبدأ من فاتورته الجاية. الفاتورة اللي اتعملت مابتتغيرش.')}</p>
        <Button size="sm" className="h-10" disabled={!v || busy} onClick={async () => { setBusy(true); await onDone(v!); setBusy(false); setOpen(false) }}>{L('Save', 'احفظ')}</Button></>}
    </div>
  )
}
