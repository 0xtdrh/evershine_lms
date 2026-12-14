'use client'

/**
 * Partners B2 (staff): what waits for us on a partner's money — objections from the portal, transfer pictures to check,
 * late statements (the owner may stop new groups), and the rules (how many days before a statement approves itself…).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Settings2 } from 'lucide-react'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { methodLabel } from '@/lib/fees/method-label'
import { notify } from '@/lib/notify'
import type { MoneySettings } from '@/lib/partner-portal/money-rules'

export interface StaffMoney {
  objections: { id: string; statementId: string; number: string; text: string; open: boolean; answer: string | null; by: string; at: string }[]
  proofs: { id: string; statementId: string; number: string; amount: number; method: string; paidOn: string; reference: string | null; fileName: string; status: string; note: string | null; by: string }[]
  shared: Record<string, { sharedAt: string | null; autoApproveOn: string | null; auto: boolean }>
  late: { id: string; number: string; days: number; rest: number }[]
  blockSuggested: boolean; newGroupsBlockedAt: string | null; settings: MoneySettings
}
export const moneyKey = (partnerId: string) => ['partner-money', partnerId]
export const useStaffMoney = (partnerId: string) => useQuery({ queryKey: moneyKey(partnerId), queryFn: () => fetchApi<StaffMoney>(`/api/partners/${partnerId}/money`) })
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`

export function PartnerMoneyPanel({ partnerId, canApprove, canCreate = false, owner }: { partnerId: string; canApprove: boolean; canCreate?: boolean; owner: boolean }) {
  const qc = useQueryClient()
  const { data: d } = useStaffMoney(partnerId)
  const [rules, setRules] = useState<MoneySettings | null>(null)
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/partners/${partnerId}/money`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setRules(null); qc.invalidateQueries({ queryKey: moneyKey(partnerId) }); qc.invalidateQueries({ queryKey: ['partner-statements', partnerId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!d) return null
  const openObjections = d.objections.filter((o) => o.open)
  const pending = d.proofs.filter((p) => p.status === 'PENDING')
  const num = (k: keyof MoneySettings, label: string) => rules && (
    <label className="text-xs text-slate-600">{label}
      <Input type="number" className="mt-1 h-9 w-24" value={Number(rules[k])} onChange={(e) => setRules({ ...rules, [k]: Number(e.target.value) })} />
    </label>
  )
  const tick = (k: 'autoStatements' | 'autoShare', label: string) => rules && (
    <label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={rules[k]} onChange={(e) => setRules({ ...rules, [k]: e.target.checked })} />{label}</label>
  )
  return (
    <div className="space-y-2">
      {d.newGroupsBlockedAt && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-rose-800">
          <span>{L('New groups are stopped at this partner (late money).', 'الجروبات الجديدة موقوفة عند الشريك ده (فلوس متأخرة).')}</span>
          {owner && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: 'block', blocked: false })}>{L('Allow new groups again', 'اسمح بالجروبات الجديدة تاني')}</Button>}
        </div>
      )}
      {d.late.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <p className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-4 w-4" />{L('Late statements', 'كشوف متأخرة')}</p>
          <ul className="mt-1 space-y-0.5">{d.late.map((l) => <li key={l.id} className="flex flex-wrap gap-x-2"><bdi className="font-semibold tabular-nums">{l.number}</bdi><bdi>{egp(l.rest)}</bdi><bdi>{L(`${l.days} day(s) late`, `متأخر ${arCount(l.days, AR_NOUN.day)}`)}</bdi></li>)}</ul>
          {owner && d.blockSuggested && !d.newGroupsBlockedAt && (
            <Button size="sm" variant="outline" className="mt-2" disabled={act.isPending} onClick={async () => (await ask(L('Stop new groups at this partner until it pays? Running groups continue.', 'توقف الجروبات الجديدة عند الشريك ده لحد ما يدفع؟ الجروبات الشغالة بتكمّل.'))) && act.mutate({ action: 'block', blocked: true })}>{L('Stop new groups', 'وقّف الجروبات الجديدة')}</Button>
          )}
        </div>
      )}
      {openObjections.map((o) => (
        <div key={o.id} className="rounded-lg border border-rose-200 bg-white p-3">
          <p className="font-semibold text-slate-900">{L('Objection on', 'اعتراض على')} {o.number} <span className="font-normal text-slate-500">· {o.by}</span></p>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{o.text}</p>
          {canApprove && <Button size="sm" className="mt-2" disabled={act.isPending} onClick={async () => { const answer = await askText(L('Your answer (the partner reads it). Fix the statement first if needed.', 'ردّك (الشريك هيقراه). صلّح الكشف الأول لو محتاج.')); if (answer?.trim()) act.mutate({ action: 'answer', objectionId: o.id, answer }) }}>{L('Answer', 'رد')}</Button>}
        </div>
      ))}
      {pending.map((p) => (
        <div key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-indigo-200 bg-white p-3">
          <div className="min-w-0">
            <p className="font-semibold text-slate-900">{L('Transfer picture', 'صورة تحويل')} · {p.number}</p>
            <p className="text-slate-600">{egp(p.amount)} · {L(p.method, methodLabel(p.method, 'ar'))} · {L(shortDay(p.paidOn, false), shortDay(p.paidOn, true))}{p.reference ? ` · ${p.reference}` : ''} · {p.by}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a href={`/api/partners/${partnerId}/money/proof/${p.id}`} target="_blank" rel="noopener"><Button size="sm" variant="outline">{L('Open the picture', 'افتح الصورة')}</Button></a>
            {canApprove && <Button size="sm" disabled={act.isPending} onClick={async () => (await ask(L(`Record ${p.amount} EGP as received on ${p.number}?`, `تسجّل ${p.amount} ج.م كمبلغ مستلم على ${p.number}؟`))) && act.mutate({ action: 'proof.decide', proofId: p.id, accept: true })}>{L('Received', 'اتستلمت')}</Button>}
            {canApprove && <Button size="sm" variant="ghost" className="text-rose-600" disabled={act.isPending} onClick={async () => { const note = await askText(L('Why is it refused? (the partner reads it)', 'ليه مرفوضة؟ (الشريك هيقراه)')); if (note?.trim()) act.mutate({ action: 'proof.decide', proofId: p.id, accept: false, note }) }}>{L('Refuse', 'ارفض')}</Button>}
          </div>
        </div>
      ))}
      {d.proofs.filter((p) => p.status !== 'PENDING').slice(0, 3).map((p) => (
        <p key={p.id} className="flex items-center gap-2 text-xs text-slate-500"><StatusPill tone={p.status === 'ACCEPTED' ? 'good' : 'bad'}>{p.status === 'ACCEPTED' ? L('Received', 'اتستلمت') : L('Refused', 'مرفوضة')}</StatusPill>{p.number} · {egp(p.amount)} · {p.paidOn}</p>
      ))}
      {canCreate && <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: 'monthly' })}>{L("Make last month's statement now", 'اعمل كشف الشهر اللي فات دلوقتي')}</Button>}
      {canApprove && !rules && <button type="button" className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900" onClick={() => setRules(d.settings)}><Settings2 className="h-3.5 w-3.5" />{L('Statement rules (all partners)', 'قواعد الكشوف (لكل الشركاء)')}</button>}
      {rules && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          {tick('autoStatements', L('Make the monthly statement automatically (first days of the month)', 'اعمل كشف الشهر لوحده (أول أيام الشهر)'))}
          {tick('autoShare', L('Show it to the partner at once', 'اعرضه على الشريك على طول'))}
          <div className="flex flex-wrap gap-3">
            {num('autoApproveDays', L('Days to object before it is approved', 'أيام الاعتراض قبل الاعتماد'))}
            {num('lateRemindDays', L('Remind a late partner after (days)', 'ذكّر الشريك المتأخر بعد (يوم)'))}
            {num('blockAfterDays', L('Ask the owner to stop new groups after (days)', 'اسأل المالك عن وقف الجروبات بعد (يوم)'))}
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

/** On a draft: «send to the partner» (it sees it in the portal and may object), or the day it approves itself. */
export function ShareLine({ partnerId, statementId, canSend }: { partnerId: string; statementId: string; canSend: boolean }) {
  const qc = useQueryClient()
  const { data: d } = useStaffMoney(partnerId)
  const share = useMutation({
    mutationFn: () => fetchApi(`/api/partners/${partnerId}/money`, { method: 'POST', body: JSON.stringify({ action: 'share', statementId }) }),
    onSuccess: () => { notify.success(L('The partner now sees it in the portal', 'الشريك دلوقتي شايفه في البوابة')); qc.invalidateQueries({ queryKey: moneyKey(partnerId) }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const s = d?.shared[statementId]
  if (!d) return null
  if (s?.sharedAt) return <span className="self-center text-xs text-slate-500">{L(`The partner sees it · approves itself on ${s.autoApproveOn ?? '—'} with no objection`, `الشريك شايفه · هيتعتمد لوحده يوم ${s.autoApproveOn ?? '—'} لو مفيش اعتراض`)}</span>
  return canSend ? <Button size="sm" variant="outline" disabled={share.isPending} onClick={() => share.mutate()}>{L('Send to the partner to review', 'ابعته للشريك يراجعه')}</Button> : null
}
