'use client'

/** S2616 / S2617: old expenses changed after the box was counted / the month closed / the bank matched. One card each: what it was, what it is now, and the decision. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { shortDay } from '@/lib/dates/session-day'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import type { BoxDiff, Decision } from '@/lib/treasury/paid-from-decide'

const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`

export function BoxDiffs({ onDone }: { onDone: () => void }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['box-diffs'], queryFn: () => fetchApi<BoxDiff[]>('/api/treasury/box-diffs') })
  const go = useMutation({
    mutationFn: (v: { id: string; how: Decision }) => fetchApi('/api/treasury/box-diffs', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['box-diffs'] }); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  const say = (r: BoxDiff): Record<Decision, { label: string; hint: string }> => ({
    KEEP: { label: L('The box is right', 'الخزنة مظبوطة'), hint: L('Only the words of the expense were corrected. The boxes stay as they are.', 'اللي اتصلّح كلام المصروف بس. الخزن هتفضل زي ما هي.') },
    FIX: {
      label: L('Correct the box today', 'صحّح الخزنة النهاردة'),
      hint: r.before.box === r.after.box
        ? L(`${money(Math.abs(r.before.amount - r.after.amount))} ${r.before.amount > r.after.amount ? 'goes back into' : 'comes out of'} ${r.before.box ?? '—'}, dated today. Old counts stay.`, `${money(Math.abs(r.before.amount - r.after.amount))} ${r.before.amount > r.after.amount ? 'هترجع في' : 'هتخرج من'} ${r.before.box ?? '—'} بتاريخ النهاردة. الجرد القديم مش هيتغيّر.`)
        : L(`${money(r.before.amount)} goes back into ${r.before.box ?? '—'} and ${money(r.after.amount)} comes out of ${r.after.box ?? '—'}, dated today. Old counts stay.`, `${money(r.before.amount)} هترجع في ${r.before.box ?? '—'}، و${money(r.after.amount)} هتخرج من ${r.after.box ?? '—'} بتاريخ النهاردة. الجرد القديم مش هيتغيّر.`),
    },
    REVERT: { label: L('Put it back as it was', 'رجّعه زي ما كان'), hint: L('The change was a mistake.', 'التعديل كان غلط.') },
  })
  const side = (title: string, v: BoxDiff['before'], gone = false) => (
    <div className="rounded-xl bg-slate-50 p-2.5">
      <p className="text-xs text-slate-500">{title}</p>
      {gone ? <p className="font-semibold text-rose-700">{L('Deleted', 'اتمسح')}</p> : <><p className="font-semibold text-slate-900">{money(v.amount)}</p><p className="text-xs text-slate-600">{v.box ?? L('no box', 'مش على خزنة')}{v.date ? ` · ${shortDay(v.date, ar)}` : ''}</p></>}
    </div>
  )
  return (
    <section id="box-diffs" data-testid="box-diffs" className="scroll-mt-24 space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4">
      <div>
        <h2 className="font-bold text-amber-950">{L(`Old expenses that changed: ${data.length} to decide`, `مصاريف قديمة اتغيّرت: ${data.length} محتاجة قرار`)}</h2>
        <p className="text-xs text-amber-900">{L('Nothing moved by itself, because the box was counted, the month closed or the bank matched after them.', 'مفيش حاجة اتحركت لوحدها، لأن الخزنة اتعدّت أو الشهر اتقفل أو البنك طابق بعدها.')}</p>
      </div>
      <div className="grid gap-3 lg:grid-cols-2">
        {data.map((r) => {
          const t = say(r)
          return (
            <article key={r.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
              <div>
                <p className="font-semibold text-slate-900" dir="auto">{r.name}</p>
                <p className="text-xs text-slate-500">{L(r.why[0], r.why[1])}{r.changedBy ? ` · ${L('changed by', 'اللي غيّره')} ${r.changedBy}` : ''}</p>
              </div>
              <div className="grid grid-cols-2 gap-2">{side(L('It was', 'كان'), r.before)}{side(L('It is now', 'بقى'), r.after, r.deleted)}</div>
              {r.choices.length ? (
                <div className="space-y-2">
                  {r.choices.map((how) => (
                    <Button key={how} variant="outline" disabled={go.isPending} className="h-auto min-h-11 w-full flex-col items-start gap-0.5 whitespace-normal py-2 text-start"
                      onClick={async () => { if (await ask(t[how].hint, { title: `${t[how].label}: ${r.name}`, yes: t[how].label })) go.mutate({ id: r.id, how }) }}>
                      <span className="font-semibold">{t[how].label}</span><span className="text-xs font-normal text-slate-500">{t[how].hint}</span>
                    </Button>
                  ))}
                </div>
              ) : <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-600">{r.mine ? L('You changed it, so another person decides.', 'إنت اللي غيّرته، فلازم حد تاني يقرر.') : L('The management decides on this one.', 'الإدارة هي اللي بتقرر في ده.')}</p>}
            </article>
          )
        })}
      </div>
    </section>
  )
}
