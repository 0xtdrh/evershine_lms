'use client'

/**
 * S638 «pick-up the child safely» — the front desk (owner 9/12). Today's children after «session over»: waiting first,
 * with the parents + the people the family allowed (photos); «handed to …»; someone not on the list only after a call
 * to a parent (recorded, the family is told). Tab settings: pickup age (owner: 8), minutes before «nobody came».
 */

import { relationLabel } from '@/lib/students/relation-label'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Baby, Ban, Check, Clock, Loader2, Phone } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ask } from '@/components/ui/confirm-dialog'
import { SensitivePhone } from '@/components/students/SensitivePhone'
import { FacePhoto } from '@/components/ui/face-photo'
import { AccessDenied } from '@/components/AccessDenied'
import { ReportIncidentLink } from '@/components/incidents/bits'

interface Who { id: string; name: string; relation: string; phone: string | null; photo?: string | null; limited?: boolean; /** S2663: must not collect him */ blocked?: boolean }
interface Row {
  id: string; studentId: string; name: string; photo: string | null; group: string; endedAt: string; handedAt: string | null
  handedToName: string | null; handedToRole: string | null; walkedAlone: boolean; outsideList: boolean; alerted: boolean
  parents: Who[]; people: Who[]
}
interface Settings { on: boolean; maxAge: number; alertMinutes: number; offPlaces: string[] }

const hm = (d: string) => new Date(d).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })
const minsAgo = (d: string) => Math.max(0, Math.round((Date.now() - new Date(d).getTime()) / 60_000))

function Person({ p, onHand, busy, studentId, kind }: { p: Who; onHand: () => void; busy: boolean; studentId: string; kind: 'guardian' | 'pickup' }) {
  return (
    <div className={`flex items-center gap-3 rounded-xl border p-2 ${p.blocked ? 'border-rose-400 bg-rose-50' : 'border-slate-200 bg-white'}`}>
      <FacePhoto src={p.photo} />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold text-slate-900">{p.name}</div>
        {p.blocked && <div className="flex items-center gap-1 text-sm font-bold text-rose-700" data-testid="pickup-blocked"><Ban className="h-4 w-4 shrink-0" aria-hidden />{L('Must NOT collect him — call the manager', 'مايستلمش الطفل. كلّم المدير')}</div>}
        {p.limited && !p.blocked && <div className="text-xs font-semibold text-rose-700" data-testid="pickup-limited">{L('The branch limited this parent — check with the manager first', 'الفرع حاطط حدود لولي الأمر ده — اتأكد من المدير الأول')}</div>}
        <div className="flex flex-wrap items-center gap-1 text-xs text-slate-500">{relationLabel(p.relation, L('en', 'ar') === 'ar')}{p.phone && <> · <SensitivePhone studentId={studentId} who={kind} value={p.phone} {...(kind === 'guardian' ? { guardianId: p.id } : { personId: p.id })} /></>}</div>
      </div>
      {!p.blocked && <Button size="sm" disabled={busy} onClick={onHand} data-testid="pickup-hand">{L('Hand over', 'اتسلّم')}</Button>}
    </div>
  )
}

function OtherPerson({ onHand, busy }: { onHand: (v: { name: string; relation: string; note: string }) => void; busy: boolean }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ name: '', relation: '', note: '', called: false })
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="text-sm font-semibold text-amber-700 underline-offset-2 hover:underline">{L('Someone not on the list?', 'حد مش في القايمة؟')}</button>
  return (
    <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm">
      <p className="font-semibold text-amber-900">{L('Call a parent first and make sure.', 'كلّم ولي الأمر الأول واتأكد.')}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder={L('Name', 'الاسم')} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        <Input placeholder={L('Relation', 'صلة القرابة')} value={f.relation} onChange={(e) => setF({ ...f, relation: e.target.value })} />
      </div>
      <Input placeholder={L('Note (who you called)', 'ملاحظة (كلّمت مين)')} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      <label className="flex items-center gap-2"><input type="checkbox" checked={f.called} onChange={(e) => setF({ ...f, called: e.target.checked })} />{L('I called a parent and they agreed', 'كلّمت ولي الأمر ووافق')}</label>
      <div className="flex gap-2">
        <Button size="sm" disabled={busy || !f.called || f.name.trim().length < 2 || f.relation.trim().length < 2} onClick={() => onHand(f)}>{L('Hand over', 'اتسلّم')}</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </div>
  )
}

function Waiting({ r }: { r: Row }) {
  const qc = useQueryClient()
  const hand = useMutation({
    mutationFn: (body: unknown) => fetchApi(`/api/pickup/${r.id}/hand`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Handed over ✓', 'اتسلّم ✓')); qc.invalidateQueries({ queryKey: ['pickup-desk'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const late = minsAgo(r.endedAt)
  const caller = r.parents.find((p) => !p.blocked)
  return (
    <section className={`space-y-3 rounded-2xl border bg-white p-4 ${r.alerted ? 'border-rose-300' : 'border-slate-200'}`} data-testid="pickup-waiting">
      <div className="flex items-center gap-3">
        <FacePhoto src={r.photo} size="h-14 w-14" icon={Baby} tint="bg-sky-50 text-sky-600" />
        <div className="min-w-0">
          <div className="text-lg font-bold text-slate-900">{r.name}</div>
          <div className="text-xs text-slate-500">{r.group}</div>
          <div className={`mt-0.5 inline-flex items-center gap-1 text-xs font-semibold ${r.alerted ? 'text-rose-700' : 'text-amber-700'}`}><Clock className="h-3.5 w-3.5" aria-hidden />{late < 1 ? L('just finished', 'لسه خالص دلوقتي') : L(`waiting ${late} min`, `مستني من ${arCount(late, AR_NOUN.minute)}`)}</div>
        </div>
      </div>
      <div className="space-y-2">
        <p className="text-xs font-semibold text-slate-500">{L('Parents', 'الأهل')}</p>
        {r.parents.map((p) => <Person key={p.id} p={p} studentId={r.studentId} kind="guardian" busy={hand.isPending} onHand={async () => { if (!p.limited || (await ask(L('The branch limited this parent. Did the manager agree?', 'الفرع حاطط حدود لولي الأمر ده. المدير وافق؟'), { danger: true, yes: L('Yes, hand over', 'أيوه، سلّم') }))) hand.mutate({ guardianId: p.id }) }} />)}
        {r.people.length > 0 && <p className="pt-1 text-xs font-semibold text-slate-500">{L('Allowed by the family', 'مسموح لهم من الأهل')}</p>}
        {r.people.map((p) => <Person key={p.id} p={p} studentId={r.studentId} kind="pickup" busy={hand.isPending} onHand={() => hand.mutate({ personId: p.id })} />)}
      </div>
      {caller?.phone && !caller.phone.includes('•') && <a href={`tel:${caller.phone}`} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-sky-700"><Phone className="h-4 w-4" aria-hidden />{L('Call the parent', 'كلّم ولي الأمر')}</a>}
      <OtherPerson busy={hand.isPending} onHand={(v) => hand.mutate({ other: { name: v.name, relation: v.relation, calledParent: true, note: v.note || undefined } })} />
    </section>
  )
}

function SettingsTab() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['pickup-settings'], queryFn: () => fetchApi<Settings>('/api/pickup/settings') })
  const { data: places = [] } = useQuery<{ id: string; name: string }[]>({ queryKey: ['campuses'], queryFn: () => fetchApi('/api/campuses') })
  const [f, setF] = useState<Settings | null>(null)
  const v = f ?? data
  const save = useMutation({
    mutationFn: (s: Settings) => fetchApi('/api/pickup/settings', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['pickup-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!v) return <div className="h-32 animate-pulse rounded-2xl bg-slate-100" />
  return (
    <div className="max-w-md space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={v.on} onChange={(e) => setF({ ...v, on: e.target.checked })} />{L('Pickup is on', 'الاستلام شغال')}</label>
      <label className="block space-y-1"><span className="font-medium">{L('Someone must collect the child up to (years)', 'لازم حد يستلم الطفل لحد سن (سنين)')}</span>
        <Input type="number" min={3} max={18} value={v.maxAge} onChange={(e) => setF({ ...v, maxAge: Number(e.target.value) })} /></label>
      <p className="text-xs text-slate-500">{L('Older children may leave alone only when the family allowed it.', 'الأكبر من كده يقدر يمشي لوحده بس لو الأهل سمحوا.')}</p>
      <label className="block space-y-1"><span className="font-medium">{L('Tell the family and the desk when nobody came after (minutes)', 'نبّه الأهل والاستقبال لو محدش جه بعد (دقيقة)')}</span>
        <Input type="number" min={5} max={120} value={v.alertMinutes} onChange={(e) => setF({ ...v, alertMinutes: Number(e.target.value) })} /></label>
      {places.length > 1 && (
        <div className="space-y-1" data-testid="pickup-places">
          <p className="font-medium">{L('Places that use pickup', 'الأماكن اللي شغّال فيها الاستلام')}</p>
          <p className="text-xs text-slate-500">{L('Untick a place that hands the children over itself (e.g. a partner school).', 'شيل العلامة من مكان بيسلّم الأطفال بنفسه (زي مدرسة شريكة).')}</p>
          {places.map((pl) => (
            <label key={pl.id} className="flex items-center gap-2"><input type="checkbox" checked={!v.offPlaces.includes(pl.id)} onChange={(e) => setF({ ...v, offPlaces: e.target.checked ? v.offPlaces.filter((x) => x !== pl.id) : [...v.offPlaces, pl.id] })} />{pl.name}</label>
          ))}
        </div>
      )}
      <Button disabled={save.isPending} onClick={() => save.mutate(v)}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>
    </div>
  )
}

export default function PickupPage() {
  useI18n()
  const [tab, setTab] = useUrlTab()
  const { can, ready } = useMyPermissions()
  const allowed = can('attendance', 'read')
  const { data, isLoading } = useQuery({ queryKey: ['pickup-desk'], queryFn: () => fetchApi<Row[]>('/api/pickup/desk'), refetchInterval: 30_000, enabled: allowed })
  const waiting = (data ?? []).filter((r) => !r.handedAt)
  const done = (data ?? []).filter((r) => r.handedAt).sort((a, b) => (b.handedAt! > a.handedAt! ? 1 : -1))
  const late = waiting.filter((r) => r.alerted).length
  if (ready && !allowed) return <AccessDenied />
  return (
    <div className="mx-auto max-w-7xl space-y-4 pb-8">
      <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Baby className="h-6 w-6 text-sky-700" aria-hidden />{L('Pickup', 'استلام الأطفال')}</h1>
      <ReportIncidentLink kind="LATE_PICKUP" />
      <Tabs value={tab ?? 'today'} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="today">{L('Today', 'النهارده')}{waiting.length ? ` (${waiting.length})` : ''}</TabsTrigger>
          {can('platform_settings', 'update') && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="today" className="space-y-3">
          {data && (
            <div className="grid grid-cols-3 gap-2 sm:max-w-xl" data-testid="pickup-numbers">
              {[
                { n: waiting.length, en: 'Waiting', ar: 'مستنيين', tone: 'text-amber-700', icon: Clock },
                { n: late, en: 'Nobody came yet', ar: 'محدش جه لسه', tone: late ? 'text-rose-700' : 'text-slate-500', icon: AlertTriangle },
                { n: done.length, en: 'Handed over', ar: 'اتسلّموا', tone: 'text-emerald-700', icon: Check },
              ].map((k) => (
                <div key={k.en} className="rounded-2xl border border-slate-200 bg-white p-3">
                  <div className={`flex items-center gap-1 text-2xl font-bold ${k.tone}`}><k.icon className="h-4 w-4" aria-hidden />{k.n}</div>
                  <div className="text-xs text-slate-500">{L(k.en, k.ar)}</div>
                </div>
              ))}
            </div>
          )}
          {isLoading && <div className="h-40 animate-pulse rounded-2xl bg-slate-100" />}
          {data && !waiting.length && <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{L('No child is waiting. The instructor taps «Session over» in the attendance screen.', 'مفيش طفل مستني. المدرب بيدوس «خلصت الحصة» من شاشة الحضور.')}</p>}
          {waiting.length > 0 && <div className="grid items-start gap-3 lg:grid-cols-2 2xl:grid-cols-3">{waiting.map((r) => <Waiting key={r.id} r={r} />)}</div>}
          {done.length > 0 && (
            <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="mb-1 font-semibold text-slate-700">{L('Handed over today', 'اتسلّموا النهارده')}</h2>
              {done.map((r) => (
                <div key={r.id} className="flex flex-wrap items-center gap-x-2 text-sm" data-testid="pickup-done">
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden /><b>{r.name}</b>
                  <span className="text-slate-600">{r.walkedAlone ? L('left alone (allowed)', 'مشي لوحده (مسموح)') : `${L('to', 'لـ')} ${r.handedToName} (${r.handedToRole})`}</span>
                  {r.outsideList && <span className="rounded-full bg-amber-100 px-2 text-xs text-amber-800">{L('not on the list — parent called', 'مش في القايمة — اتكلّمنا مع ولي الأمر')}</span>}
                  <span className="text-xs text-slate-400">{hm(r.handedAt!)}</span>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
        {can('platform_settings', 'update') && <TabsContent value="settings"><SettingsTab /></TabsContent>}
      </Tabs>
    </div>
  )
}
