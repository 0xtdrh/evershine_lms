'use client'

/**
 * Batch B (owner 5/12, c02): reception mode — one big search for the front desk (mobile, name, registration number, or
 * scan the card), then each child with the next session, today's attendance, what is due and the wallet, and big buttons:
 * attendance, take money (family invoice), WhatsApp, new booking. Made for a tablet / phone.
 */
import { Thumb } from '@/components/ui/thumb'
import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { CalendarCheck, MessageCircle, QrCode, Search, UserPlus, Wallet } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n, dayName } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import QRScannerModal from '@/components/QRScannerModal'
import { whatsappLink } from '@/lib/messages/render'

type Child = {
  id: string; name: string; reg: string | null; photo: string | null
  parent: { id: string; name: string; phone: string } | null
  next: { groupId: string; group: string; date: string; time: string; mode: string } | null
  today: { groupId: string; group: string; status: string }[]
  todaySessions: { groupId: string; group: string; time: string }[]
  due: number; late: number; wallet: number
}
const ST: Record<string, [string, string, string]> = {
  PRESENT: ['Present', 'حاضر', 'bg-emerald-100 text-emerald-800'], LATE: ['Late', 'متأخر', 'bg-amber-100 text-amber-800'],
  ABSENT: ['Absent', 'غايب', 'bg-rose-100 text-rose-800'], EXCUSED: ['Excused', 'بعذر', 'bg-slate-100 text-slate-700'],
}
const egp = (n: number) => `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`
const when = (d: string, t: string) => `${dayName(new Date(`${d}T12:00:00Z`).getUTCDay())} ${new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'UTC' })} · ${t}`

export default function ReceptionPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [text, setText] = useState('')
  const [q, setQ] = useState('')
  const [cam, setCam] = useState(false)
  const { data, isFetching, error } = useQuery({ queryKey: ['reception', q], queryFn: () => fetchApi<{ children: Child[] }>(`/api/reception?q=${encodeURIComponent(q)}`), enabled: q.length >= 2, retry: false })
  if (ready && !can('students', 'read')) return <AccessDenied title={L('Reception', 'الاستقبال')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const go = (v: string) => { setText(v); setQ(v.trim()) }
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4">
      <h1 className="text-xl font-bold text-slate-900">{L('Reception', 'الاستقبال')}</h1>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); go(text) }}>
        <input autoFocus data-testid="reception-search" className="h-14 flex-1 rounded-2xl border border-slate-300 px-4 text-lg" placeholder={L('Mobile, name, or registration number', 'الموبايل أو الاسم أو رقم القيد')} value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className="inline-flex h-14 items-center gap-2 rounded-2xl bg-slate-900 px-5 text-base font-semibold text-white" aria-label={L('Search', 'دوّر')}><Search className="h-5 w-5" /></button>
        <button type="button" onClick={() => setCam(true)} className="inline-flex h-14 items-center gap-2 rounded-2xl border border-slate-300 px-4" aria-label={L('Scan the card', 'امسح الكارنيه')}><QrCode className="h-6 w-6" /></button>
      </form>
      <QRScannerModal open={cam} onClose={() => setCam(false)} onDetected={(c) => { setCam(false); go(c) }} />
      {error && <p className="text-sm text-rose-600">{(error as Error).message}</p>}
      {isFetching && <p className="text-sm text-slate-500">{L('Searching…', 'بيدوّر…')}</p>}
      {data && !data.children.length && !isFetching && (
        <div className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
          {L('Nobody found.', 'مالقيناش حد.')}{' '}
          {can('family_accounts', 'create') && <Link href="/dashboard/register" className="font-semibold text-indigo-700 underline">{L('Register a new family', 'سجّل عيلة جديدة')}</Link>}
        </div>
      )}
      <div className="space-y-3" data-testid="reception-results">
        {data?.children.map((c) => {
          const wa = c.parent?.phone ? whatsappLink(c.parent.phone, L(`Hello ${c.parent.name}`, `أهلاً ${c.parent.name}`)) : null
          const attendGroup = c.todaySessions[0]?.groupId ?? c.next?.groupId
          return (
            <section key={c.id} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="reception-child">
              <div className="flex items-center gap-3">
                {c.photo ? <Thumb src={c.photo} size={56} alt="" className="h-14 w-14 rounded-full object-cover" /> : <div className="flex h-14 w-14 items-center justify-center rounded-full bg-slate-100 text-xl font-bold text-slate-500">{c.name.slice(0, 1)}</div>}
                <div className="min-w-0 flex-1">
                  <Link href={`/dashboard/students/${c.id}`} className="block truncate text-lg font-bold text-slate-900">{c.name}</Link>
                  <p className="truncate text-xs text-slate-500">{[c.reg, c.parent?.name, c.parent?.phone].filter(Boolean).join(' · ')}</p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{L('Next session', 'الحصة الجاية')}</p><p className="font-semibold text-slate-900">{c.next ? when(c.next.date, c.next.time) : '—'}</p>{c.next && <p className="truncate text-xs text-slate-500">{c.next.group}</p>}</div>
                <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{L('Today', 'النهارده')}</p>{c.today.length ? c.today.map((t) => <span key={t.groupId} className={`me-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${(ST[t.status] ?? ST.EXCUSED)[2]}`}>{L((ST[t.status] ?? ST.EXCUSED)[0], (ST[t.status] ?? ST.EXCUSED)[1])}</span>) : <p className="font-semibold text-slate-900">{c.todaySessions.length ? L('Not marked yet', 'لسه ماتسجلش') : L('No session', 'مفيش حصة')}</p>}</div>
                <div className={`rounded-xl p-2 ${c.late ? 'bg-rose-50' : 'bg-slate-50'}`}><p className="text-xs text-slate-500">{L('Due', 'المطلوب')}</p><p className={`font-semibold ${c.late ? 'text-rose-700' : 'text-slate-900'}`}>{egp(c.due)}</p>{c.late > 0 && <p className="text-xs text-rose-700">{L(`${c.late} late`, `${c.late} متأخر`)}</p>}</div>
                <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{L('Wallet', 'المحفظة')}</p><p className="font-semibold text-slate-900">{egp(c.wallet)}</p></div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {attendGroup && <Link href={`/dashboard/attendance/sections?classSectionId=${attendGroup}`} className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white"><CalendarCheck className="h-5 w-5" />{L('Attendance', 'الحضور')}</Link>}
                {can('fees', 'read') && <Link href={`/dashboard/family-invoice?studentId=${c.id}`} className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white"><Wallet className="h-5 w-5" />{L('Take money', 'استلم فلوس')}</Link>}
                {wa && <a href={wa} target="_blank" rel="noreferrer" className="flex min-h-14 items-center justify-center gap-2 rounded-xl bg-green-600 px-3 text-sm font-semibold text-white"><MessageCircle className="h-5 w-5" />WhatsApp</a>}
                {can('family_accounts', 'create') && <Link href="/dashboard/register" className="flex min-h-14 items-center justify-center gap-2 rounded-xl border border-slate-300 px-3 text-sm font-semibold text-slate-800"><UserPlus className="h-5 w-5" />{L('New booking', 'حجز جديد')}</Link>}
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
