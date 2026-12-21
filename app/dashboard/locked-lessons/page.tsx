'use client'

/**
 * S966 + S970 (owner 14/12): the lessons closed for an unpaid platform fee.
 *  «Now»: who is closed or closes within 3 days — WhatsApp the parent, take the payment, or open a week.
 *  «Month»: how many paid after the warning and how many only after the lock.
 */
import { WaSend } from '@/components/whatsapp/WaSend'
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, LockOpen, MessageCircle, Wallet } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { cairoToday } from '@/lib/dates/cairo'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { askText } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import type { DeskLock } from '@/lib/fees-extra/lock-desk'
import type { LockOutcome } from '@/lib/fees-extra/rules'
import { MonthInput } from '@/components/ui/month-input'

const day = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' })
const waNumber = (p: string) => { const d = p.replace(/\D/g, '').replace(/^00/, ''); return /^01\d{9}$/.test(d) ? `2${d}` : d }

function Row({ r, onGrace, busy }: { r: DeskLock; onGrace: (r: DeskLock) => void; busy: boolean }) {
  const closed = r.state === 'LOCKED'
  const text = r.refunded
    ? L(`Hello ${r.guardian?.name ?? ''}, this is TechNova. The platform fee of ${r.name} was given back, so the lessons on the platform are closed. Would you like to open them again?`, `أهلاً ${r.guardian?.name ?? ''}، معاك TechNova. رسوم المنصة لـ ${r.name} رجعت، فالدروس على المنصة مقفولة. تحب نفتحها تاني؟`)
    : closed
    ? L(`Hello ${r.guardian?.name ?? ''}, this is TechNova. ${r.name}'s lessons on the platform are closed because the platform fee (${egp(r.amount)}) is not paid yet. They open by themselves once it is paid. Can we help?`, `أهلاً ${r.guardian?.name ?? ''}، معاك TechNova. دروس ${r.name} على المنصة مقفولة علشان رسوم المنصة (${egp(r.amount)}) لسه مااتدفعتش، وبتفتح لوحدها أول ما تتدفع. نقدر نساعد في حاجة؟`)
    : L(`Hello ${r.guardian?.name ?? ''}, this is TechNova. A reminder: ${r.name}'s platform fee (${egp(r.amount)}) is due on ${day(r.at)}; after that the lessons close until it is paid.`, `أهلاً ${r.guardian?.name ?? ''}، معاك TechNova. بنفكّر حضرتك إن رسوم المنصة لـ ${r.name} (${egp(r.amount)}) ميعادها ${day(r.at)}، وبعدها الدروس بتقفل لحد ما تتدفع.`)
  const log = () => fetchApi('/api/contact-logs', { method: 'POST', body: JSON.stringify({ studentId: r.studentId, guardianId: r.guardian?.id ?? null, channel: 'WHATSAPP', reason: 'PAYMENT', summary: `Platform fee reminder on WhatsApp (${r.amount} EGP). · تذكير برسوم المنصة على واتساب (${r.amount} ج.م).`, auto: true }) }).catch(() => undefined)
  return (
    <li data-testid="locked-row" className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/dashboard/students/${r.studentId}`} className="font-semibold text-slate-900 hover:underline">{r.name}</Link>
          <p className="mt-0.5 text-xs text-slate-500">{r.campus}{r.guardian ? ` · ${r.guardian.name}` : ''}</p>
        </div>
        <div className="text-end">
          <p className="font-bold text-slate-900">{egp(r.amount)}</p>
          {r.wallet > 0 && <p className="text-[11px] text-slate-500">{L(`wallet ${egp(r.wallet)}`, `المحفظة ${egp(r.wallet)}`)}</p>}
        </div>
      </div>
      <p className={`mt-2 inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${r.checking ? 'bg-sky-50 text-sky-800' : closed ? 'bg-rose-50 text-rose-800' : 'bg-amber-50 text-amber-800'}`}>
        {r.checking ? L('Receipt waiting to be checked', 'إيصال مستني المراجعة')
          : closed && r.refunded ? <><Lock className="h-3.5 w-3.5" aria-hidden />{L(`Fee given back on ${day(r.at)}`, `الرسوم رجعت يوم ${day(r.at)}`)}</>
          : closed ? <><Lock className="h-3.5 w-3.5" aria-hidden />{L(`Closed since ${day(r.at)}`, `مقفول من ${day(r.at)}`)}</>
          : r.daysLeft <= 0 ? L('Closes today', 'بيقفل النهارده') : r.daysLeft === 1 ? L('Closes tomorrow', 'بيقفل بكرة') : L(`Closes on ${day(r.at)}`, `بيقفل يوم ${day(r.at)}`)}
        {r.grace && !closed ? ` · ${L('opened by staff', 'مفتوح من عندنا')}` : ''}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:flex">
        {r.checking
          ? <Link href="/dashboard/wallet" className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-sky-600 px-4 text-xs font-bold text-white">{L('Check the receipt', 'راجع الإيصال')}</Link>
          : <>
            {r.guardian && <WaSend href={`https://wa.me/${waNumber(r.guardian.phone)}?text=${encodeURIComponent(text)}`} studentId={r.studentId} onSent={log} className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-bold text-white hover:bg-emerald-700"><MessageCircle className="h-4 w-4" aria-hidden />{L('WhatsApp', 'واتساب')}</WaSend>}
            <Button variant="outline" className="h-10 gap-1.5 rounded-xl text-xs" disabled={busy} onClick={() => onGrace(r)}><LockOpen className="h-4 w-4" aria-hidden />{r.opened > 0 ? L('Open another week', 'افتح أسبوع تاني') : L('Open for a week', 'افتح له أسبوع')}</Button>
            <Link href={`/dashboard/students/${r.studentId}`} className="col-span-2 inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-4 text-xs font-semibold text-slate-700 hover:bg-slate-50"><Wallet className="h-4 w-4" aria-hidden />{r.refunded ? L('Add the fee again', 'ضيف الرسوم تاني') : L('Take the payment', 'سجّل الدفع')}</Link>
          </>}
      </div>
    </li>
  )
}

function Now() {
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['locked-lessons'], queryFn: () => fetchApi<{ rows: DeskLock[] }>('/api/locked-lessons'), retry: false })
  const grace = useMutation({
    mutationFn: ({ id, reason }: { id: string; reason: string }) => fetchApi(`/api/students/${id}/fees/grace`, { method: 'POST', body: JSON.stringify({ reason }) }),
    onSuccess: () => { notify.success(L('Open for a week — the family was told', 'اتفتحت أسبوع — والعيلة اتبلّغت')); qc.invalidateQueries({ queryKey: ['locked-lessons'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const ask = async (r: DeskLock) => {
    const reason = await askText(L(`Open ${r.name}'s lessons for a week? Write the reason.`, `تفتح دروس ${r.name} أسبوع؟ اكتب السبب.`), { placeholder: L('e.g. they pay at the end of the month', 'مثلاً: هيدفعوا آخر الشهر'), min: 3, yes: L('Open for a week', 'افتح أسبوع') })
    if (reason) grace.mutate({ id: r.studentId, reason })
  }
  if (isLoading) return <PageSkeleton />
  if (error || !data) return <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{error instanceof Error ? error.message : L('Could not load', 'ماتحمّلتش')}</p>
  const closed = data.rows.filter((r) => r.state === 'LOCKED'), soon = data.rows.filter((r) => r.state === 'SOON')
  if (!data.rows.length) return <p className="py-10 text-center text-sm text-slate-500">{L('Nobody’s lessons are closed, and nobody’s close in the next 3 days. 🎉', 'مفيش حد دروسه مقفولة، ولا حد هتقفل في الـ 3 أيام الجايين. 🎉')}</p>
  const Part = ({ title, rows }: { title: string; rows: DeskLock[] }) => rows.length === 0 ? null : (
    <section className="space-y-2">
      <h2 className="text-sm font-bold text-slate-700">{title} ({rows.length})</h2>
      <ul className="grid gap-2 lg:grid-cols-2">{rows.map((r) => <Row key={r.studentId} r={r} onGrace={ask} busy={grace.isPending} />)}</ul>
    </section>
  )
  return <div className="space-y-5"><Part title={L('Closed now', 'مقفولين دلوقتي')} rows={closed} /><Part title={L('Close within 3 days', 'هيقفلوا خلال 3 أيام')} rows={soon} /></div>
}

interface Month { month: string; total: number; counts: Record<LockOutcome, { count: number; amount: number }>; opened: number; avgLockedDays: number | null }

function MonthReport() {
  const [ym, setYm] = useState(cairoToday().slice(0, 7))
  const { data } = useQuery({ queryKey: ['locked-lessons', ym], queryFn: () => fetchApi<Month>(`/api/locked-lessons?month=${ym}`), enabled: /^\d{4}-\d{2}$/.test(ym), retry: false })
  const lines: [LockOutcome, string, string, string][] = [
    ['EARLY', L('Paid before any warning', 'دفعوا من غير تنبيه'), L('more than 3 days before the date', 'قبل الميعاد بأكتر من 3 أيام'), 'bg-emerald-500'],
    ['AFTER_WARNING', L('Paid after the warning', 'دفعوا بعد التنبيه'), L('in the last 3 days, before the lessons closed', 'في آخر 3 أيام، وقبل ما الدروس تقفل'), 'bg-sky-500'],
    ['AFTER_LOCK', L('Paid after the lock', 'دفعوا بعد القفل'), data?.avgLockedDays != null ? L(`closed ${data.avgLockedDays} days on average`, `فضلت مقفولة ${arCount(Math.max(1, Math.round(data.avgLockedDays)), AR_NOUN.day)} في المتوسط`) : L('the lessons were closed first', 'الدروس قفلت الأول'), 'bg-amber-500'],
    ['LOCKED', L('Still closed', 'لسه مقفولين'), L('not paid until now', 'مادفعوش لحد دلوقتي'), 'bg-rose-500'],
    ['WAITING', L('Not due yet', 'ميعادهم لسه ماجاش'), L('or opened by staff for a week', 'أو مفتوحين من عندنا أسبوع'), 'bg-slate-400'],
    ['REFUNDED', L('Given back', 'فلوسهم رجعت'), L('the lessons closed with the refund', 'الدروس قفلت مع الاسترداد'), 'bg-violet-500'],
  ]
  return (
    <div className="space-y-3">
      <MonthInput className="h-10 w-44" value={ym} onChange={setYm} />
      {!data ? <PageSkeleton /> : data.total === 0 ? <p className="py-10 text-center text-sm text-slate-500">{L('No platform fees were due in this month.', 'مفيش رسوم منصة كان ميعادها في الشهر ده.')}</p> : (
        <>
          <p className="text-sm text-slate-600">{L(`Platform fees due in this month: ${data.total}`, `رسوم منصة ميعادها الشهر ده: ${data.total}`)}{data.opened ? ` · ${L(`opened by staff: ${data.opened}`, `اتفتح لهم من عندنا: ${data.opened}`)}` : ''}</p>
          <ul className="space-y-2" data-testid="lock-month">
            {lines.map(([k, title, hint, color]) => {
              const c = data.counts[k], pct = Math.round((c.count / data.total) * 100)
              return (
                <li key={k} data-k={k} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
                  <div className="flex items-center justify-between gap-2"><span className="font-semibold text-slate-900">{title}</span><span className="font-bold text-slate-900">{c.count} <span className="text-xs font-normal text-slate-500">({pct}%)</span></span></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${color}`} style={{ width: `${pct}%` }} /></div>
                  <p className="mt-1.5 flex justify-between gap-2 text-xs text-slate-500"><span>{hint}</span><span>{egp(c.amount)}</span></p>
                </li>
              )
            })}
          </ul>
        </>
      )}
    </div>
  )
}

export default function LockedLessonsPage() {
  const { dir } = useI18n()
  const [tab, setTab] = useUrlTab()
  return (
    <div dir={dir}>
      <PageFrame>
        <PageHeader icon={Lock} title={L('Closed lessons', 'الدروس المقفولة')} help={L('Students whose lessons on the platform are closed because the platform fee is not paid, or close within 3 days. They open by themselves after the payment.', 'الطلاب اللي دروسهم على المنصة مقفولة علشان رسوم المنصة مااتدفعتش، أو هتقفل خلال 3 أيام. بتفتح لوحدها بعد الدفع.')} />
        <Tabs value={tab ?? 'now'} onValueChange={setTab}>
          <TabsList><TabsTrigger value="now">{L('Now', 'دلوقتي')}</TabsTrigger><TabsTrigger value="month">{L('The month in numbers', 'الشهر بالأرقام')}</TabsTrigger></TabsList>
          <TabsContent value="now" className="mt-4"><Now /></TabsContent>
          <TabsContent value="month" className="mt-4"><MonthReport /></TabsContent>
        </Tabs>
      </PageFrame>
    </div>
  )
}
