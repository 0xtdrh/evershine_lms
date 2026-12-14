'use client'

/**
 * Partners B3 (staff): the children a partner sent (registration / trial / waiting list / class list), «students it
 * brought» + the incentive, notices from us, and the month / term report the body sees.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Megaphone, Settings2 } from 'lucide-react'
import { askText } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { LEAD_KIND_LABELS, LEAD_STATE_LABELS, type GrowthSettings, type LeadKind, type LeadState } from '@/lib/partner-portal/growth-rules'

interface LeadRow { id: string; kind: LeadKind; child: string; birthDate: string | null; className: string | null; parent: string | null; phone: string; note: string | null; status: LeadState; at: string; crmContactId: string | null; studentId: string | null; fromList: boolean }
interface Data {
  leads: LeadRow[]; counts: { fresh: number; enrolled: number; waiting: number }
  brought: { students: number; active: number; counted: number; incentive: number }
  settings: GrowthSettings; waitingAsk: boolean
  notices: { id: string; title: string; body: string; all: boolean; coop: string | null; at: string; readBy: number }[]
}
const TONE: Record<LeadState, 'wait' | 'good' | 'bad' | 'off'> = { NEW: 'wait', CONTACTED: 'wait', ENROLLED: 'good', DROPPED: 'off' }
const FILTERS: ('OPEN' | LeadState | 'ALL')[] = ['OPEN', 'ENROLLED', 'DROPPED', 'ALL']

export function PartnerGrowthPanel({ partnerId, canEdit, canManage }: { partnerId: string; canEdit: boolean; canManage: boolean }) {
  const qc = useQueryClient()
  const { data: d, isLoading } = useQuery({ queryKey: ['partner-growth', partnerId], queryFn: () => fetchApi<Data>(`/api/partners/${partnerId}/growth`) })
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('OPEN')
  const [search, setSearch] = useState('')
  const [show, setShow] = useState(25)
  const [notice, setNotice] = useState<{ title: string; body: string; all: boolean } | null>(null)
  const [rules, setRules] = useState<GrowthSettings | null>(null)
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/partners/${partnerId}/growth`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setNotice(null); setRules(null); qc.invalidateQueries({ queryKey: ['partner-growth', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !d) return <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const term = search.trim()
  const rows = d.leads.filter((l) => (filter === 'ALL' ? true : filter === 'OPEN' ? l.status === 'NEW' || l.status === 'CONTACTED' : l.status === filter) && (!term || l.child.includes(term) || l.phone.includes(term) || (l.className ?? '').includes(term)))
  const ym = cairoToday().slice(0, 7)
  const num = (k: keyof GrowthSettings, label: string) => rules && (
    <label className="text-xs text-slate-600">{label}<Input type="number" className="mt-1 h-9 w-28" value={rules[k]} onChange={(e) => setRules({ ...rules, [k]: Number(e.target.value) })} /></label>
  )
  return (
    <div className="space-y-4 text-sm">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[[L('New, to call', 'جداد محتاجين اتصال'), d.counts.fresh], [L('Enrolled', 'اتسجّلوا'), d.counts.enrolled], [L('Waiting list', 'قايمة الانتظار'), d.counts.waiting], [L('Students it brought', 'طلاب جابهم'), d.brought.students]].map(([label, value]) => (
          <div key={String(label)} className="rounded-lg border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{label}</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{value}</p></div>
        ))}
      </div>
      {d.waitingAsk && <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">{L(`${d.counts.waiting} children wait at this partner — open a new group?`, `فيه ${arCount(d.counts.waiting, AR_NOUN.child)} في الانتظار عند الشريك ده — نفتح جروب جديد؟`)} <a className="font-semibold underline" href="/dashboard/groups?create=1">{L('Add group', 'ضيف جروب')}</a></p>}
      <p className="text-slate-600">{L(`Of the ${d.brought.students} it brought: ${d.brought.active} are in a group now, ${d.brought.counted} stayed ${d.settings.monthsToCount} month(s) or more`, `من الـ ${d.brought.students} اللي جابهم: ${d.brought.active} في جروب دلوقتي، و${d.brought.counted} كمّلوا ${arCount(d.settings.monthsToCount, AR_NOUN.month)} أو أكتر`)}{d.settings.incentivePerStudent > 0 && <b className="text-emerald-700"> · {L(`incentive due: ${d.brought.incentive} EGP`, `الحافز المستحق: ${d.brought.incentive} ج.م`)}</b>}</p>

      <section className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-bold text-slate-900">{L('Children the partner sent', 'الأطفال اللي الشريك بعتهم')}</h3>
          <div className="flex overflow-hidden rounded-md border border-slate-300 text-xs">
            {FILTERS.map((k) => <button key={k} type="button" onClick={() => { setFilter(k); setShow(25) }} className={`px-2.5 py-1.5 ${filter === k ? 'bg-slate-900 font-semibold text-white' : 'bg-white text-slate-700'}`}>{k === 'OPEN' ? L('To follow', 'للمتابعة') : k === 'ALL' ? L('All', 'الكل') : L(LEAD_STATE_LABELS[k].en, LEAD_STATE_LABELS[k].ar)}</button>)}
          </div>
          {d.leads.length > 8 && <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={L('Child, mobile or class', 'طفل، موبايل أو فصل')} className="h-8 w-48" />}
        </div>
        {!rows.length ? <p className="text-slate-500">{L('Nothing here.', 'مفيش حاجة هنا.')}</p> : (
          <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
            <table className="w-full min-w-[640px] text-xs">
              <thead className="bg-slate-50 text-slate-500"><tr><th className="p-2 text-start">{L('Child', 'الطفل')}</th><th className="p-2 text-start">{L('Parent', 'ولي الأمر')}</th><th className="p-2 text-start">{L('What', 'النوع')}</th><th className="p-2 text-start">{L('State', 'الحالة')}</th><th className="p-2 text-start" /></tr></thead>
              <tbody className="divide-y divide-slate-100">
                {rows.slice(0, show).map((l) => (
                  <tr key={l.id}>
                    <td className="p-2"><p className="font-semibold text-slate-900">{l.child}</p><p className="text-slate-500">{[l.className, l.birthDate, l.at].filter(Boolean).join(' · ')}</p>{l.note && <p className="text-slate-500">{l.note}</p>}</td>
                    <td className="p-2"><p>{l.parent ?? '—'}</p><p dir="ltr" className="tabular-nums text-slate-600">{l.phone}</p></td>
                    <td className="p-2">{L(LEAD_KIND_LABELS[l.kind].en, LEAD_KIND_LABELS[l.kind].ar)}{l.fromList && <span className="text-slate-400"> · {L('list', 'قايمة')}</span>}</td>
                    <td className="p-2"><StatusPill tone={TONE[l.status]}>{L(LEAD_STATE_LABELS[l.status].en, LEAD_STATE_LABELS[l.status].ar)}</StatusPill></td>
                    <td className="p-2">
                      <span className="flex flex-wrap gap-1">
                        {l.crmContactId && <a className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50" href={`/dashboard/crm/${l.crmContactId}`}>{L('File', 'الملف')}</a>}
                        {canEdit && l.status === 'NEW' && <button type="button" className="rounded border border-slate-300 px-2 py-1 text-slate-700 hover:bg-slate-50" disabled={act.isPending} onClick={() => act.mutate({ action: 'lead.set', id: l.id, status: 'CONTACTED' })}>{L('Called', 'اتكلّمنا')}</button>}
                        {canEdit && l.status !== 'ENROLLED' && <button type="button" className="rounded border border-emerald-300 px-2 py-1 text-emerald-700 hover:bg-emerald-50" disabled={act.isPending} onClick={async () => { const registration = await askText(L('The student\'s registration number (TN/…)', 'رقم قيد الطالب (TN/…)')); if (registration?.trim()) act.mutate({ action: 'lead.set', id: l.id, status: 'ENROLLED', registration }) }}>{L('Enrolled', 'اتسجّل')}</button>}
                        {canEdit && (l.status === 'NEW' || l.status === 'CONTACTED') && <button type="button" className="rounded border border-slate-300 px-2 py-1 text-rose-600 hover:bg-rose-50" disabled={act.isPending} onClick={() => act.mutate({ action: 'lead.set', id: l.id, status: 'DROPPED' })}>{L('Not continuing', 'مش مكمّل')}</button>}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {rows.length > show && <button type="button" className="text-xs font-semibold text-blue-700" onClick={() => setShow(show + 50)}>{L(`Show more (${rows.length - show})`, `اعرض أكتر (${rows.length - show})`)}</button>}
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-slate-900">{L('Reports the partner sees', 'التقارير اللي الشريك بيشوفها')}</h3>
        <div className="flex flex-wrap gap-2">
          <a className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-slate-700 hover:bg-slate-50" href={`/partner?as=${partnerId}&s=reports`} target="_blank" rel="noopener">{L(`Monthly + term report (${ym})`, `التقرير الشهري + الترم (${ym})`)}</a>
        </div>
      </section>

      <section className="space-y-2">
        <h3 className="font-bold text-slate-900">{L('Notices to the partner', 'إعلانات للشريك')}</h3>
        {canEdit && !notice && <Button size="sm" variant="outline" onClick={() => setNotice({ title: '', body: '', all: false })}><Megaphone className="me-1 h-4 w-4" />{L('New notice', 'إعلان جديد')}</Button>}
        {notice && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-3">
            <Input value={notice.title} onChange={(e) => setNotice({ ...notice, title: e.target.value })} maxLength={160} placeholder={L('Title', 'العنوان')} />
            <textarea value={notice.body} onChange={(e) => setNotice({ ...notice, body: e.target.value })} maxLength={4000} rows={3} placeholder={L('The notice', 'الإعلان')} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
            <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={notice.all} onChange={(e) => setNotice({ ...notice, all: e.target.checked })} />{L('Send to every partner (not only this one)', 'ابعته لكل الشركاء (مش ده بس)')}</label>
            <div className="flex gap-2">
              <Button size="sm" disabled={act.isPending || notice.title.trim().length < 3 || notice.body.trim().length < 5} onClick={() => act.mutate({ action: 'notice', ...notice })}>{L('Send', 'ابعت')}</Button>
              <Button size="sm" variant="outline" onClick={() => setNotice(null)}>{L('Cancel', 'إلغاء')}</Button>
            </div>
          </div>
        )}
        {d.notices.length > 0 && <ul className="space-y-1 text-xs text-slate-600">{d.notices.slice(0, 8).map((n) => <li key={n.id}><b className="text-slate-900">{n.title}</b> · {n.at} · {n.all ? L('all partners', 'كل الشركاء') : L('this partner', 'الشريك ده')} · {L(`read by ${n.readBy}`, `قراه ${n.readBy}`)}</li>)}</ul>}
      </section>

      {canManage && !rules && <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900" onClick={() => setRules(d.settings)}><Settings2 className="h-3.5 w-3.5" />{L('Rules (all partners)', 'القواعد (لكل الشركاء)')}</button>}
      {rules && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <div className="flex flex-wrap gap-3">
            {num('incentivePerStudent', L('Incentive per student who stays (EGP, 0 = none)', 'حافز لكل طالب يكمّل (ج، 0 = مفيش)'))}
            {num('monthsToCount', L('Counts after (months)', 'يتحسب بعد (شهر)'))}
            {num('waitingForGroup', L('«New group?» from (children waiting)', '«جروب جديد؟» من (طفل في الانتظار)'))}
          </div>
          <div className="flex gap-2">
            <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ action: 'settings', settings: rules })}>{L('Save', 'احفظ')}</Button>
            <Button size="sm" variant="outline" onClick={() => setRules(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}
