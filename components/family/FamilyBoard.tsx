'use client'
/** 2-هـ (S2069): one row per family that needs us now, with every reason beside it. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { waHref } from '@/lib/ui/whatsapp'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { ListEmpty } from '@/components/ui/list-empty'
import { askText } from '@/components/ui/confirm-dialog'
import type { FamilyRow, Reason, ReasonKind } from '@/lib/family/board-rules'
import { Check, Loader2, Phone, Users } from 'lucide-react'

const KIND: Record<ReasonKind, { en: string; ar: string; cls: string }> = {
  CALL: { en: 'Call promised', ar: 'وعدنا نكلّمهم', cls: 'border-rose-200 bg-rose-50 text-rose-900' },
  RENEW_NO: { en: 'Not continuing', ar: 'مش هيكمّلوا', cls: 'border-rose-200 bg-rose-50 text-rose-900' },
  RISK: { en: 'At risk', ar: 'في خطر', cls: 'border-amber-200 bg-amber-50 text-amber-900' },
  TASK: { en: 'Customer task', ar: 'مهمة عميل', cls: 'border-sky-200 bg-sky-50 text-sky-900' },
  QUIET: { en: 'Not on the platform', ar: 'مابيفتحش المنصة', cls: 'border-slate-200 bg-slate-50 text-slate-700' },
}
const hrefOf = (r: Reason) => (r.kind === 'TASK' ? `/dashboard/crm/${r.ref}` : r.kind === 'RENEW_NO' ? '/dashboard/renewals' : r.kind === 'QUIET' ? '/dashboard/learning-follow-up' : r.kind === 'RISK' ? '/dashboard/crm?tab=risk' : r.studentId ? `/dashboard/students/${r.studentId}` : '#')
const dmy = (d: string) => d.split('-').reverse().slice(0, 2).join('/')

export function FamilyBoard() {
  useI18n()
  const qc = useQueryClient(), { can } = useMyPermissions()
  const [only, setOnly] = useState<ReasonKind | null>(null)
  const q = useQuery({ queryKey: ['family-board'], queryFn: () => fetchApi<{ rows: FamilyRow[]; counts: Record<string, number> }>('/api/family-board') })
  const done = useMutation({
    // one call answers everything we promised this family; what was said is written on each child's contact log
    mutationFn: async (f: { row: FamilyRow; text: string }) => {
      await fetchApi('/api/contact-logs', { method: 'POST', body: JSON.stringify({ studentId: f.row.reasons.find((r) => r.studentId)?.studentId ?? f.row.children[0].id, guardianId: f.row.guardianId, channel: 'CALL', reason: 'OTHER', summary: f.text }) })
      if (can('contact_logs', 'update')) for (const r of f.row.reasons) if (r.kind === 'CALL') await fetchApi(`/api/contact-logs/${r.ref}`, { method: 'PATCH', body: JSON.stringify({ followUpDone: true }) })
    },
    onSuccess: () => { notify.success(L('Written', 'اتسجّل')); void qc.invalidateQueries({ queryKey: ['family-board'] }); void qc.invalidateQueries({ queryKey: ['follow-ups'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (q.error) return <ListEmpty title={(q.error as Error).message} failed onRetry={() => q.refetch()} />
  if (!q.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
  if (!q.data.rows.length) return <ListEmpty icon={Users} title={L('No family needs you now', 'مفيش عيلة محتاجة حاجة دلوقتي')} />
  const rows = only ? q.data.rows.filter((r) => r.reasons.some((x) => x.kind === only)) : q.data.rows
  return (
    <div className="space-y-3" data-testid="family-board">
      <div className="flex flex-wrap gap-2">{(Object.keys(KIND) as ReasonKind[]).filter((k) => q.data!.counts[k]).map((k) => (
        <button key={k} type="button" aria-pressed={only === k} onClick={() => setOnly(only === k ? null : k)} className={`min-h-9 rounded-full border px-3 text-xs font-semibold ${only === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{L(KIND[k].en, KIND[k].ar)} {q.data!.counts[k]}</button>
      ))}</div>
      <ul className="space-y-2">{rows.map((f) => (
        <li key={f.guardianId} className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0"><p className="font-semibold text-slate-900">{f.name}</p><p className="text-xs text-slate-500">{f.children.map((c, i) => <span key={c.id}>{i > 0 && '، '}<Link href={`/dashboard/students/${c.id}`} className="underline">{c.name}</Link></span>)} · <span dir="ltr">{f.phone}</span></p></div>
            <div className="flex gap-1.5">
              <a href={`tel:${f.phone}`} aria-label={L('Call', 'اتصل')} className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200"><Phone className="h-4 w-4" /></a>
              <a href={waHref(f.phone)} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-lg border border-slate-200 px-3 text-xs font-semibold">WhatsApp</a>
              {can('contact_logs', 'create') && <Button size="sm" className="h-10" disabled={done.isPending} onClick={async () => { const text = await askText(L('What did they say?', 'قالوا إيه؟')); if (text?.trim()) done.mutate({ row: f, text: text.trim() }) }}><Check className="me-1 h-4 w-4" />{L('Talked', 'كلمتهم')}</Button>}
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">{f.reasons.map((r, i) => <Link key={i} href={hrefOf(r)} className={`rounded-lg border px-2 py-1 text-xs ${KIND[r.kind].cls}`}><b>{L(KIND[r.kind].en, KIND[r.kind].ar)}</b>{r.on && ` · ${dmy(r.on)}`}{(L(r.text, r.textAr ?? r.text)) && ` · ${L(r.text, r.textAr ?? r.text)}`}</Link>)}</div>
        </li>
      ))}</ul>
    </div>
  )
}
