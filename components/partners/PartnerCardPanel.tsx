'use client'

/**
 * Partners B4 (staff): the partner's one-page card — health (colour + reasons), key numbers, renewal, what it brings
 * in (money right only), its area + exclusivity, the transport allowance per place, the contract draft and the orderly ending.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, CircleAlert, FileText, HeartPulse, XCircle } from 'lucide-react'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { cairoToday } from '@/lib/dates/cairo'
import { L } from '@/lib/i18n/client'
import { formatDateL } from '@/lib/i18n/money'
import { notify } from '@/lib/notify'
import { COLOUR_LABELS, type Colour, type EndStep, type Reason } from '@/lib/partners/health-rules'

interface Card {
  partner: { id: string; name: string; active: boolean; area: string | null; exclusive: boolean; manager: string | null }
  health: { score: number; colour: Colour; reasons: Reason[] }
  facts: { activeGroups: number; attendancePct: number | null; lateDays: number; openIssues: number }
  students: number
  renewal: { id: string; title: string; endDate: string; daysLeft: number } | null
  places: { id: string; name: string; transport: number }[]
  profit: { months: number; income: number; cost: number; net: number; marginPct: number | null; rough: boolean; sessions: number; parts: { familyIncome: number; fromPartner: number; toPartner: number; instructorCost: number; transport: number } } | null
  held: number | null
  areas: string[]
}
interface Ending { active: boolean; steps: EndStep[]; canClose: boolean; accounts: number }
const TONE: Record<Colour, 'good' | 'wait' | 'bad'> = { GREEN: 'good', YELLOW: 'wait', RED: 'bad' }
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })} ${L('EGP', 'ج.م')}`

/**
 * Who is owed what for the trips of a month. The report existed on the server only: nobody could open it (final test 14/12).
 * Paying it is a normal pay adjustment of the instructor.
 */
function TransportReport({ partnerId }: { partnerId: string }) {
  const [ym, setYm] = useState(() => cairoToday().slice(0, 7))
  const { data: r, isLoading, error } = useQuery({
    queryKey: ['partner-transport', partnerId, ym],
    queryFn: () => fetchApi<{ rows: { teacherId: string; name: string; trips: number; amount: number }[]; total: number }>(`/api/partners/health?transport=${ym}&partner=${partnerId}`),
    enabled: /^\d{4}-\d{2}$/.test(ym),
  })
  return (
    <div className="mt-3 rounded-xl border border-slate-200 bg-white p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold text-slate-900">{L('Transport report', 'تقرير الانتقالات')}</h4>
        <Input type="month" value={ym} max={cairoToday().slice(0, 7)} onChange={(e) => setYm(e.target.value)} aria-label={L('Month', 'الشهر')} className="h-9 w-40" />
      </div>
      {error ? <p className="mt-2 text-sm text-rose-700">{error.message}</p>
        : isLoading || !r ? <p className="mt-2 text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
        : !r.rows.length ? <p className="mt-2 text-sm text-slate-500">{L('No trips to this partner in this month.', 'مفيش مشاوير للشريك ده في الشهر ده.')}</p>
        : (
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {r.rows.map((x) => (
              <li key={x.teacherId} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 text-slate-800">{x.name} <span className="text-xs text-slate-500">· {L(`${x.trips} trip(s)`, arCount(x.trips, AR_NOUN.trip))}</span></span>
                <span className="shrink-0 tabular-nums text-slate-900">{egp(x.amount)}</span>
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 py-2 font-bold"><span>{L('Total', 'الإجمالي')}</span><span className="tabular-nums">{egp(r.total)}</span></li>
          </ul>
        )}
    </div>
  )
}

export function PartnerCardPanel({ partnerId, canEdit, canManage }: { partnerId: string; canEdit: boolean; canManage: boolean }) {
  const qc = useQueryClient()
  const { data: d, isLoading } = useQuery({ queryKey: ['partner-card', partnerId], queryFn: () => fetchApi<Card>(`/api/partners/${partnerId}/health`) })
  const [ending, setEnding] = useState(false)
  const end = useQuery({ queryKey: ['partner-ending', partnerId], queryFn: () => fetchApi<Ending>(`/api/partners/${partnerId}/health?ending=1`), enabled: ending })
  const [area, setArea] = useState<{ area: string; exclusive: boolean } | null>(null)
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/partners/${partnerId}/health`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setArea(null); qc.invalidateQueries({ queryKey: ['partner-card', partnerId] }); qc.invalidateQueries({ queryKey: ['partner-ending', partnerId] }); qc.invalidateQueries({ queryKey: ['partner', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !d) return <p className="py-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const h = d.health

  return (
    <div className="space-y-5">
      {/* health first: the one thing to look at */}
      <div className="rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <HeartPulse className="h-5 w-5 text-slate-500" />
          <p className="text-2xl font-bold tabular-nums text-slate-900">{h.score}</p>
          <StatusPill tone={TONE[h.colour]}>{L(COLOUR_LABELS[h.colour].en, COLOUR_LABELS[h.colour].ar)}</StatusPill>
          {!d.partner.active && <StatusPill tone="off">{L('Closed', 'مقفول')}</StatusPill>}
          {d.partner.manager && <span className="text-xs text-slate-500">{L('Looked after by', 'المسؤول عنه')}: {d.partner.manager}</span>}
        </div>
        {h.reasons.length ? (
          <ul className="mt-3 space-y-1 text-sm text-slate-700">{h.reasons.map((r) => <li key={r.key} className="flex items-center gap-2"><CircleAlert className="h-4 w-4 shrink-0 text-amber-600" />{L(r.en, r.ar)}</li>)}</ul>
        ) : <p className="mt-2 text-sm text-emerald-700">{L('Nothing needs attention.', 'مفيش حاجة محتاجة متابعة.')}</p>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [L('Running groups', 'جروبات شغّالة'), String(d.facts.activeGroups)],
          [L('Students', 'طلاب'), String(d.students)],
          [L('Attendance (30 days)', 'الحضور (30 يوم)'), d.facts.attendancePct == null ? '—' : `${d.facts.attendancePct}%`],
          [L('Money late', 'فلوس متأخرة'), d.facts.lateDays ? L(`${d.facts.lateDays} day(s)`, `${arCount(d.facts.lateDays, AR_NOUN.day)}`) : L('none', 'مفيش')],
        ].map(([k, v]) => <div key={k} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="mt-1 text-xl font-bold tabular-nums text-slate-900">{v}</p></div>)}
      </div>

      {d.renewal && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          {d.renewal.daysLeft >= 0
            ? L(`The contract «${d.renewal.title}» ends in ${d.renewal.daysLeft} day(s) (${formatDateL(d.renewal.endDate)}). Prepare the renewal offer.`, `العقد «${d.renewal.title}» بيخلص بعد ${arCount(d.renewal.daysLeft, AR_NOUN.day)} (${formatDateL(d.renewal.endDate)}). جهّز عرض التجديد.`)
            : L(`The contract «${d.renewal.title}» ended on ${formatDateL(d.renewal.endDate)}.`, `العقد «${d.renewal.title}» خلص يوم ${formatDateL(d.renewal.endDate)}.`)}
          {' '}<Link href={`/reports/partner-contract/${partnerId}`} target="_blank" className="font-semibold underline">{L('Contract draft', 'مسودة العقد')}</Link>
        </div>
      )}

      {d.held != null && d.held > 0.009 && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-sm text-indigo-900">
          {L(`Family money this partner collected and still holds: ${egp(d.held)}. It is in its own account in «Accounts & cash» (not in the branch cash box) and goes down when it pays its statement.`, `فلوس أهالي الشريك ده حصّلها ولسه عنده: ${egp(d.held)}. موجودة في حساب باسمه في «الحسابات والخزن» (مش في خزنة الفرع)، وبتنزل لما يدفع كشف حسابه.`)}
        </div>
      )}

      {d.profit && (
        <div>
          <h3 className="text-base font-bold text-slate-900">{L(`What it brought in (last ${d.profit.months} months)`, `جاب كام (آخر ${d.profit.months} شهور)`)}</h3>
          <div className="mt-2 grid grid-cols-3 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{L('Income', 'الدخل')}</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{egp(d.profit.income)}</p></div>
            <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{L('Cost', 'التكلفة')}</p><p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{egp(d.profit.cost)}</p></div>
            <div className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{L('Left', 'الباقي')}</p><p className={`mt-1 text-lg font-bold tabular-nums ${d.profit.net < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{egp(d.profit.net)}{d.profit.marginPct != null && <span className="ms-1 text-xs font-normal text-slate-500">{d.profit.marginPct}%</span>}</p></div>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            {L(`Families ${egp(d.profit.parts.familyIncome)} · from the partner ${egp(d.profit.parts.fromPartner)} · to the partner ${egp(d.profit.parts.toPartner)} · instructors ${egp(d.profit.parts.instructorCost)} · transport ${egp(d.profit.parts.transport)} · ${d.profit.sessions} session(s).`, `من الأهالي ${egp(d.profit.parts.familyIncome)} · من الشريك ${egp(d.profit.parts.fromPartner)} · للشريك ${egp(d.profit.parts.toPartner)} · مدربين ${egp(d.profit.parts.instructorCost)} · انتقالات ${egp(d.profit.parts.transport)} · ${arCount(d.profit.sessions, AR_NOUN.session)}.`)}
            {d.profit.rough && <> {L('Rough: some sessions have no per-session rate, their cost is not counted.', 'تقريبي: فيه حصص مالهاش سعر بالحصة، تكلفتها مش محسوبة.')}</>}
          </p>
        </div>
      )}

      <div>
        <h3 className="text-base font-bold text-slate-900">{L('Area', 'المنطقة')}</h3>
        {area ? (
          <div className="mt-2 flex flex-wrap items-end gap-2">
            <label className="text-xs text-slate-600">{L('Area', 'المنطقة')}
              <select value={area.area} onChange={(e) => setArea({ ...area, area: e.target.value })} className="mt-1 block h-10 rounded-md border border-slate-300 bg-white px-2 text-sm">
                <option value="">{L('— none —', '— من غير —')}</option>
                {[...new Set([...d.areas, ...(d.partner.area ? [d.partner.area] : [])])].map((a) => <option key={a} value={a}>{a}</option>)}
              </select>
            </label>
            <label className="flex h-10 items-center gap-2 text-sm text-slate-700"><input type="checkbox" checked={area.exclusive} onChange={(e) => setArea({ ...area, exclusive: e.target.checked })} />{L('Exclusive in this area (for its kind)', 'حصري في المنطقة دي (لنوعه)')}</label>
            <Button className="h-10" disabled={act.isPending} onClick={() => act.mutate({ action: 'area', area: area.area, exclusive: area.exclusive })}>{L('Save', 'احفظ')}</Button>
            <Button variant="outline" className="h-10" onClick={() => setArea(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        ) : (
          <p className="mt-1 text-sm text-slate-700">
            {d.partner.area ?? L('Not set', 'مش متحددة')}{d.partner.exclusive && <> · <b>{L('exclusive', 'حصري')}</b></>}
            {canEdit && <button className="ms-2 text-indigo-700 underline" onClick={() => setArea({ area: d.partner.area ?? '', exclusive: d.partner.exclusive })}>{L('Change', 'غيّر')}</button>}
          </p>
        )}
      </div>

      {d.places.length > 0 && (
        <div>
          <h3 className="text-base font-bold text-slate-900">{L('Instructor transport allowance (per trip)', 'بدل انتقال المدرب (لكل مشوار)')}</h3>
          <p className="text-xs text-slate-500">{L('One trip a day per place, whatever the number of sessions. 0 = none.', 'مشوار واحد في اليوم لكل مكان مهما كان عدد الحصص. 0 = مفيش.')}</p>
          <ul className="mt-2 divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
            {d.places.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="text-slate-800">{p.name}</span>
                <span className="flex items-center gap-2">
                  <span className="tabular-nums text-slate-900">{egp(p.transport)}</span>
                  {canEdit && <button className="text-indigo-700 underline" onClick={async () => { const v = await askText(L('Allowance per trip (EGP)', 'البدل لكل مشوار (جنيه)'), { value: String(p.transport), number: true }); if (v != null) act.mutate({ action: 'transport', campusId: p.id, amount: Number(v) }) }}>{L('Change', 'غيّر')}</button>}
                </span>
              </li>
            ))}
          </ul>
          {d.profit && d.places.some((p) => p.transport > 0) && <TransportReport partnerId={partnerId} />}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        <Link href={`/reports/partner-contract/${partnerId}`} target="_blank"><Button variant="outline"><FileText className="h-4 w-4" />{L('Contract draft (print)', 'مسودة العقد (طباعة)')}</Button></Link>
        {canManage && d.partner.active && <Button variant="outline" onClick={() => setEnding((v) => !v)}>{L('End the cooperation…', 'إنهاء التعاون…')}</Button>}
      </div>

      {ending && end.data && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-4">
          <h3 className="text-base font-bold text-rose-900">{L('Before closing this partner', 'قبل ما تقفل الشريك ده')}</h3>
          <ul className="mt-2 space-y-1 text-sm">
            {end.data.steps.map((s) => (
              <li key={s.key} className="flex items-start gap-2">
                {s.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> : <XCircle className={`mt-0.5 h-4 w-4 shrink-0 ${s.blocking ? 'text-rose-600' : 'text-amber-600'}`} />}
                <span className={s.done ? 'text-slate-500 line-through' : 'text-slate-800'}>{L(s.en, s.ar)}{!s.done && !s.blocking && <span className="text-xs text-slate-500"> · {L('does not block', 'مش بيمنع القفل')}</span>}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-600">{L(`Closing switches off its ${end.data.accounts} portal account(s) and its join link. Nothing is deleted.`, `القفل بيوقف ${end.data.accounts} حساب في البوابة ولينك الانضمام. مفيش حاجة بتتمسح.`)}</p>
          <Button className="mt-3 bg-rose-600 text-white hover:bg-rose-700" disabled={!end.data.canClose || act.isPending} onClick={async () => {
            const why = await askText(L('Why does the cooperation end?', 'ليه التعاون بينتهي؟'), { min: 5 })
            if (!why) return
            if (await ask(L('Close this partner? Its accounts are signed out now.', 'تقفل الشريك ده؟ حساباته هتخرج دلوقتي.'), { danger: true })) act.mutate({ action: 'close', reason: why })
          }}>{L('Close the partner', 'اقفل الشريك')}</Button>
        </div>
      )}
    </div>
  )
}
