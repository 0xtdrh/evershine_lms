'use client'

/** 6-8: the registration report — funnel (where people stop), bookings by source, forms, tests, gifts, guarantee, CRM speed. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import type { StepStats } from '@/lib/register/follow'

type R = {
  funnel: { started: number; step2: number; step3: number; done: number; donePct: number }
  funnelBySource: { key: string; count: number }[]
  stops?: Record<string, StepStats>
  bookings: { total: number; confirmed: number; bySource: { key: string; count: number }[]; byCampaign?: { key: string; count: number }[] }
  forms: number; website: number
  tests: { id: string; titleEn: string; titleAr: string; started: number; finished: number }[]
  gifts: { total: number; fromAccounts: number; fromWebsite: number; finished: number }
  guarantee: { total: number; happy: number; change: number; unhappy: number; refunded: number }
  crm: { newContacts: number; lateFirstContact: number }
}
const SRC: Record<string, [string, string]> = { REGISTER: ['Website registration', 'التسجيل من الموقع'], BRANCH_DESK: ['Branch desk', 'التسجيل في الفرع'], ACCOUNT: ['From the family account', 'من حساب العيلة'], GROUP_LINK: ['Group link', 'لينك جروب'], PARTNER: ['Partner', 'شريك'], DIRECT: ['Direct', 'مباشر'] }
const src = (k: string) => (SRC[k] ? L(SRC[k][0], SRC[k][1]) : k)
/** د7: the website buttons that open the registration with ?src= (anything else = a campaign name, shown as it is). */
const BTN: Record<string, [string, string]> = { header: ['Website header «Register»', 'زرار «سجّل» في أعلى الموقع'], menu: ['Phone menu', 'قايمة الموبايل'], footer: ['Website footer', 'آخر الموقع'], families: ['«For my child» card', 'كارت «لابني/لبنتي»'], course: ['A course page', 'صفحة كورس'], register: ['Inside the registration', 'من جوّه التسجيل'] }
const btn = (k: string) => (BTN[k] ? L(BTN[k][0], BTN[k][1]) : k)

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
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1"><h1 className="text-xl font-bold text-slate-900">{L('Registration report', 'تقرير التسجيل')}</h1><p className="text-sm text-slate-500">{L('From the first visit to the first session.', 'من أول زيارة لحد أول حصة.')}</p></div>
        <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">{[7, 30, 90].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={`min-h-10 rounded-lg px-3 ${days === d ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{L(`${d} days`, arCount(d, AR_NOUN.day))}</button>)}</div>
      </div>
      {isLoading || !data || !f ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <>
          {Object.entries(data.stops ?? {}).filter(([, st]) => st.started > 0).map(([mode, st]) => <StopsCard key={mode} mode={mode} st={st} />)}
          {!Object.values(data.stops ?? {}).some((st) => st.started > 0) && <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-400">{L('Nobody started registering in these days.', 'محدش بدأ تسجيل في الأيام دي.')}</p>}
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
          <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="font-bold text-slate-900">{L('Which button brought them (website / campaigns)', 'أنهي زرار جابهم (الموقع / الحملات)')}</h2>
            {!data.bookings.byCampaign?.length ? <p className="text-sm text-slate-400">{L('No booking came with a button mark yet (links with ?src=…).', 'لسه مفيش حجز جه من زرار متعلّم (لينكات فيها ?src=…).')}</p> : data.bookings.byCampaign.map((s) => <p key={s.key} className="flex justify-between text-sm"><span>{btn(s.key)}</span><b>{s.count}</b></p>)}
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

const WAY: Record<string, { en: string; ar: string; noteEn: string; noteAr: string }> = {
  FAMILY: { en: 'From the family account', ar: 'من حساب العيلة', noteEn: 'Families who stopped get a call task after an hour and «finish your registration» once after a day.', noteAr: 'اللي وقف بتتعمله مهمة اتصال بعد ساعة، و«كمّل تسجيلك» مرة واحدة بعد يوم.' },
  STAFF: { en: 'Branch desk', ar: 'مكتب الفرع', noteEn: 'Registrations the team started at the branch.', noteAr: 'التسجيلات اللي الفريق بدأها في الفرع.' },
  PUBLIC: { en: 'Website (before accounts)', ar: 'الموقع (قبل الحسابات)', noteEn: 'The old public page (closed since 6/12).', noteAr: 'الصفحة العامة القديمة (اتقفلت 6/12).' },
}

/** د6 S422: one way in — how many reached each step, where the others stopped, and what «finish your registration» brought back. */
function StopsCard({ mode, st }: { mode: string; st: StepStats }) {
  const w = WAY[mode] ?? { en: mode, ar: mode, noteEn: '', noteAr: '' }
  const bar = (n: number) => (st.started ? Math.round((n / st.started) * 100) : 0)
  const stepName = [L('«who?»', '«مين؟»'), L('«what and when?»', '«إيه وإمتى؟»'), L('«confirm»', '«التأكيد»')]
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-bold text-slate-900">{L('Where people stop', 'الناس بتقف فين')} — {L(w.en, w.ar)}</h2>
      {([[L('Started', 'بدأوا'), st.started], [L('Reached «what and when?»', 'وصلوا «إيه وإمتى؟»'), st.step2], [L('Reached «confirm»', 'وصلوا «التأكيد»'), st.step3], [L('Registered', 'سجّلوا'), st.done]] as const).map(([k, n]) => (
        <div key={k} className="space-y-1">
          <p className="flex justify-between text-sm"><span>{k}</span><b>{n} <span className="font-normal text-slate-500">({bar(n)}%)</span></b></p>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500" style={{ width: `${bar(n)}%` }} /></div>
        </div>
      ))}
      {st.stoppedAt.some(Boolean) && <p className="text-sm text-slate-700">{L('Stopped at', 'وقفوا عند')}: {st.stoppedAt.map((n, i) => (n ? `${stepName[i]} ${n}` : null)).filter(Boolean).join(' · ')}</p>}
      {st.reminded > 0 && <p className="text-sm text-slate-700">{L(`«Finish your registration» sent ${st.reminded} · came back and registered ${st.doneAfterReminder}`, `«كمّل تسجيلك» اتبعتت ${st.reminded} · رجعوا وسجّلوا ${st.doneAfterReminder}`)}</p>}
      <p className="text-xs text-slate-500">{L(w.noteEn, w.noteAr)}</p>
    </section>
  )
}
