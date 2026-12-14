'use client'

/**
 * 6-7-أ (S87, S88): the gift courses for new families on the website — seats left + countdown; a small form (parent, mobile, child).
 * No password link on the page (owner security rule): TechNova calls and sends the family account link on WhatsApp.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { Countdown } from '@/components/spotlight/SpotlightView'
import { dobFrom } from '@/lib/register/rules'

type Gift = { levelId: string; title: string; lessons: number | null; minAge: number | null; maxAge: number | null; seatsLeft: number | null; endsAt: string | null; rewardPercent: number | null }
const inp = 'h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-amber-400 focus:ring-4 focus:ring-amber-100'
const MONTHS_AR = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر']
const MONTHS_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

function View() {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const { data, isLoading } = useQuery({ queryKey: ['public-gifts'], queryFn: () => fetchApi<Gift[]>('/api/public/gifts') })
  const [pick, setPick] = useState<Gift | null>(null)
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', childName: '', d: '', m: '', y: '', gender: '' as '' | 'MALE' | 'FEMALE', website: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState(false)
  useEffect(() => { document.title = `${L('A gift course', 'كورس هدية')} · TechNova` }, [])
  const dob = dobFrom(Number(f.d), Number(f.m), Number(f.y))
  const ok = f.firstName.trim().length >= 2 && f.lastName.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 10 && f.childName.trim().length >= 2 && !!dob && !!f.gender
  const send = async () => {
    if (!pick || !dob) return
    setBusy(true); setErr(null)
    try {
      await fetchApi(`/api/public/gifts/${pick.levelId}`, { method: 'POST', body: JSON.stringify({ firstName: f.firstName, lastName: f.lastName, phone: f.phone, childName: f.childName, dob, gender: f.gender, website: f.website, source: new URLSearchParams(window.location.search).get('src') }) })
      setDone(true)
    } catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-amber-50 via-pink-50 to-indigo-50 px-4 pb-10 pt-4">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TechNova">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" /></Link>
          <LanguageSwitch />
        </div>
        <header className="space-y-1 text-center">
          <div className="text-5xl">🎁</div>
          <h1 className="text-2xl font-bold text-slate-900">{L('A free gift course for your child', 'كورس هدية مجاني لابنك')}</h1>
          <p className="text-slate-600">{L('Short recorded lessons to try TechNova at home.', 'دروس قصيرة مسجّلة يجرّب بيها TechNova من البيت.')}</p>
        </header>
        {isLoading && <div className="h-40 animate-pulse rounded-3xl bg-white" />}
        {!isLoading && !data?.length && <p className="rounded-3xl bg-white p-6 text-center text-slate-600">{L('No gift is open now. Follow us for the next one!', 'مفيش هدية مفتوحة دلوقتي. تابعنا للهدية الجاية!')}</p>}
        {done ? (
          <section className="space-y-3 rounded-3xl border border-emerald-200 bg-emerald-50 p-6 text-center">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-emerald-600 text-white"><Check className="h-8 w-8" /></div>
            <h2 className="text-xl font-bold text-emerald-900">{L('Your gift is reserved!', 'الهدية اتحجزت لك!')}</h2>
            <p className="text-emerald-900">{L('The TechNova team will contact you on WhatsApp with the link to open your family account and start the lessons.', 'فريق TechNova هيتواصل معاك على الواتساب بلينك فتح حساب العيلة علشان تبدأوا الدروس.')}</p>
          </section>
        ) : data?.map((g) => (
          <section key={g.levelId} className={`space-y-3 rounded-3xl border-2 bg-white p-5 shadow-sm ${pick?.levelId === g.levelId ? 'border-amber-400' : 'border-transparent'}`}>
            <p className="text-lg font-bold text-slate-900">{g.title}</p>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              {g.lessons ? <span className="rounded-full bg-slate-100 px-2 py-0.5">{L(`${g.lessons} lessons`, `${arCount(g.lessons, AR_NOUN.lesson)}`)}</span> : null}
              {(g.minAge || g.maxAge) && <span className="rounded-full bg-slate-100 px-2 py-0.5">{L(`Ages ${g.minAge ?? ''}–${g.maxAge ?? ''}`, `سن ${g.minAge ?? ''}–${g.maxAge ?? ''}`)}</span>}
              {g.seatsLeft != null && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">{L(`${g.seatsLeft} seats left`, `فاضل ${arCount(g.seatsLeft, AR_NOUN.place)}`)}</span>}
              {g.endsAt && <Countdown to={g.endsAt} />}
            </div>
            {g.rewardPercent ? <p className="text-sm text-amber-800">{L(`Finish it and get ${g.rewardPercent}% off the full course`, `خلّصه وخد خصم ${g.rewardPercent}% على الكورس الكامل`)}</p> : null}
            {pick?.levelId !== g.levelId ? (
              <button type="button" disabled={g.seatsLeft === 0} onClick={() => setPick(g)} className="min-h-12 w-full rounded-xl bg-amber-500 font-bold text-white disabled:opacity-40">{L('I want it', 'عايزها')}</button>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <input aria-label={L('Parent first name', 'اسم ولي الأمر')} placeholder={L('Parent first name', 'اسم ولي الأمر')} className={inp} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} />
                  <input aria-label={L('Family name', 'اسم العيلة')} placeholder={L('Family name', 'اسم العيلة')} className={inp} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} />
                </div>
                <input aria-label={L('Mobile (WhatsApp)', 'الموبايل (واتساب)')} placeholder={L('Mobile (WhatsApp)', 'الموبايل (واتساب)')} dir="ltr" inputMode="tel" className={inp} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
                <input aria-label={L("Child's first name", 'اسم الطفل')} placeholder={L("Child's first name", 'اسم الطفل')} className={inp} value={f.childName} onChange={(e) => setF({ ...f, childName: e.target.value })} />
                <div className="grid grid-cols-[1fr_1.4fr_1.2fr] gap-2" dir="ltr">
                  <select aria-label={L('Day', 'اليوم')} className={inp} value={f.d} onChange={(e) => setF({ ...f, d: e.target.value })}><option value="">{L('Day', 'يوم')}</option>{Array.from({ length: 31 }, (_, n) => <option key={n} value={n + 1}>{n + 1}</option>)}</select>
                  <select aria-label={L('Month', 'الشهر')} className={inp} value={f.m} onChange={(e) => setF({ ...f, m: e.target.value })}><option value="">{L('Month', 'شهر')}</option>{MONTHS_EN.map((mo, n) => <option key={n} value={n + 1}>{L(mo, MONTHS_AR[n])}</option>)}</select>
                  <select aria-label={L('Year', 'السنة')} className={inp} value={f.y} onChange={(e) => setF({ ...f, y: e.target.value })}><option value="">{L('Year', 'سنة')}</option>{Array.from({ length: 30 }, (_, n) => new Date().getFullYear() - 3 - n).map((y) => <option key={y} value={y}>{y}</option>)}</select>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {(['MALE', 'FEMALE'] as const).map((gd) => <button key={gd} type="button" aria-pressed={f.gender === gd} onClick={() => setF({ ...f, gender: gd })} className={`min-h-12 rounded-xl border font-semibold ${f.gender === gd ? 'border-amber-500 bg-amber-500 text-white' : 'border-slate-200 text-slate-700'}`}>{gd === 'MALE' ? L('Boy', 'ولد') : L('Girl', 'بنت')}</button>)}
                </div>
                <input aria-hidden tabIndex={-1} autoComplete="off" className="hidden" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} name="website" />
                {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}{err.includes('ادخل') || err.toLowerCase().includes('sign in') ? <> — <Link href="/login?callbackUrl=%2Fdashboard%2Fparent-home" className="font-bold underline">{L('Sign in', 'ادخل')}</Link></> : null}</p>}
                <button type="button" disabled={!ok || busy} onClick={send} className="min-h-12 w-full rounded-xl bg-amber-500 font-bold text-white disabled:opacity-40">{busy ? '…' : L('Reserve the gift', 'احجز الهدية')}</button>
              </div>
            )}
          </section>
        ))}
        <p className="text-center text-sm text-slate-500">{L('Already have a family account? ', 'عندك حساب عيلة؟ ')}<Link href="/login?callbackUrl=%2Fdashboard%2Fparent-home" className="font-semibold text-indigo-700">{L('Sign in — the gift is on your home page', 'ادخل — الهدية في صفحتك الرئيسية')}</Link></p>
      </div>
    </div>
  )
}

export default function GiftPage() {
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View /></I18nProvider>
}
