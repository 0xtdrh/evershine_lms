'use client'

/** 6-8: the registration report — funnel (where people stop), bookings by source, forms, tests, gifts, guarantee, CRM speed. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'

type R = {
  funnel: { started: number; step2: number; step3: number; done: number; donePct: number }
  funnelBySource: { key: string; count: number }[]
  bookings: { total: number; confirmed: number; bySource: { key: string; count: number }[] }
  forms: number; website: number
  tests: { id: string; titleEn: string; titleAr: string; started: number; finished: number }[]
  gifts: { total: number; fromAccounts: number; fromWebsite: number; finished: number }
  guarantee: { total: number; happy: number; change: number; unhappy: number; refunded: number }
  crm: { newContacts: number; lateFirstContact: number }
}
const SRC: Record<string, [string, string]> = { REGISTER: ['Website registration', 'التسجيل من الموقع'], BRANCH_DESK: ['Branch desk', 'التسجيل في الفرع'], ACCOUNT: ['From the family account', 'من حساب العيلة'], GROUP_LINK: ['Group link', 'لينك جروب'], PARTNER: ['Partner', 'شريك'], DIRECT: ['Direct', 'مباشر'] }
const src = (k: string) => (SRC[k] ? L(SRC[k][0], SRC[k][1]) : k)

function Tile({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return <div className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-bold text-slate-900">{value}</p>{sub && <p className="text-xs text-slate-500">{sub}</p>}</div>
}

export default function RegistrationReportPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [days, setDays] = useState(30)
  const { data, isLoading } = useQuery({ queryKey: ['reg-report', days], queryFn: () => fetchApi<R>(`/api/reports/registration?days=${days}`), enabled: ready && can('crm', 'read') })
  if (ready && !can('crm', 'read')) return <AccessDenied title={L('Registration report', 'تقرير التسجيل')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const f = data?.funnel
  const bar = (n: number) => (f?.started ? Math.round((n / f.started) * 100) : 0)
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-slate-900">{L('Registration report', 'تقرير التسجيل')}</h1><p className="text-sm text-slate-500">{L('From the first visit to the first session.', 'من أول زيارة لحد أول حصة.')}</p></div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">{[7, 30, 90].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={`min-h-10 rounded-lg px-3 ${days === d ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{L(`${d} days`, `${d} يوم`)}</button>)}</div>
      </div>
      {isLoading || !data || !f ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <>
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-bold text-slate-900">{L('The 3 steps on the website — where people stop', 'الـ 3 خطوات على الموقع — الناس بتقف فين')}</h2>
            {([[L('Opened the page', 'فتحوا الصفحة'), f.started], [L('Reached «what and when?»', 'وصلوا «إيه وإمتى؟»'), f.step2], [L('Reached «confirm»', 'وصلوا «التأكيد»'), f.step3], [L('Registered', 'سجّلوا'), f.done]] as const).map(([k, n]) => (
              <div key={k} className="space-y-1">
                <p className="flex justify-between text-sm"><span>{k}</span><b>{n} <span className="font-normal text-slate-500">({bar(n)}%)</span></b></p>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${bar(n)}%` }} /></div>
              </div>
            ))}
            <p className="text-xs text-slate-500">{L('Visitors who typed a mobile and stopped get a CRM file and a call task after an hour.', 'اللي كتب موبايله ووقف بيتعمله ملف في متابعة العملاء ومهمة اتصال بعد ساعة.')}</p>
          </section>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Tile label={L('Bookings', 'حجوزات')} value={data.bookings.total} sub={L(`${data.bookings.confirmed} confirmed`, `${data.bookings.confirmed} اتأكدت`)} />
            <Tile label={L('Form answers', 'ردود فورمات')} value={data.forms} />
            <Tile label={L('Website requests', 'طلبات الموقع')} value={data.website} />
            <Tile label={L('New CRM contacts', 'عملاء جداد')} value={data.crm.newContacts} sub={L(`${data.crm.lateFirstContact} called late`, `${data.crm.lateFirstContact} اتكلّموا متأخر`)} />
          </div>
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-bold text-slate-900">{L('Bookings by where they came from', 'الحجوزات حسب جت منين')}</h2>
            {!data.bookings.bySource.length ? <p className="text-sm text-slate-400">—</p> : data.bookings.bySource.map((s) => <p key={s.key} className="flex justify-between text-sm"><span>{src(s.key)}</span><b>{s.count}</b></p>)}
          </section>
          <div className="grid gap-2 sm:grid-cols-2">
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">🧭 {L('Tests', 'الاختبارات')}</h2>
              {!data.tests.length ? <p className="text-sm text-slate-400">—</p> : data.tests.map((t) => <p key={t.id} className="flex justify-between gap-2 text-sm"><span className="truncate">{L(t.titleEn || t.titleAr, t.titleAr || t.titleEn)}</span><b className="shrink-0">{t.finished}/{t.started}</b></p>)}
            </section>
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
              <h2 className="font-bold text-slate-900">🎁 {L('Gift course', 'الكورس الهدية')}</h2>
              <p className="flex justify-between text-sm"><span>{L('From family accounts', 'من حسابات العائلات')}</span><b>{data.gifts.fromAccounts}</b></p>
              <p className="flex justify-between text-sm"><span>{L('From the website', 'من الموقع')}</span><b>{data.gifts.fromWebsite}</b></p>
              <p className="flex justify-between text-sm"><span>{L('Finished (got the code)', 'خلّصوا (خدوا الكود)')}</span><b>{data.gifts.finished}</b></p>
            </section>
          </div>
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-bold text-slate-900">🛡️ {L('First-session guarantee', 'ضمان أول حصة')}</h2>
            <div className="grid grid-cols-4 gap-2 text-center text-sm">{[['😊', data.guarantee.happy], ['🙂', data.guarantee.change], ['😕', data.guarantee.unhappy], [L('Refunded', 'اترجع'), data.guarantee.refunded]].map(([k, v], i) => <div key={i} className="rounded-xl bg-slate-50 p-2"><p>{k}</p><b>{v}</b></div>)}</div>
          </section>
        </>
      )}
    </div>
  )
}
