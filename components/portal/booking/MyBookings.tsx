'use client'

/** The family's bookings: what is held, until when to pay, the waiting list offer, cancel (moved out of FamilyAccountCard 13/12). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { DeviceCheck } from '../DeviceCheck'

type MyBooking = { id: string; keptPrice?: { amount: number; until: string } | null; status: string; statusText: { en: string; ar: string }; mode: string; course: { en: string; ar: string }; who: string; level: string | null; group: { name: string; campus: string } | null; invoice: { total: number; paid: number; status: string; proofStatus: string | null } | null; holdUntil: string | null; reason: string | null; start?: { state: string; expectedStartDate: string | null; firstSession: string | null } | null; offerUntil?: string | null }

export function MyBookings() {
  const ar = useI18n().locale === 'ar'
  const t = (x: { en: string; ar: string }) => (ar ? x.ar : x.en)
  const qc = useQueryClient()
  const [testing, setTesting] = useState(false)
  const { data: bookings } = useQuery({ queryKey: ['family-bookings'], queryFn: () => fetchApi<MyBooking[]>('/api/guardian-portal/family/bookings') })
  // د6 S421: a freed seat offered from the queue — the family takes it (then pays like any booking)
  const takeSeat = async (id: string) => {
    try { await fetchApi(`/api/guardian-portal/family/bookings/${id}`, { method: 'POST', body: JSON.stringify({ action: 'TAKE_SEAT' }) }); notify.success(L('The seat is yours — pay to confirm it', 'المكان بقى بتاعك — ادفع علشان يتأكد')) } catch (e) { notify.error((e as Error).message) }
    void qc.invalidateQueries({ queryKey: ['family-bookings'] }); void qc.invalidateQueries({ queryKey: ['family'] })
  }
  const cancelBooking = async (id: string) => {
    if (!(await ask(L('Cancel this booking?', 'تلغي الحجز ده؟')))) return
    try { await fetchApi(`/api/guardian-portal/family/bookings/${id}`, { method: 'DELETE' }); notify.success(L('The booking was cancelled', 'الحجز اتلغى')); void qc.invalidateQueries({ queryKey: ['family-bookings'] }); void qc.invalidateQueries({ queryKey: ['family'] }); void qc.invalidateQueries({ queryKey: ['family-courses'] }) } catch (e) { notify.error((e as Error).message) }
  }
  if (!bookings?.length) return null
  return (
    <div>
      <h3 className="mb-2 text-base font-semibold text-slate-900">{L('My bookings', 'حجوزاتي')}</h3>
      <ul className="space-y-2">
        {bookings.map((b) => (
          <li key={b.id} className="rounded-xl border border-slate-200 p-3 text-sm">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-slate-900">{t(b.course)} · {b.who}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${b.status === 'CONFIRMED' ? 'bg-emerald-50 text-emerald-700' : b.status === 'HOLD' ? 'bg-amber-50 text-amber-800' : ['EXPIRED', 'CANCELLED', 'REJECTED'].includes(b.status) ? 'bg-slate-100 text-slate-600' : 'bg-blue-50 text-blue-800'}`}>{t(b.statusText)}</span>
            </div>
            <p className="mt-1 text-slate-600">{b.level ?? ''}{b.group ? ` · ${b.group.name} · ${b.group.campus}` : ''}</p>
            {['HOLD', 'CONFIRMED'].includes(b.status) && b.start?.state === 'WAITING_COUNT' ? <p className="mt-1 text-amber-800">{L('The group waits to be complete', 'الجروب مستني اكتمال العدد')}{b.start.expectedStartDate ? ` · ${L('expected start', 'البداية المتوقعة')} ${new Date(`${b.start.expectedStartDate}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' })}` : ''}</p> : null}
            {['HOLD', 'CONFIRMED'].includes(b.status) && b.start?.state === 'READY' && b.start.firstSession ? <p className="mt-1 text-emerald-800">{L('Starts', 'هيبدأ')} {new Date(`${b.start.firstSession}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })}</p> : null}
            {b.keptPrice ? <p className="mt-1 text-emerald-800">🔒 {L(`Your price ${b.keptPrice.amount} EGP is kept until`, `سعرك ${b.keptPrice.amount} ج.م محفوظ لحد`)} {new Date(b.keptPrice.until).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long' })}</p> : null}
            {b.status === 'HOLD' && b.holdUntil ? <p className="mt-1 text-amber-800">{L('Pay before', 'ادفع قبل')} {new Date(b.holdUntil).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{b.invoice ? ` · ${b.invoice.total - b.invoice.paid} ${L('EGP', 'ج.م')}` : ''}{b.invoice?.proofStatus === 'PENDING' ? ` · ${L('receipt being checked', 'الإيصال بيتراجع')}` : ''}</p> : null}
            {b.status === 'WAITING' && b.offerUntil ? (
              <div className="mt-2 space-y-2 rounded-xl border border-emerald-300 bg-emerald-50 p-3">
                <p className="font-semibold text-emerald-900">🎉 {L('A seat is free for you!', 'فضي مكان ليك!')}</p>
                <p className="text-emerald-800">{L('It waits for you until', 'مستنيك لحد')} {new Date(b.offerUntil).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })} — {L('then it goes to the next family.', 'بعدها بيروح للعيلة اللي بعدك.')}</p>
                <button type="button" onClick={() => void takeSeat(b.id)} className="min-h-11 w-full rounded-xl bg-emerald-600 px-3 font-semibold text-white">{L('Take the seat', 'احجز المكان')}</button>
              </div>
            ) : null}
            {b.status === 'REVIEW' && b.reason === 'PHONE_CHECK' ? <p className="mt-1 text-sky-800">📞 {L('TechNova will call you on your mobile to confirm the booking — keep it near you.', 'TechNova هتكلمك على موبايلك تأكد الحجز — خليه جنبك.')}</p> : b.status === 'REVIEW' && b.reason === 'REPEAT_BOOKING' ? <p className="mt-1 text-sky-800">{L('You booked this group before without paying, so TechNova confirms this one first.', 'حجزت الجروب ده قبل كده من غير دفع، فـ TechNova هتأكد الحجز ده الأول.')}</p> : null}
            {b.reason && ['EXPIRED', 'CANCELLED', 'REJECTED'].includes(b.status) ? <p className="mt-1 text-slate-500">{b.reason.includes(' · ') ? b.reason.split(' · ')[ar ? 1 : 0] : b.reason}</p> : null}
            <div className="mt-2 flex gap-2">
              {b.status === 'HOLD' ? <a href="/dashboard/fees" className="rounded-lg bg-blue-600 px-3 py-1 text-xs font-semibold text-white">{L('Pay', 'ادفع')}</a> : null}
              <a href={`/reports/booking/${b.id}`} target="_blank" rel="noopener noreferrer" className="rounded-lg border border-slate-300 px-3 py-1 text-xs">{L('Summary (PDF)', 'الملخص (PDF)')}</a>
              {b.mode === 'ONLINE' && ['HOLD', 'CONFIRMED'].includes(b.status) ? <button type="button" onClick={() => setTesting(true)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs">{L('Test camera & mic', 'جرّب الكاميرا والمايك')}</button> : null}
              {['REVIEW', 'WAITING'].includes(b.status) || (b.status === 'HOLD' && !b.invoice?.paid) ? <button type="button" onClick={() => void cancelBooking(b.id)} className="rounded-lg border border-slate-300 px-3 py-1 text-xs">{L('Cancel', 'إلغاء')}</button> : null}
            </div>
          </li>
        ))}
      </ul>
      {testing ? <DeviceCheck onClose={() => setTesting(false)} /> : null}
    </div>
  )
}
