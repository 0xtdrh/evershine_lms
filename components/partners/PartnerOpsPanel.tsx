'use client'

/**
 * Partners B2-b (staff): the day-to-day with one partner — its requests (cancel a session, its days off), problems both
 * ways, the QR the instructor scans in each hall (S795) with the «no scan» flags, and the family payments the body noted.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ABSENCE_LABELS, isAbsenceOption } from '@/lib/partners/body-teacher'
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Printer, QrCode, RefreshCw, Settings2 } from 'lucide-react'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { sessionDay, shortDay } from '@/lib/dates/session-day'
import { methodLabel } from '@/lib/fees/method-label'
import { notify } from '@/lib/notify'
import { STATE_LABELS, TOPIC_LABELS, type IssueTopic, type OpsSettings, type RequestState } from '@/lib/partner-portal/ops-rules'

const dayText = (d: string) => L(sessionDay(d, false), sessionDay(d, true))

interface Req { id: string; kind: 'CANCEL' | 'DAYS_OFF' | 'ISSUE' | 'TEACH_OFF'; side: 'PARTNER' | 'STAFF'; group: string | null; place: string | null; day: string | null; dayTo: string | null; urgent: boolean; overLimit: boolean; topic: string | null; text: string; status: RequestState; answer: string | null; by: string }
interface Sess { groupId: string; group: string; day: string; time: string | null; scan: string | null; by: string | null; flag: 'ON_TIME' | 'LATE' | 'NO_SCAN'; partnerSays: 'OK' | 'DISPUTE' | null; note: string | null }
interface Coll { id: string; invoice: string; child: string; amount: number; method: string; paidOn: string; status: 'PENDING' | 'CONFIRMED' | 'REFUSED'; note: string | null; receipt: string | null; paymentId: string | null; by: string }
interface Data {
  requests: Req[]; sessions: Sess[]; noScan: number; disputes: number
  places: { id: string; name: string; code: string | null }[]; settings: OpsSettings; issueTopics: IssueTopic[]; collections: Coll[] | null
}
const TONE: Record<RequestState, 'wait' | 'good' | 'bad' | 'off'> = { OPEN: 'wait', APPROVED: 'good', REFUSED: 'bad', DONE: 'good' }
// schools part و: «our teacher is away» + the choice the body made
const topicText = (r: Req) => !r.topic ? '' : r.kind === 'TEACH_OFF' ? (isAbsenceOption(r.topic) ? L(ABSENCE_LABELS[r.topic].en, ABSENCE_LABELS[r.topic].ar) : r.topic) : TOPIC_LABELS[r.topic as IssueTopic] ? L(TOPIC_LABELS[r.topic as IssueTopic].en, TOPIC_LABELS[r.topic as IssueTopic].ar) : r.topic
const kindText = (r: Req) => r.kind === 'TEACH_OFF' ? L('Their own teacher is away', 'مدرّسة الجهة غايبة') : r.kind === 'CANCEL' ? L('Cancel a session', 'إلغاء حصة') : r.kind === 'DAYS_OFF' ? L('Days off', 'أيام إجازة') : r.side === 'STAFF' ? L('Place problem (from us)', 'مشكلة في المكان (منّا)') : L('Problem (from the partner)', 'مشكلة (من الشريك)')

function PlaceQr({ partnerId, place, canEdit }: { partnerId: string; place: { id: string; name: string; code: string | null }; canEdit: boolean }) {
  const qc = useQueryClient()
  const [img, setImg] = useState<string | null>(null)
  const link = place.code && typeof window !== 'undefined' ? `${window.location.origin}/dashboard/arrive/${place.code}` : null
  useEffect(() => { if (link) QRCode.toDataURL(link, { margin: 1, width: 360, errorCorrectionLevel: 'M' }).then(setImg).catch(() => setImg(null)); else setImg(null) }, [link])
  const make = useMutation({
    mutationFn: (renew: boolean) => fetchApi(`/api/partners/${partnerId}/ops`, { method: 'POST', body: JSON.stringify({ action: 'code', campusId: place.id, renew }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['partner-ops', partnerId] }), onError: (e: Error) => notify.error(e.message),
  })
  const print = () => {
    if (!img) return
    const w = window.open('', '_blank', 'width=520,height=700')
    if (!w) return
    w.document.title = place.name
    const wrap = w.document.createElement('div')
    wrap.style.cssText = 'font-family:system-ui,sans-serif;text-align:center;padding:32px'
    const h = w.document.createElement('h1'); h.textContent = 'TechNova'; h.style.cssText = 'margin:0 0 4px'
    const p = w.document.createElement('p'); p.textContent = place.name; p.style.cssText = 'margin:0 0 16px;font-size:18px'
    const im = w.document.createElement('img'); im.src = img; im.style.cssText = 'width:320px;height:320px'
    const t = w.document.createElement('p'); t.textContent = 'المدرب: صوّر الكود لما توصل القاعة · Instructor: scan when you arrive'; t.style.cssText = 'margin-top:16px;font-size:14px'
    wrap.append(h, p, im, t); w.document.body.append(wrap)
    im.onload = () => w.print()
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3">
      <div className="flex items-center gap-3">
        {img ? <img src={img} alt="" className="keep-light h-20 w-20 rounded border border-slate-200" /> : <div className="flex h-20 w-20 items-center justify-center rounded border border-dashed border-slate-300 text-slate-400"><QrCode className="h-6 w-6" /></div>}
        <div>
          <p className="font-semibold text-slate-900">{place.name}</p>
          <p className="text-xs text-slate-500">{place.code ? L('Print it and hang it in the hall', 'اطبعه وعلّقه في القاعة') : L('No arrival code yet', 'لسه مفيش كود وصول')}</p>
        </div>
      </div>
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          {!place.code && <Button size="sm" disabled={make.isPending} onClick={() => make.mutate(false)}>{L('Make the code', 'اعمل الكود')}</Button>}
          {img && <Button size="sm" variant="outline" onClick={print}><Printer className="me-1 h-4 w-4" />{L('Print', 'اطبع')}</Button>}
          {place.code && <Button size="sm" variant="ghost" disabled={make.isPending} onClick={async () => (await ask(L('Make a new code? The printed one stops working.', 'تعمل كود جديد؟ المطبوع هيبطّل يشتغل.'))) && make.mutate(true)}><RefreshCw className="me-1 h-4 w-4" />{L('New code', 'كود جديد')}</Button>}
        </div>
      )}
    </div>
  )
}

export function PartnerOpsPanel({ partnerId, canEdit, canManage, canPay }: { partnerId: string; canEdit: boolean; canManage: boolean; canPay: boolean }) {
  const qc = useQueryClient()
  const { data: d, isLoading } = useQuery({ queryKey: ['partner-ops', partnerId], queryFn: () => fetchApi<Data>(`/api/partners/${partnerId}/ops`) })
  const [rules, setRules] = useState<OpsSettings | null>(null)
  const [issue, setIssue] = useState<{ campusId: string; topic: string; text: string } | null>(null)
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/partners/${partnerId}/ops`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setRules(null); setIssue(null); qc.invalidateQueries({ queryKey: ['partner-ops', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !d) return <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const open = d.requests.filter((r) => r.status === 'OPEN')
  const closed = d.requests.filter((r) => r.status !== 'OPEN').slice(0, 12)
  const pending = (d.collections ?? []).filter((c) => c.status === 'PENDING')
  const when = (r: Req) => (r.day ? (r.dayTo && r.dayTo !== r.day ? L(`${shortDay(r.day, false)} → ${shortDay(r.dayTo, false)}`, `من ${shortDay(r.day, true)} لحد ${shortDay(r.dayTo, true)}`) : dayText(r.day)) : '')
  const num = (k: keyof OpsSettings, label: string) => rules && (
    <label className="text-xs text-slate-600">{label}<Input type="number" className="mt-1 h-9 w-24" value={rules[k]} onChange={(e) => setRules({ ...rules, [k]: Number(e.target.value) })} /></label>
  )
  return (
    <div className="space-y-4 text-sm">
      <section className="space-y-2">
        <h3 className="font-bold text-slate-900">{L('Waiting for us', 'مستني ردّنا')} {open.length > 0 && <span className="text-slate-500">({open.length})</span>}</h3>
        {!open.length && <p className="text-slate-500">{L('Nothing is waiting.', 'مفيش حاجة مستنية.')}</p>}
        {open.map((r) => (
          <div key={r.id} className={`rounded-lg border bg-white p-3 ${r.urgent ? 'border-rose-300' : 'border-slate-200'}`}>
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-slate-900">{kindText(r)}</span>
              {r.urgent && <StatusPill tone="bad">{L('Urgent', 'عاجل')}</StatusPill>}
              {r.overLimit && <StatusPill tone="wait">{L(`Above ${d.settings.cancelPerMonth} this month`, `أكتر من ${d.settings.cancelPerMonth} الشهر ده`)}</StatusPill>}
              <span className="text-slate-500">{[r.group, r.place, when(r), topicText(r), r.by].filter(Boolean).join(' · ')}</span>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-slate-700">{r.text}</p>
            {canEdit && r.kind !== 'ISSUE' && (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button size="sm" disabled={act.isPending} onClick={async () => (await ask(r.kind === 'TEACH_OFF' ? (r.topic === 'CANCEL' ? L('Approve? The session is cancelled (taken off their account) and the families are told now.', 'توافق؟ الحصة هتتلغي (وتتخصم من حسابهم) والأهالي هيتبلّغوا دلوقتي.') : L('Approve their choice? Arrange it (substitute / makeup / online) from the group page.', 'توافق على اختيارهم؟ رتّبه (بديل / تعويضية / أونلاين) من صفحة الجروب.')) : r.kind === 'CANCEL' ? L('Approve? The session is cancelled and the families are told now.', 'توافق؟ الحصة هتتلغي والأهالي هيتبلّغوا دلوقتي.') : L('Approve? Those days become days off at the partner places and the families are told.', 'توافق؟ الأيام دي هتبقى إجازة في أماكن الشريك والأهالي هيتبلّغوا.'))) && act.mutate({ action: 'decide', id: r.id, approve: true })}>{L('Approve', 'وافق')}</Button>
                <Button size="sm" variant="ghost" className="text-rose-600" disabled={act.isPending} onClick={async () => { const answer = await askText(L('Why is it refused? (the partner reads it)', 'ليه مرفوض؟ (الشريك هيقراه)')); if (answer?.trim()) act.mutate({ action: 'decide', id: r.id, approve: false, answer }) }}>{L('Refuse', 'ارفض')}</Button>
              </div>
            )}
            {canEdit && r.kind === 'ISSUE' && <Button size="sm" className="mt-2" disabled={act.isPending} onClick={async () => { const answer = await askText(L('What was done? (the partner reads it)', 'اتعمل إيه؟ (الشريك هيقراه)')); if (answer?.trim()) act.mutate({ action: 'decide', id: r.id, approve: true, answer }) }}>{L('Close it', 'اقفلها')}</Button>}
          </div>
        ))}
        {closed.length > 0 && (
          <ul className="space-y-1 text-xs text-slate-500">
            {closed.map((r) => <li key={r.id} className="flex flex-wrap items-center gap-2"><StatusPill tone={TONE[r.status]}>{L(STATE_LABELS[r.status].en, STATE_LABELS[r.status].ar)}</StatusPill>{[kindText(r), r.group, when(r)].filter(Boolean).join(' · ')}</li>)}
          </ul>
        )}
      </section>

      {d.collections && (pending.length > 0 || d.collections.length > 0) && (
        <section className="space-y-2">
          <h3 className="font-bold text-slate-900">{L('Family payments the partner collected', 'دفعات أهالي حصّلها الشريك')}</h3>
          {pending.map((c) => (
            <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white p-3">
              <span className="text-slate-700"><b>{c.child}</b> · {c.amount} {L('EGP', 'ج.م')} · {L(c.method, methodLabel(c.method, 'ar'))} · {dayText(c.paidOn)} · {c.invoice} · {c.by}</span>
              {canPay && (
                <span className="flex gap-2">
                  <Button size="sm" disabled={act.isPending} onClick={async () => (await ask(L(`Record ${c.amount} EGP on ${c.invoice}? The family gets the receipt.`, `تسجّل ${c.amount} ج.م على ${c.invoice}؟ العيلة هيوصلها الإيصال.`))) && act.mutate({ action: 'collect.decide', id: c.id, accept: true })}>{L('Confirm', 'أكّد')}</Button>
                  <Button size="sm" variant="ghost" className="text-rose-600" disabled={act.isPending} onClick={async () => { const note = await askText(L('Why is it refused? (the partner reads it)', 'ليه مرفوضة؟ (الشريك هيقراه)')); if (note?.trim()) act.mutate({ action: 'collect.decide', id: c.id, accept: false, note }) }}>{L('Refuse', 'ارفض')}</Button>
                </span>
              )}
            </div>
          ))}
          {d.collections.filter((c) => c.status !== 'PENDING').slice(0, 6).map((c) => (
            <p key={c.id} className="flex flex-wrap items-center gap-2 text-xs text-slate-500"><StatusPill tone={c.status === 'CONFIRMED' ? 'good' : 'bad'}>{c.status === 'CONFIRMED' ? L('Confirmed', 'اتأكدت') : L('Refused', 'مرفوضة')}</StatusPill>{c.child} · {c.amount} · {c.paidOn}{c.paymentId ? <a className="text-blue-700 underline" href={`/receipts/${c.paymentId}`} target="_blank" rel="noopener">{c.receipt}</a> : null}</p>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h3 className="font-bold text-slate-900">{L('Instructor arrival (QR in the hall)', 'وصول المدرب (QR في القاعة)')}</h3>
        {!d.places.length && <p className="text-slate-500">{L('This partner has no place.', 'الشريك ده مالوش مكان.')}</p>}
        {d.places.map((p) => <PlaceQr key={p.id} partnerId={partnerId} place={p} canEdit={canEdit} />)}
        {d.sessions.length > 0 && (
          <>
            <p className="text-xs text-slate-500">{L(`Last 30 days: ${d.sessions.length} session(s), ${d.noScan} with no scan (they still count), ${d.disputes} the partner disputes.`, `آخر 30 يوم: ${arCount(d.sessions.length, AR_NOUN.session)}، ${d.noScan} من غير تسجيل وصول (محسوبة برضه)، ${d.disputes} الشريك معترض عليها.`)}</p>
            <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
              <table className="w-full min-w-[520px] text-start text-xs">
                <thead className="bg-slate-50 text-slate-500"><tr><th className="p-2 text-start">{L('Day', 'اليوم')}</th><th className="p-2 text-start">{L('Group', 'الجروب')}</th><th className="p-2 text-start">{L('Session', 'الحصة')}</th><th className="p-2 text-start">{L('Arrived', 'الوصول')}</th><th className="p-2 text-start">{L('The partner says', 'الشريك بيقول')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {d.sessions.slice(0, 40).map((s) => (
                    <tr key={`${s.groupId}${s.day}`}>
                      <td className="p-2 whitespace-nowrap">{dayText(s.day)}</td><td className="p-2">{s.group}</td><td className="p-2 tabular-nums">{s.time ?? '—'}</td>
                      <td className="p-2">{s.flag === 'NO_SCAN' ? <StatusPill tone="wait">{L('No scan', 'من غير تسجيل')}</StatusPill> : <span className="tabular-nums">{s.scan} {s.flag === 'LATE' && <StatusPill tone="bad">{L('Late', 'متأخر')}</StatusPill>} <span className="text-slate-500">{s.by}</span></span>}</td>
                      <td className="p-2">{s.partnerSays === 'DISPUTE' ? <span className="text-rose-700">{s.note}</span> : s.partnerSays === 'OK' ? L('It happened', 'اتعملت') : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {canEdit && d.places.length > 0 && (
        <section className="space-y-2">
          {!issue ? <Button size="sm" variant="outline" onClick={() => setIssue({ campusId: d.places[0].id, topic: '', text: '' })}>{L('Report a problem in the place', 'بلّغ عن مشكلة في المكان')}</Button> : (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              <div className="flex flex-wrap gap-2">
                <select className="h-9 rounded-md border border-slate-300 bg-white px-2" value={issue.campusId} onChange={(e) => setIssue({ ...issue, campusId: e.target.value })}>{d.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
                <select className="h-9 rounded-md border border-slate-300 bg-white px-2" value={issue.topic} onChange={(e) => setIssue({ ...issue, topic: e.target.value })}><option value="">{L('What is it about?', 'في إيه؟')}</option>{d.issueTopics.map((t) => <option key={t} value={t}>{L(TOPIC_LABELS[t].en, TOPIC_LABELS[t].ar)}</option>)}</select>
              </div>
              <Input value={issue.text} onChange={(e) => setIssue({ ...issue, text: e.target.value })} maxLength={500} placeholder={L('Describe it in a line', 'اوصفها في سطر')} />
              <div className="flex gap-2">
                <Button size="sm" disabled={act.isPending || !issue.topic || issue.text.trim().length < 5} onClick={() => act.mutate({ action: 'issue', ...issue })}>{L('Send to the place', 'ابعت للمكان')}</Button>
                <Button size="sm" variant="outline" onClick={() => setIssue(null)}>{L('Cancel', 'إلغاء')}</Button>
              </div>
            </div>
          )}
        </section>
      )}

      {canManage && !rules && <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900" onClick={() => setRules(d.settings)}><Settings2 className="h-3.5 w-3.5" />{L('Rules (all partners)', 'القواعد (لكل الشركاء)')}</button>}
      {rules && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <div className="flex flex-wrap gap-3">
            {num('cancelPerMonth', L('Sessions a partner may cancel a month', 'حصص الشريك يقدر يلغيها في الشهر'))}
            {num('noticeHours', L('Less notice than (hours) = urgent', 'أقل من (ساعة) قبل الحصة = عاجل'))}
            {num('arrivalWindowMinutes', L('Arrival scan window (minutes)', 'مدى تسجيل الوصول (دقيقة)'))}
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
