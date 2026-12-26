'use client'

/** Events batch 4 (S1237): one partner's events on its page — what it did, brought and earned, our score, and its logo. */
import { useRef } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ImagePlus, Loader2, PartyPopper } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { ask } from '@/components/ui/confirm-dialog'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { STATUS_TEXT, dayText } from '@/components/events/labels'
import { balanceText, roleText } from '@/components/events/partners/PartnersPanel'
import { LOGO_MAX, type EventPartnerRole } from '@/lib/events/partner-rules'

interface File_ {
  logo: string | null; score: number | null; why: { sign: '+' | '-' | '·'; en: string; ar: string }[]
  events: { id: string; title: { en: string; ar: string }; date: string | null; status: string; roles: EventPartnerRole[]; brought: number; booked: number; came: number; balance: number | null; statement: string | null; ourRating: number | null; theirRating: number | null; theirNote: string | null }[]
}

export function PartnerEventsTab({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['partner-events', partnerId]
  const pick = useRef<HTMLInputElement>(null)
  const { data: d, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<File_>(`/api/partners/${partnerId}/events`) })
  const logo = useMutation({
    mutationFn: (b: string | null) => fetchApi<{ logo: string | null }>(`/api/partners/${partnerId}/events`, { method: 'PUT', body: JSON.stringify({ logo: b }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message),
  })
  const choose = (f: File | undefined) => {
    if (!f) return
    if (f.size > LOGO_MAX) { notify.error(L('The logo is bigger than 1 MB', 'اللوجو أكبر من 1 ميجا')); return }
    const r = new FileReader()
    r.onload = () => logo.mutate(String(r.result))
    r.readAsDataURL(f)
  }
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  if (!d) return <p className="text-sm text-rose-700">{(error as Error)?.message}</p>
  return (
    <div className="space-y-3">
      <section className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {d.logo ? <img src={d.logo} alt={L('Logo', 'اللوجو')} className="keep-light h-20 w-28 rounded-xl bg-white object-contain p-1" /> : <span className="flex h-20 w-28 items-center justify-center rounded-xl bg-slate-100 text-xs text-slate-500">{L('No logo', 'مفيش لوجو')}</span>}
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm text-slate-600">{L('Shown on event pages, tickets, certificates and posters. PNG, JPG or WebP, up to 1 MB.', 'بيظهر على صفحة الفعالية والتذاكر والشهادات والبوسترات. PNG أو JPG أو WebP لحد 1 ميجا.')}</p>
          {canEdit && <div className="flex gap-2"><input ref={pick} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} /><Button size="sm" variant="outline" disabled={logo.isPending} onClick={() => pick.current?.click()}><ImagePlus className="me-1 h-4 w-4" /> {d.logo ? L('Change it', 'غيّره') : L('Add the logo', 'ضيف اللوجو')}</Button>{d.logo && <Button size="sm" variant="ghost" className="text-rose-700" onClick={async () => { if (await ask(L('Remove the logo?', 'تشيل اللوجو؟'), { danger: true })) logo.mutate(null) }}>{L('Remove', 'شيله')}</Button>}</div>}
        </div>
        {d.score !== null && <div className="text-center"><p className="text-3xl font-bold text-slate-900">{d.score}</p><p className="text-xs text-slate-500">{L('our score (they do not see it)', 'درجتنا (هو مش بيشوفها)')}</p></div>}
        {d.score !== null && d.why.length > 0 && <ul className="w-full space-y-0.5 text-xs">{d.why.map((w, i) => <li key={i} className={w.sign === '+' ? 'text-emerald-700' : w.sign === '-' ? 'text-rose-700' : 'text-slate-600'}>{w.sign === '·' ? '•' : w.sign} {L(w.en, w.ar)}</li>)}</ul>}
      </section>
      {!d.events.length && <ListEmpty icon={PartyPopper} title={L('No events with it yet', 'مفيش فعاليات معاه لسه')} hint={L('Open an event › Partners and add it.', 'افتح فعالية › تاب «الشركا» وضيفه.')} />}
      {d.events.map((e) => (
        <a key={e.id} href={`/dashboard/events?id=${e.id}&part=PARTNERS`} className="flex items-start justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-300">
          <span className="min-w-0"><b className="text-slate-900">{L(e.title.en, e.title.ar)}</b><span className="block text-xs text-slate-500">{e.date ? dayText(e.date) : ''} · {e.roles.map(roleText).join(' · ')}</span>
            <span className="block text-xs text-slate-600">{L(`brought ${e.booked}, came ${e.brought} (of ${e.came} in all)`, `جاب ${e.booked}، حضر منهم ${e.brought} (من ${e.came} في الكل)`)}{e.ourRating ? ` · ⭐ ${e.ourRating}/5` : ''}{e.theirRating ? ` · ${L('rated us', 'قيّمنا')} ${e.theirRating}/5` : ''}</span>
            {e.theirNote && <span className="block text-xs text-slate-500">«{e.theirNote}»</span>}
          </span>
          <span className="flex shrink-0 flex-col items-end gap-1 text-xs"><StatusPill status={e.status === 'PUBLISHED' ? 'ACTIVE' : e.status === 'DRAFT' ? 'PENDING' : e.status}>{STATUS_TEXT()[e.status]}</StatusPill>{e.balance !== null && <span className={e.balance >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{balanceText(e.balance)}</span>}{e.statement && <span dir="ltr" className="text-slate-500">{e.statement}</span>}</span>
        </a>
      ))}
    </div>
  )
}
