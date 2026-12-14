'use client'

/**
 * S960 (owner 14/12): the lessons lock for an unpaid platform fee, the same card on every learning screen —
 * closed: what is closed, how much, one button to pay; closing soon: the day; receipt sent: «we are checking it».
 * A viewer who may not see the child's money gets no amount and is told who to ask.
 */

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { CalendarClock, CreditCard, Hourglass, Lock } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { FamilyFeePay } from './FamilyFeePay'
import type { LockCard } from '@/lib/fees-extra/lock'

const dayText = (iso: string) => new Date(iso).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })

export function FeeLockCard({ studentId = null, enabled = true }: { studentId?: string | null; enabled?: boolean }) {
  const { dir } = useI18n()
  const role = useSession().data?.user?.role ?? ''
  const isParent = role === 'PARENT' || role === 'GUARDIAN'
  const { data } = useQuery({
    queryKey: ['lessons-lock', studentId],
    queryFn: () => fetchApi<{ lock: LockCard | null }>(`/api/lessons/lock${studentId ? `?s=${studentId}` : ''}`),
    enabled: enabled && (isParent ? !!studentId : role === 'STUDENT'), retry: false, staleTime: 0, refetchOnWindowFocus: true,
  })
  const lock = data?.lock
  if (!lock) return null
  const { money } = lock
  const closed = lock.state === 'LOCKED'
  const fee = L(lock.nameEn, lock.nameAr)
  const payHref = money && !lock.refunded ? (isParent ? `/dashboard/fees?pay=${money.invoiceId}` : `/dashboard/fees/${money.invoiceId}`) : null

  if (money?.checking && !lock.refunded) {
    return (
      <section dir={dir} data-testid="fee-lock" data-state="CHECKING" className="flex items-start gap-3 rounded-2xl border border-sky-200 bg-sky-50 p-4">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sky-700"><Hourglass className="h-5 w-5" aria-hidden /></span>
        <div>
          <h2 className="font-bold text-sky-900">{L('We got the receipt and are checking it', 'الإيصال وصلنا وبنراجعه')}</h2>
          <p className="mt-0.5 text-sm text-sky-800">{closed ? L('The lessons open by themselves as soon as it is confirmed.', 'الدروس هتفتح لوحدها أول ما يتأكد.') : L('Nothing else is needed from you.', 'مش مطلوب منك حاجة تاني.')}</p>
        </div>
      </section>
    )
  }

  if (lock.refunded && closed) {
    return (
      <section dir={dir} data-testid="fee-lock" data-state="REFUNDED" className="flex items-start gap-3 rounded-2xl border border-rose-200 bg-rose-50 p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600"><Lock className="h-6 w-6" aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-rose-900">{L('The lessons are closed for now', 'الدروس مقفولة مؤقتًا')}</h2>
          <p className="mt-0.5 text-sm text-rose-800">{L(`«${fee}» was given back on ${dayText(lock.at)}, so this period is not paid.`, `«${fee}» رجعت ${dayText(lock.at)}، فالمدة دي مش مدفوعة.`)}</p>
          <p className="mt-2 text-sm font-semibold text-slate-800">{L('To open them again, ask your branch to add the fee.', 'لو عايز تفتحها تاني، اطلب من الفرع يضيف الرسوم.')}</p>
        </div>
      </section>
    )
  }

  if (!closed) {
    const when = lock.daysLeft <= 0 ? L('today', 'النهارده') : lock.daysLeft === 1 ? L('tomorrow', 'بكرة') : dayText(lock.at)
    return (
      <section dir={dir} data-testid="fee-lock" data-state="SOON" className="flex flex-wrap items-center gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3">
        <CalendarClock className="h-5 w-5 shrink-0 text-amber-600" aria-hidden />
        <p className="min-w-0 flex-1 text-sm text-amber-900">
          <b>{L(`Lessons close ${when}`, `الدروس هتقفل ${when}`)}</b> {L(`if «${fee}» is not paid`, `لو «${fee}» مااتدفعتش`)}{money ? ` · ${egp(money.amount)}` : ''}
        </p>
        {payHref && isParent && <FamilyFeePay studentId={studentId} payHref={payHref} tone="bg-amber-600 hover:bg-amber-700" />}
        {payHref && !isParent && <Link href={payHref} className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-amber-600 px-4 text-sm font-bold text-white hover:bg-amber-700"><CreditCard className="h-4 w-4" aria-hidden />{L('Pay now', 'ادفع دلوقتي')}</Link>}
      </section>
    )
  }

  return (
    <section dir={dir} data-testid="fee-lock" data-state="LOCKED" className="overflow-hidden rounded-2xl border border-rose-200 bg-white">
      <div className="flex items-start gap-3 bg-rose-50 p-4">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600"><Lock className="h-6 w-6" aria-hidden /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-rose-900">{L('The lessons are closed for now', 'الدروس مقفولة مؤقتًا')}</h2>
          <p className="mt-0.5 text-sm text-rose-800">{L(`«${fee}» was due on ${dayText(lock.at)}. The lessons open by themselves once it is paid.`, `«${fee}» كان ميعادها ${dayText(lock.at)}. الدروس بتفتح لوحدها أول ما تتدفع.`)}</p>
        </div>
      </div>
      <div className="space-y-3 p-4">
        {money ? (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-xs text-slate-500">{L('To open them again', 'المطلوب علشان تفتح')}</p>
              <p className="text-2xl font-black text-slate-900">{egp(money.amount)}</p>
              {money.wallet > 0 && <p className="text-xs text-slate-500">{L(`The wallet has ${egp(money.wallet)}`, `المحفظة فيها ${egp(money.wallet)}`)}</p>}
            </div>
            {payHref && isParent && <FamilyFeePay studentId={studentId} payHref={payHref} />}
            {payHref && !isParent && <Link href={payHref} className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-rose-600 px-6 font-bold text-white hover:bg-rose-700 sm:w-auto"><CreditCard className="h-5 w-5" aria-hidden />{L('Pay now', 'ادفع دلوقتي')}</Link>}
          </div>
        ) : (
          <p className="text-sm font-semibold text-slate-800">{isParent ? L('The payment is with the other parent in your family account.', 'الدفع عند ولي الأمر التاني في حساب العيلة.') : L('Tell your parents — they can pay it from their account.', 'قول لبابا أو ماما — يقدروا يدفعوها من حسابهم.')}</p>
        )}
        <p className="rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-600">✓ {L('Still open: the sessions at the branch, live classes, and all the work and grades already done.', 'لسه مفتوح: الحصص في الفرع، والحصص الأونلاين، وكل الشغل والدرجات اللي اتعملت.')}</p>
      </div>
    </section>
  )
}
