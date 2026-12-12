'use client'

/**
 * Registration د1 (owner 6/12): a visitor on /register chooses ONE of two ways —
 *  1. «Continue yourself»: the account first (one minute, no payment), then straight back here to the same step
 *     (course / city / level kept in the link) — or sign in when the family already has an account;
 *  2. «Quick: we call you»: name + mobile + governorate + city (+ the child's age) → a CRM file and a call from the
 *     secretary in working hours. No account, no password.
 */
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { PhoneCall, UserPlus, LogIn, Check } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { GOVERNORATES, governorate } from '@/lib/places/egypt'

const inp = 'h-12 w-full rounded-xl border border-slate-200 bg-white px-3 text-base outline-none focus:border-indigo-400 focus:ring-4 focus:ring-indigo-100'

export function RegisterStart() {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const [back, setBack] = useState('/register')
  const [src, setSrc] = useState<string | null>(null)
  const [quick, setQuick] = useState(false)
  const [f, setF] = useState({ name: '', phone: '', governorate: 'red-sea', city: '', age: '', website: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ covered: boolean } | null>(null)
  useEffect(() => {
    setBack(`${window.location.pathname}${window.location.search}`)
    setSrc(new URLSearchParams(window.location.search).get('src'))
  }, [])
  const cb = encodeURIComponent(back)
  const ok = f.name.trim().length >= 2 && f.phone.replace(/\D/g, '').length >= 10 && !!f.city

  const send = async () => {
    setBusy(true); setErr(null)
    try {
      const r = await fetch('/api/public/register/callback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: f.name, phone: f.phone, governorate: f.governorate, city: f.city, childAge: f.age ? Number(f.age) : null, source: src || 'CALLBACK', website: f.website }) })
      const j = await r.json().catch(() => null)
      if (r.status === 429) return setErr(L('Too many tries. Try again later.', 'محاولات كتير. جرّب كمان شوية.'))
      if (!r.ok || !j?.success) {
        const d = Array.isArray(j?.error?.details) ? (j.error.details as { message: string }[])[0] : null
        return setErr(bi(d?.message || j?.error?.message || L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.')))
      }
      setDone(j.data)
    } catch { setErr(L('No connection. Try again.', 'مفيش اتصال. جرّب تاني.')) } finally { setBusy(false) }
  }

  if (done) {
    return (
      <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-900" role="status">
        <p className="flex items-center gap-2 text-lg font-bold"><Check className="h-5 w-5" />{L('Got it! We will call you', 'وصلنا! هنكلمك')}</p>
        <p>{L('Within an hour in working hours. In a hurry? Message us on WhatsApp.', 'خلال ساعة في مواعيد العمل. مستعجل؟ ابعتلنا على واتساب.')}</p>
        {!done.covered && <p className="text-sm">{L('We have no branch in your city yet — we will tell you about online classes and when we open near you.', 'لسه مفيش فرع لينا في مدينتك — هنقولك على الأونلاين ولما نفتح جنبك.')}</p>}
        <Link href={`/signup?callbackUrl=${cb}`} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-emerald-300 bg-white px-4 text-sm font-semibold text-emerald-800"><UserPlus className="h-4 w-4" />{L('Or continue yourself now', 'أو كمّل بنفسك دلوقتي')}</Link>
      </section>
    )
  }

  return (
    <section className="space-y-3">
      <div className="space-y-3 rounded-2xl border-2 border-indigo-200 bg-white p-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900">{L('Continue yourself', 'كمّل بنفسك')}</h2>
          <p className="text-sm text-slate-600">{L('Make your account, choose the group and book — now.', 'اعمل حسابك واختار الجروب واحجز — دلوقتي.')}</p>
        </div>
        <Link href={`/signup?callbackUrl=${cb}`} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-indigo-600 text-base font-bold text-white"><UserPlus className="h-5 w-5" />{L('Make your account', 'اعمل حسابك')}</Link>
        <p className="text-center text-xs font-semibold text-emerald-700">{L('One minute · no payment now', 'دقيقة واحدة · من غير دفع دلوقتي')}</p>
        <Link href={`/login?callbackUrl=${cb}`} className="flex min-h-11 items-center justify-center gap-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700"><LogIn className="h-4 w-4" />{L('I have an account · sign in', 'عندي حساب · ادخل')}</Link>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <button type="button" aria-expanded={quick} onClick={() => setQuick(!quick)} className="flex w-full items-start gap-3 text-start">
          <PhoneCall className="mt-1 h-5 w-5 shrink-0 text-emerald-600" />
          <span className="flex-1"><span className="block text-lg font-bold text-slate-900">{L('Quick: we call you', 'سجّل بسرعة · هنكلمك')}</span><span className="block text-sm text-slate-600">{L('Just your name and mobile — we call and arrange everything with you.', 'اسمك وموبايلك بس — هنكلمك ونرتّب كل حاجة معاك.')}</span></span>
        </button>
        {quick && (
          <div className="space-y-2">
            <input aria-label={L('Your name', 'اسمك')} placeholder={L('Your name', 'اسمك')} className={inp} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoComplete="name" />
            <input aria-label={L('Mobile (WhatsApp)', 'الموبايل (واتساب)')} placeholder={L('Mobile (WhatsApp)', 'الموبايل (واتساب)')} className={inp} dir="ltr" inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} autoComplete="tel" />
            <div className="grid grid-cols-2 gap-2">
              <select aria-label={L('Governorate', 'المحافظة')} className={inp} value={f.governorate} onChange={(e) => setF({ ...f, governorate: e.target.value, city: '' })}>{GOVERNORATES.map((g) => <option key={g.key} value={g.key}>{L(g.en, g.ar)}</option>)}</select>
              <select aria-label={L('City', 'المدينة')} className={inp} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })}><option value="">{L('City', 'المدينة')}</option>{(governorate(f.governorate)?.cities ?? []).map((x) => <option key={x.key} value={x.key}>{L(x.en, x.ar)}</option>)}</select>
            </div>
            <input aria-label={L("Child's age (optional)", 'سن الطفل (اختياري)')} placeholder={L("Child's age (optional)", 'سن الطفل (اختياري)')} className={inp} inputMode="numeric" value={f.age} onChange={(e) => setF({ ...f, age: e.target.value.replace(/\D/g, '').slice(0, 2) })} />
            <input aria-hidden tabIndex={-1} autoComplete="off" className="hidden" name="website" value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })} />
            {err && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800">{err}</p>}
            <button type="button" disabled={!ok || busy} onClick={send} className="min-h-12 w-full rounded-xl bg-emerald-600 text-base font-bold text-white disabled:opacity-40">{busy ? L('Sending…', 'بيتبعت…') : L('Call me', 'كلّموني')}</button>
            {/* final test 12/12 (B14): a grey button with no reason — say what is still missing once they started typing */}
            {!ok && (f.name || f.phone) && (
              <p className="text-center text-xs text-slate-600" data-testid="callback-missing">
                {f.name.trim().length < 2 ? L('Write your name', 'اكتب اسمك')
                  : f.phone.replace(/\D/g, '').length < 10 ? L('Write the full mobile number (11 digits, starts with 01)', 'اكتب رقم الموبايل كامل (11 رقم، بيبدأ بـ 01)')
                  : L('Choose your city', 'اختار مدينتك')}
              </p>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
