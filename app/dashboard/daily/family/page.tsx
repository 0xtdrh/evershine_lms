'use client'

/**
 * N3: Nova Daily for the family — each child: plays free in a course, or try the free week, or pick a plan (a normal invoice paid
 * the usual way), and «play with him» for a young child (the parent plays on the child's page).
 */
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { sessionDay } from '@/lib/dates/session-day'
import { notify } from '@/lib/notify'
import { DailyCard } from '@/components/daily/DailyCard'

type Kid = { key: string; studentId: string | null; memberId: string | null; firstName: string; age: number | null; enrolled: boolean; active: boolean; until: string | null; kind: string | null; waiting: boolean; trialUsed: boolean; waitingInvoice: string | null }
type Offer = { on: boolean; trialDays: number; plans: { key: string; price: number; name: [string, string] }[]; siblingPct: number; kids: Kid[] }

export default function DailyFamilyPage() {
  useI18n()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['daily-family'], queryFn: () => fetchApi<Offer>('/api/daily/subscribe') })
  const act = useMutation({
    mutationFn: (v: { act: 'trial' | 'buy'; kid: Kid; plan?: string }) => fetchApi<{ invoiceId?: string; active?: boolean }>('/api/daily/subscribe', { method: 'POST', body: JSON.stringify({ act: v.act, studentId: v.kid.studentId, memberId: v.kid.studentId ? null : v.kid.memberId, plan: v.plan }) }),
    onSuccess: (r, v) => {
      notify.success(v.act === 'trial' ? L('The free week started 🎉', 'الأسبوع المجاني بدأ 🎉') : r.active ? L('Paid from the wallet — open now ✅', 'اتدفعت من المحفظة — مفتوح دلوقتي ✅') : L('Invoice ready — pay it from «Fees»', 'الفاتورة جاهزة — ادفعها من «الفواتير»'))
      void qc.invalidateQueries({ queryKey: ['daily-family'] })
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <p className="p-6 text-center text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  if (!data) return null
  return (
    <div className="mx-auto max-w-xl space-y-4 p-3 sm:p-4">
      <header className="rounded-3xl bg-gradient-to-l from-indigo-600 to-sky-500 p-4 text-white">
        <h1 className="text-xl font-extrabold">🧠 {L('Brain gym', 'جيم المخ')}</h1>
        <p className="text-sm opacity-90">{L('A 2-minute thinking game every day — the level grows with your child, and a report every month.', 'لعبة تفكير دقيقتين كل يوم — الصعوبة بتكبر مع ابنك، وتقرير كل شهر.')}</p>
      </header>
      {data.kids.length === 0 && <p className="rounded-2xl border bg-white p-4 text-center text-slate-500">{L('Add your child first — it takes a minute.', 'ضيف ابنك الأول — دقيقة واحدة.')}{/* S2145: a button, not just a sentence */}<br /><a href="/dashboard/my-family?add=1&back=/dashboard/daily/family" className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-indigo-600 px-4 font-bold text-white" data-testid="daily-add-child">{L('+ Add my child', '+ ضيف ابني')}</a></p>}
      {data.kids.map((k) => (
        <section key={k.key} className="space-y-2 rounded-2xl border bg-white p-4" data-testid="daily-family-kid">
          <div className="flex items-center justify-between"><b>{k.firstName}</b>
            {k.enrolled ? <span className="rounded-full bg-emerald-100 px-2 text-xs text-emerald-800">{L('Free with his course', 'ببلاش مع الكورس')}</span>
              : k.active ? <span className="rounded-full bg-emerald-100 px-2 text-xs text-emerald-800">{k.kind === 'TRIAL' ? L('Free week', 'الأسبوع المجاني') : L('Subscribed', 'مشترك')} · <span>{L('until', 'لحد')} {k.until ? sessionDay(k.until, L('en', 'ar') === 'ar') : ''}</span></span>
              : <span className="rounded-full bg-slate-100 px-2 text-xs text-slate-600">{L('Not open', 'مش مفتوح')}</span>}</div>
          {(k.enrolled || k.active) && k.studentId && (<>
            <DailyCard studentId={k.studentId} />
            <Link href={`/dashboard/daily?child=${k.studentId}`} className="flex h-11 items-center justify-center rounded-xl bg-indigo-600 font-bold text-white" data-testid="daily-family-play">{L(`Play with ${k.firstName}`, `العب مع ${k.firstName}`)}</Link>
          </>)}
          {!k.enrolled && !k.active && data.on && (<div className="space-y-2">
            {k.waiting ? <p className="rounded-xl bg-amber-50 p-2 text-sm text-amber-900">{L('An invoice is waiting — it opens once paid.', 'فيه فاتورة مستنية — بيتفتح أول ما تتدفع.')} <Link href="/dashboard/fees" className="font-bold underline">{L('Pay', 'ادفع')}</Link></p> : (<>
              {!k.trialUsed && data.trialDays > 0 && <button type="button" disabled={act.isPending} onClick={() => act.mutate({ act: 'trial', kid: k })} className="h-11 w-full rounded-xl bg-emerald-600 font-bold text-white disabled:opacity-50" data-testid="daily-family-trial">{L(`Try ${data.trialDays} days free`, `جرّب ${data.trialDays} أيام ببلاش`)}</button>}
              <div className="grid gap-2 sm:grid-cols-3">{data.plans.map((p) => (
                <button key={p.key} type="button" disabled={act.isPending} onClick={() => act.mutate({ act: 'buy', kid: k, plan: p.key })} className="rounded-xl border p-3 text-center hover:border-indigo-300 disabled:opacity-50" data-testid={`daily-family-plan-${p.key}`}>
                  <b className="block">{L(p.name[0], p.name[1])}</b><span className="text-sm">{egp(p.price)}</span></button>))}</div>
              {data.siblingPct > 0 && <p className="text-xs text-slate-500">{L(`${data.siblingPct}% off for brothers and sisters`, `خصم ${data.siblingPct}% للإخوات`)}</p>}
            </>)}
          </div>)}
          {!k.enrolled && !k.active && !data.on && <p className="text-sm text-slate-500">{L('Opens soon for children outside the courses.', 'قريب يتفتح للأطفال اللي مش في كورسات.')}</p>}
        </section>
      ))}
    </div>
  )
}
