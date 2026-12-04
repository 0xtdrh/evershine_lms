'use client'

/**
 * S308 (owner 4/12) — access review every 3 months: sensitive personal exceptions, running temporary permissions, titles
 * that give sensitive extras, sensitive branch settings and accounts nobody used for 90 days. Each one goes with one click.
 */
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck2, TriangleAlert } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { actionName, resourceName, roleName } from '@/lib/admin/permission-labels'

type Review = {
  lastReviewAt: string | null; due: boolean
  personal: { id: string; userId: string; email: string; role: string; resource: string; action: string; risky: boolean; old: boolean; since: string }[]
  temporary: { id: string; userId: string; email: string; resource: string; actions: string[]; endsAt: string; reason: string | null }[]
  titles: { id: string; nameEn: string; nameAr: string; baseRole: string; people: number; risky: { resource: string; action: string }[] }[]
  places: { id: string; campus: string; role: string | null; resource: string; action: string }[]
  unusedAccounts: { userId: string; email: string; role: string; lastLogin: string | null }[]
}
const day = (d: string | null, ar = true) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric' }) : '')

export function AccessReview() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['access-review'], queryFn: () => fetchApi<Review>('/api/access/review') })
  const refresh = () => qc.invalidateQueries({ queryKey: ['access-review'] })
  const act = useMutation({ mutationFn: (b: { kind: string; id: string }) => fetchApi('/api/access/review/act', { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Removed', 'اتشال')); refresh() }, onError: (e: Error) => notify.error(e.message) })
  const done = useMutation({ mutationFn: () => fetchApi('/api/access/review/done', { method: 'POST' }), onSuccess: () => { notify.success(L('Review recorded. Next one in 3 months.', 'المراجعة اتسجّلت. الجاية بعد 3 شهور.')); refresh() }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return <p className="p-4 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const perm = (r: string, a: string) => `${actionName(a, ar)} · ${resourceName(r, ar)}`
  const btn = (kind: string, id: string, label: [string, string], q: [string, string]) => (
    <button type="button" disabled={act.isPending} onClick={async () => { if (await ask(L(q[0], q[1]))) act.mutate({ kind, id }) }} className="min-h-10 shrink-0 rounded-xl border border-rose-200 px-3 text-xs text-rose-700 disabled:opacity-50">{L(label[0], label[1])}</button>
  )
  const box = (title: [string, string], hint: [string, string], n: number, children: React.ReactNode, testid: string) => (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid={testid}>
      <p className="flex items-center justify-between font-semibold text-slate-800">{L(title[0], title[1])}<span className={`rounded-full px-2 py-0.5 text-xs ${n ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{n}</span></p>
      <p className="text-xs text-slate-500">{L(hint[0], hint[1])}</p>
      {n === 0 ? <p className="text-xs text-emerald-700">{L('Nothing here.', 'مفيش حاجة.')}</p> : children}
    </section>
  )
  return (
    <div className="space-y-3" data-testid="access-review">
      <div className={`flex flex-wrap items-center gap-3 rounded-2xl border p-4 text-sm ${data.due ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
        {data.due ? <TriangleAlert className="h-5 w-5 text-amber-700" /> : <CalendarCheck2 className="h-5 w-5 text-emerald-700" />}
        <p className="flex-1">{data.due ? L('The 3-monthly review is due. Go through the lists, remove what is not needed, then press «Review done».', 'مراجعة الـ 3 شهور جه ميعادها. لف على القوايم، شيل اللي مش محتاجه، وبعدين دوس «خلصت المراجعة».') : L(`Last review: ${day(data.lastReviewAt, ar)}. Next one in 3 months.`, `آخر مراجعة: ${day(data.lastReviewAt, ar)}. الجاية بعد 3 شهور.`)}</p>
        <button type="button" disabled={done.isPending} onClick={() => done.mutate()} className="min-h-11 rounded-xl bg-slate-900 px-4 font-semibold text-white disabled:opacity-50" data-testid="review-done">{L('Review done', 'خلصت المراجعة')}</button>
      </div>

      {box(['Personal exceptions', 'استثناءات لأشخاص'], ['Things a person can do beyond their role. Red = sensitive; «old» = given more than 90 days ago.', 'حاجات شخص يقدر يعملها زيادة عن دوره. الأحمر = حساس، و«قديم» = اتدّى من أكتر من 90 يوم.'], data.personal.length, (
        <div className="space-y-1">{data.personal.sort((a, b) => Number(b.risky) - Number(a.risky)).map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 border-b border-slate-50 py-1.5 last:border-0">
            <Link href={`/dashboard/staff/${p.userId}`} className="min-w-0 flex-1 truncate text-indigo-700">{p.email} <span className="text-xs text-slate-500">({roleName(p.role, ar)})</span></Link>
            <span className={`rounded-lg px-2 py-0.5 text-xs ${p.risky ? 'bg-rose-100 text-rose-800' : 'bg-slate-100 text-slate-700'}`}>{perm(p.resource, p.action)}</span>
            {p.old && <span className="text-xs text-amber-700">{L('old', 'قديم')}</span>}
            {btn('PERSONAL', p.id, ['Remove', 'شيله'], ['Remove this exception?', 'تشيل الاستثناء ده؟'])}
          </div>
        ))}</div>
      ), 'review-personal')}

      {box(['Temporary permissions running', 'صلاحيات مؤقتة شغّالة'], ['They end by themselves; end one now if it is no longer needed.', 'بتخلص لوحدها، بس تقدر تنهيها دلوقتي لو مش محتاجها.'], data.temporary.length, (
        <div className="space-y-1">{data.temporary.map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-2 border-b border-slate-50 py-1.5 last:border-0">
            <Link href={`/dashboard/staff/${g.userId}`} className="min-w-0 flex-1 truncate text-indigo-700">{g.email}</Link>
            <span className="text-xs text-slate-700">{g.actions.map((a) => actionName(a, ar)).join('، ')} · {resourceName(g.resource, ar)}</span>
            <span className="text-xs text-slate-500">{L('until', 'لحد')} {day(g.endsAt, ar)}</span>
            {btn('TEMPORARY', g.id, ['End now', 'أنهيها'], ['End this temporary permission now?', 'تنهي الصلاحية المؤقتة دي دلوقتي؟'])}
          </div>
        ))}</div>
      ), 'review-temporary')}

      {box(['Job titles with sensitive extras', 'مسمّيات فيها حاجات حساسة'], ['Change them on the Job titles page.', 'بتتعدّل من صفحة المسمّيات الوظيفية.'], data.titles.length, (
        <div className="space-y-1">{data.titles.map((t) => (
          <div key={t.id} className="flex flex-wrap items-center gap-2 border-b border-slate-50 py-1.5 last:border-0">
            <Link href="/dashboard/admin/job-titles" className="min-w-0 flex-1 text-indigo-700">{ar ? t.nameAr : t.nameEn} <span className="text-xs text-slate-500">({roleName(t.baseRole, ar)} · {t.people} {L('people', 'شخص')})</span></Link>
            <span className="text-xs text-rose-700">{t.risky.map((r) => perm(r.resource, r.action)).join('، ')}</span>
          </div>
        ))}</div>
      ), 'review-titles')}

      {box(['Sensitive branch settings', 'إعدادات فروع حساسة'], ['A whole branch was given something sensitive.', 'فرع كامل اتدّاله حاجة حساسة.'], data.places.length, (
        <div className="space-y-1">{data.places.map((p) => (
          <div key={p.id} className="flex flex-wrap items-center gap-2 border-b border-slate-50 py-1.5 last:border-0">
            <span className="min-w-0 flex-1">{p.campus} <span className="text-xs text-slate-500">({p.role ? roleName(p.role, ar) : L('everyone', 'الكل')})</span></span>
            <span className="rounded-lg bg-rose-100 px-2 py-0.5 text-xs text-rose-800">{perm(p.resource, p.action)}</span>
            {btn('PLACE', p.id, ['Remove', 'شيله'], ['Remove this branch setting?', 'تشيل إعداد الفرع ده؟'])}
          </div>
        ))}</div>
      ), 'review-places')}

      {box(['Accounts not used for 90 days', 'حسابات ماحدّش دخل بيها 90 يوم'], ['An open account nobody uses is a door left open. Stopping it keeps all its history.', 'حساب مفتوح ومحدّش بيستخدمه = باب مفتوح. إيقافه بيحافظ على كل تاريخه.'], data.unusedAccounts.length, (
        <div className="space-y-1">{data.unusedAccounts.map((u) => (
          <div key={u.userId} className="flex flex-wrap items-center gap-2 border-b border-slate-50 py-1.5 last:border-0">
            <Link href={`/dashboard/staff/${u.userId}`} className="min-w-0 flex-1 truncate text-indigo-700">{u.email} <span className="text-xs text-slate-500">({roleName(u.role, ar)})</span></Link>
            <span className="text-xs text-slate-500">{u.lastLogin ? `${L('last sign-in', 'آخر دخول')} ${day(u.lastLogin, ar)}` : L('never signed in', 'ماادخلش خالص')}</span>
            {btn('ACCOUNT', u.userId, ['Stop account', 'وقّف الحساب'], ['Stop this account? It is signed out and nothing is deleted.', 'توقف الحساب ده؟ هيخرج من السيستم ومفيش حاجة هتتمسح.'])}
          </div>
        ))}</div>
      ), 'review-unused')}
    </div>
  )
}
