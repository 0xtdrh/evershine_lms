'use client'

/**
 * Registration د5 S420 (owner 6/12): the welcome card — first session, where (branch + map) or online, what to bring,
 * «add to calendar» (.ics). Shown after registering and on the parent's home until the child's first session.
 * The desk sends the same text on WhatsApp with one click (owner: «يتبعت على الواتس»); the family also gets it by itself
 * once the booking is confirmed. Engine: lib/register/welcome-engine.ts.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, MapPin, MessageCircle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { time12, type WelcomeCard } from '@/lib/register/welcome'

type Row = WelcomeCard & { text: { en: string; ar: string } }

const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ''); return d.startsWith('0') ? `2${d}` : d }

export function WelcomeCards({ ids, guardianId, phone }: { ids?: string[]; guardianId?: string; phone?: string | null }) {
  const { locale } = useI18n()
  const q = new URLSearchParams()
  if (ids?.length) q.set('ids', ids.join(','))
  if (guardianId) q.set('guardianId', guardianId)
  const { data } = useQuery({ queryKey: ['register-welcome', q.toString()], queryFn: () => fetchApi<Row[]>(`/api/register/welcome?${q}`), staleTime: 60_000, retry: false })
  if (!data?.length) return null
  const lang = locale === 'ar' ? 'ar' : 'en'
  return (
    <section className="space-y-3 text-start">
      {data.map((c) => {
        const d = c.firstSession ? new Date(`${c.firstSession.date}T12:00:00Z`) : null
        return (
          <article key={c.bookingId} className="space-y-2 rounded-2xl border-2 border-dashed border-violet-300 bg-gradient-to-br from-violet-50 to-sky-50 p-4">
            <p className="text-base font-bold text-violet-950">🎫 {L(`Welcome, ${c.childName}!`, `أهلاً يا ${c.childName}!`)}</p>
            <p className="text-sm text-slate-700">{L(c.course.en, c.course.ar)}{c.recorded ? '' : ` · ${c.groupName}`}</p>
            {c.recorded ? (
              <p className="text-sm font-semibold text-slate-900">{L('Recorded course: the lessons are open — watch any time.', 'كورس مسجّل: الدروس مفتوحة — يتفرج في أي وقت.')} <a href="/dashboard/my-children?tab=sessions" className="text-violet-700 underline">{L('Open', 'افتح')}</a></p>
            ) : <>
            <p className="text-sm font-semibold text-slate-900">
              {d ? `${L('First session', 'أول حصة')}: ${dayName(d.getUTCDay())} ${d.getUTCDate()}/${d.getUTCMonth() + 1} · ${time12(c.firstSession!.time, lang)}` : L('First session: we will call you to confirm it', 'ميعاد أول حصة: هنكلّمك ونأكده')}
            </p>
            {c.online ? <p className="text-sm text-slate-700">💻 {L('Online — the class link opens in your account', 'أونلاين — لينك الحصة بيفتح من حسابك')}</p>
              : c.place && (
                <p className="flex flex-wrap items-center gap-1 text-sm text-slate-700"><MapPin className="h-4 w-4 text-violet-500" />{c.place.name}{c.place.address ? ` — ${c.place.address}` : ''}
                  {c.place.mapUrl && <a href={c.place.mapUrl} target="_blank" rel="noopener noreferrer" className="font-semibold text-violet-700 underline">{L('Map', 'الخريطة')}</a>}
                </p>
              )}
            <p className="rounded-xl bg-white/80 p-2 text-sm text-slate-700"><b>{L('Bring', 'تجيب معاك')}:</b> {L(c.bring.en, c.bring.ar)}</p>
            </>}
            <div className="flex flex-wrap gap-2">
              {c.firstSession && !c.recorded && <a href={`/api/register/welcome/${c.bookingId}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-violet-300 bg-white px-3 text-sm font-semibold text-violet-800"><CalendarPlus className="h-4 w-4" />{L('Add to calendar', 'ضيف للتقويم')}</a>}
              {phone && <a href={`https://wa.me/${waNumber(phone)}?text=${encodeURIComponent(c.text.ar)}`} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white"><MessageCircle className="h-4 w-4" />{L('Send on WhatsApp', 'ابعتها واتساب')}</a>}
            </div>
            {!c.confirmed && <p className="text-xs text-amber-800">{L('The seat is confirmed once the first invoice is paid.', 'المكان بيتأكد أول ما أول فاتورة تتدفع.')}</p>}
          </article>
        )
      })}
    </section>
  )
}

/** S434 «was registering easy?» — five faces, once per registration; 1–2 ask what was hard (the team calls). */
export function RegisterFeedback({ bookingId }: { bookingId: string }) {
  useI18n()
  const [score, setScore] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [sent, setSent] = useState(false)
  const send = async (s: number, n?: string) => {
    try { await fetchApi('/api/register/feedback', { method: 'POST', body: JSON.stringify({ bookingId, score: s, note: n || null }) }); setSent(true) } catch { setSent(true) }
  }
  if (sent) return <p className="text-sm text-emerald-800">{L('Thank you for telling us!', 'شكراً إنك قولتلنا!')}</p>
  const faces = ['😣', '🙁', '😐', '🙂', '😍']
  return (
    <div className="space-y-2 rounded-2xl border border-emerald-200 bg-white p-3">
      <p className="text-sm font-semibold text-emerald-900">{L('Was registering easy?', 'كان التسجيل سهل؟')}</p>
      <div className="flex justify-center gap-2" role="group" aria-label={L('Rating', 'التقييم')}>
        {faces.map((f, i) => (
          <button key={f} type="button" aria-label={`${i + 1}/5`} aria-pressed={score === i + 1}
            onClick={() => { setScore(i + 1); if (i + 1 > 2) send(i + 1) }}
            className={`grid h-12 w-12 place-items-center rounded-full border text-2xl transition ${score === i + 1 ? 'border-emerald-600 bg-emerald-50' : 'border-slate-200 bg-white'}`}>{f}</button>
        ))}
      </div>
      {score != null && score <= 2 && (
        <div className="space-y-2">
          <textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={500} rows={2} placeholder={L('What was hard? (we will call you)', 'إيه اللي كان صعب؟ (هنكلّمك)')} className="w-full rounded-xl border border-slate-200 p-2 text-sm" />
          <button type="button" onClick={() => send(score, note)} className="min-h-11 w-full rounded-xl bg-emerald-600 font-semibold text-white">{L('Send', 'ابعت')}</button>
        </div>
      )}
    </div>
  )
}

/** S434 for the team (register settings): how easy families found registering in the last 90 days, in my places. */
export function RegisterFeedbackSummary() {
  useI18n()
  const { data } = useQuery({ queryKey: ['register-feedback'], queryFn: () => fetchApi<{ days: number; count: number; average: number | null; low: number; byScore: number[] }>('/api/register/feedback'), staleTime: 60_000, retry: false })
  if (!data) return null
  const faces = ['😣', '🙁', '😐', '🙂', '😍']
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
      <h3 className="font-bold text-slate-900">{L('Was registering easy?', 'كان التسجيل سهل؟')}</h3>
      {!data.count ? <p className="text-sm text-slate-500">{L('No answers yet. Families answer on the «done» screen.', 'لسه مفيش ردود. العيلات بترد في شاشة «اتسجّل».')}</p> : (
        <>
          <p className="text-sm text-slate-700">{L(`Average ${data.average}/5 from ${data.count} answers (last ${data.days} days)`, `المتوسط ${data.average}/5 من ${data.count} رد (آخر ${arCount(data.days, AR_NOUN.day)})`)}{data.low ? L(` · ${data.low} found it hard → a call task was opened`, ` · ${data.low} لقوه صعب ← اتفتحت مهمة مكالمة`) : ''}</p>
          <div className="flex gap-3 text-sm">{data.byScore.map((n, i) => <span key={i}>{faces[i]} {n}</span>)}</div>
        </>
      )}
    </section>
  )
}
