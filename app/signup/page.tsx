'use client'

/**
 * Six phases 1-A: the family makes its account (parent, or a student alone — any age since د2 6/12; under 12 the secretary calls). Ready at once: the page signs in with
 * the phone + password and opens "My children", where the family adds its children and sees the courses that suit them.
 * API POST /api/public/account. A phone that already has an account is sent to sign in / reset the password.
 */

import { cairoToday } from '@/lib/dates/cairo'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { L, useI18n } from '@/lib/i18n/client'
import { GOVERNORATES, governorate } from '@/lib/places/egypt'
import { normalizePhone } from '@/lib/site/request-rules'

type Who = 'PARENT' | 'SELF'
const FIELD_ORDER = ['firstName', 'lastName', 'phone', 'email', 'dob', 'gender', 'governorate', 'city', 'password', 'password2', 'agree']
const FIELD_ID: Record<string, string> = { firstName: 'fn', lastName: 'ln', phone: 'ph', email: 'em', dob: 'dob', gender: 'gd', governorate: 'gov', city: 'ci', password: 'pw', password2: 'pw2', agree: 'agree' }
const Bad = ({ m }: { m?: string }) => (m ? <p className="mt-1 text-xs font-medium text-red-700">{m}</p> : null)

export default function SignupPage() {
  const { locale } = useI18n()
  /** server messages are 'English · عربي' */
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const router = useRouter()
  const [who, setWho] = useState<Who>('PARENT')
  const [f, setF] = useState({ firstName: '', lastName: '', phone: '', email: '', password: '', password2: '', relationship: '', country: 'Egypt', city: '', governorate: '', dob: '', gender: '', website: '' })
  const [agree, setAgree] = useState(false)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [exists, setExists] = useState(false)
  /** B05 (11/12): every wrong field at once, each message under its own field */
  const [bad, setBad] = useState<Record<string, string>>({})
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setF({ ...f, [k]: e.target.value }); if (bad[k]) setBad(({ [k]: _drop, ...rest }) => rest) }

  const [partner, setPartner] = useState<{ code: string; name: string } | null>(null)
  const [referral, setReferral] = useState('')
  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search)
      // a friend's link opens the registration first, so his code sits inside callbackUrl
      const r = q.get('ref') ?? new URLSearchParams((q.get('callbackUrl') ?? '').split('?')[1] ?? '').get('ref')
      if (r) setReferral(r)
      const code = new URLSearchParams(window.location.search).get('partner')
      if (code) fetch(`/api/public/partner-code?code=${encodeURIComponent(code)}`).then((r) => r.json()).then((j) => { if (j?.success) { setPartner({ code, name: j.data.name }); if (j.data.governorate) setF((x) => (x.governorate ? x : { ...x, governorate: j.data.governorate, city: j.data.city ?? '' })) } }).catch(() => null)
    } catch { /* ignore */ }
  }, [])
  const today = cairoToday()
  const checkAll = (): Record<string, string> => {
    const p: Record<string, string> = {}
    if (f.firstName.trim().length < 2) p.firstName = L('Write the first name', 'اكتب الاسم الأول')
    if (f.lastName.trim().length < 2) p.lastName = L('Write the family name', 'اكتب اسم العيلة')
    if (!normalizePhone(f.phone)) p.phone = L('Write a correct mobile (11 digits, starts with 01)', 'اكتب رقم موبايل صحيح (11 رقم بيبدأ بـ 01)')
    if (f.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) p.email = L('This e-mail is not correct', 'الإيميل ده مش مظبوط')
    if (who === 'SELF') {
      if (!f.dob) p.dob = L('Choose the date of birth', 'اختار تاريخ الميلاد')
      else if (f.dob > today) p.dob = L('The date of birth is in the future', 'تاريخ الميلاد في المستقبل')
      if (!f.gender) p.gender = L('Choose', 'اختار')
    }
    if (!f.governorate) p.governorate = L('Choose the governorate', 'اختار المحافظة')
    if (f.city.trim().length < 2) p.city = L('Choose the city', 'اختار المدينة')
    if (f.password.length < 8) p.password = L('8 characters or more', '8 حروف أو أكتر')
    else if (f.password.replace(/\D/g, '') && f.password.replace(/\D/g, '') === f.phone.replace(/\D/g, '')) p.password = L('Do not use your mobile as the password', 'متستخدمش رقم الموبايل كباسورد')
    if (f.password2 !== f.password) p.password2 = L('Not the same as the password', 'مش زي الباسورد')
    if (!agree) p.agree = L('Please accept the terms', 'لازم توافق على الشروط')
    return p
  }
  // S2547: a corrected field loses its red line at once (it stayed red until the next «make the account»)
  useEffect(() => {
    if (!Object.keys(bad).length) return
    const now = checkAll()
    const left = Object.fromEntries(Object.keys(bad).filter((k) => now[k]).map((k) => [k, now[k]]))
    if (Object.keys(left).length === Object.keys(bad).length) return
    setBad(left)
    if (!Object.keys(left).length) setErr(null)
  }, [f, agree]) // eslint-disable-line react-hooks/exhaustive-deps
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null); setExists(false)
    const problems = checkAll()
    setBad(problems)
    if (Object.keys(problems).length) {
      const first = FIELD_ORDER.find((k) => problems[k])
      if (first) document.getElementById(FIELD_ID[first])?.focus()
      return setErr(Object.keys(problems).length === 1 ? problems[first!] : L(`Please check ${Object.keys(problems).length} fields (in red)`, `راجع ${Object.keys(problems).length} خانات (باللون الأحمر)`))
    }
    setBusy(true)
    try {
      const body = { who, firstName: f.firstName, lastName: f.lastName, phone: f.phone, email: f.email || null, password: f.password, relationship: who === 'PARENT' ? f.relationship || null : null, country: f.country, city: f.city, governorate: f.governorate && f.governorate !== 'abroad' ? f.governorate : null, dob: who === 'SELF' ? f.dob : null, gender: who === 'SELF' ? f.gender || null : null, agree: true, website: f.website, partnerCode: partner?.code ?? null, referral: referral.trim() || null }
      const r = await fetch('/api/public/account', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const j = await r.json().catch(() => null)
      if (r.status === 429) return setErr(L('Too many tries. Try again later.', 'محاولات كتير. جرّب كمان شوية.'))
      if (!r.ok || !j?.success) {
        if (j?.error?.code === 'ACCOUNT_EXISTS') setExists(true)
        const all = Array.isArray(j?.error?.details) ? (j.error.details as { field: string; message: string }[]) : []
        if (all.length) setBad(Object.fromEntries(all.map((x) => [x.field, x.message.includes(' · ') ? bi(x.message) : L('Check this field', 'راجع الخانة دي')])))
        const d = all[0] ?? null
        const fieldName: Record<string, string> = { firstName: L('the first name', 'الاسم الأول'), lastName: L('the family name', 'اسم العيلة'), phone: L('the mobile number', 'رقم الموبايل'), email: L('the e-mail', 'الإيميل'), password: L('the password', 'الباسورد'), city: L('the city', 'المدينة'), country: L('the country', 'الدولة'), dob: L('the date of birth', 'تاريخ الميلاد') }
        const msg = d ? (d.message.includes(' · ') ? bi(d.message) : `${L('Check', 'راجع')} ${fieldName[d.field] ?? d.field}`) : null
        return setErr(msg || (j?.error?.message ? bi(j.error.message) : null) || L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.'))
      }
      const res = await signIn('credentials', { redirect: false, email: j.data.phone, password: f.password })
      let next = '/dashboard/my-children?welcome=1'
      try {
        const cb = new URLSearchParams(window.location.search).get('callbackUrl')
        if (cb && cb.startsWith('/dashboard/my-children')) next = `${cb}${cb.includes('?') ? '&' : '?'}welcome=1`
        // Registration د1 (owner 6/12): the account first, then straight back to the registration step the family was going to
        else if (cb && /^\/register(\?|$)/.test(cb)) next = cb
        // NV20 (22/12): «ابدأ الأسبوع المجاني» on /gym → after the account, straight to the brain gym's family page (was: «my family»)
        else if (cb && /^\/dashboard\/daily\/family(\?|$)/.test(cb)) next = cb
      } catch { /* ignore */ }
      router.push(res?.ok ? next : '/login')
    } catch {
      setErr(L('No connection. Try again.', 'مفيش اتصال. جرّب تاني.'))
    } finally {
      setBusy(false)
    }
  }

  const choice = (w: Who, title: string, sub: string) => (
    <button type="button" onClick={() => setWho(w)} aria-pressed={who === w}
      className={`flex-1 rounded-2xl border-2 p-3 text-start transition ${who === w ? 'border-blue-600 bg-blue-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
      <span className="block text-sm font-semibold text-slate-900">{title}</span>
      <span className="block text-xs text-slate-600">{sub}</span>
    </button>
  )

  return (
    // S1007 (owner 15/12): a partner's link shows «TechNova × <partner>» as the heading
    <AuthLayout pageType="signup" title={partner ? `TechNova × ${partner.name}` : undefined}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <p className="rounded-2xl bg-emerald-50 p-3 text-center text-sm font-semibold text-emerald-800">{L('One minute · no payment now', 'دقيقة واحدة · من غير دفع دلوقتي')}</p>
        {partner ? <p className="rounded-2xl bg-violet-50 p-3 text-sm text-violet-900">{L(`You are signing up through ${partner.name}.`, `انت بتسجّل عن طريق ${partner.name}.`)}</p> : null}
        <div className="flex gap-2">
          {choice('PARENT', L('I am a parent', 'أنا ولي أمر'), L('For my child(ren)', 'لابني أو ولادي'))}
          {choice('SELF', L('I am the student', 'أنا الطالب'), L('Any age · with your own mobile', 'أي سن · بموبايلك انت'))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="fn">{L('First name', 'الاسم الأول')}</Label><Input id="fn" value={f.firstName} onChange={set('firstName')} autoComplete="given-name" required aria-invalid={!!bad.firstName} className={bad.firstName ? 'border-red-500' : ''} /><Bad m={bad.firstName} /></div>
          <div><Label htmlFor="ln">{L('Family name', 'اسم العيلة')}</Label><Input id="ln" value={f.lastName} onChange={set('lastName')} autoComplete="family-name" required aria-invalid={!!bad.lastName} className={bad.lastName ? 'border-red-500' : ''} /><Bad m={bad.lastName} /></div>
        </div>
        <div><Label htmlFor="ph">{L('Mobile (WhatsApp) — you sign in with it', 'الموبايل (واتساب) — بتدخل بيه')}</Label><Input id="ph" dir="ltr" inputMode="tel" placeholder="01012345678" value={f.phone} onChange={set('phone')} autoComplete="tel" required aria-invalid={!!bad.phone} className={bad.phone ? 'border-red-500' : ''} /><Bad m={bad.phone} /></div>
        <div><Label htmlFor="em">{L('E-mail (optional)', 'الإيميل (اختياري)')}</Label><Input id="em" dir="ltr" type="email" value={f.email} onChange={set('email')} autoComplete="email" aria-invalid={!!bad.email} className={bad.email ? 'border-red-500' : ''} /><Bad m={bad.email} /></div>
        {who === 'SELF' ? (
          <div className="grid grid-cols-2 gap-3">
            <div><Label htmlFor="dob">{L('Date of birth', 'تاريخ الميلاد')}</Label><Input id="dob" type="date" dir="ltr" max={today} value={f.dob} onChange={set('dob')} required aria-invalid={!!bad.dob} className={bad.dob ? 'border-red-500' : ''} /><Bad m={bad.dob} /></div>
            <div><Label htmlFor="gd">{L('Gender', 'النوع')}</Label>
              <select id="gd" value={f.gender} onChange={set('gender')} className="h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm"><option value="">—</option><option value="MALE">{L('Male', 'ذكر')}</option><option value="FEMALE">{L('Female', 'أنثى')}</option></select><Bad m={bad.gender} /></div>
          </div>
        ) : (
          <div><Label htmlFor="rel">{L('You are the child’s…', 'انت بالنسبة للطفل…')}</Label>
            <select id="rel" value={f.relationship} onChange={set('relationship')} className="h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm"><option value="">—</option><option value="Father">{L('Father', 'الأب')}</option><option value="Mother">{L('Mother', 'الأم')}</option><option value="Other">{L('Other', 'تاني')}</option></select></div>
        )}
        {/* Registration د1 (owner 6/12): governorate → city from the list (the family sees the branches of its city) */}
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="gov">{L('Governorate', 'المحافظة')}</Label>
            <select id="gov" value={f.governorate} onChange={(e) => setF({ ...f, governorate: e.target.value, city: '', country: e.target.value === 'abroad' ? '' : 'Egypt' })} className="h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm" required>
              <option value="">—</option>{GOVERNORATES.map((g) => <option key={g.key} value={g.key}>{L(g.en, g.ar)}</option>)}<option value="abroad">{L('Outside Egypt', 'برّه مصر')}</option>
            </select><Bad m={bad.governorate} /></div>
          {f.governorate === 'abroad' ? (
            <div><Label htmlFor="co">{L('Country', 'الدولة')}</Label><Input id="co" value={f.country} onChange={set('country')} autoComplete="country-name" required /></div>
          ) : (
            <div><Label htmlFor="ci">{L('City', 'المدينة')}</Label>
              <select id="ci" value={f.city} onChange={set('city')} disabled={!f.governorate} className="h-10 w-full rounded-2xl border border-slate-200 bg-white px-3 text-sm disabled:opacity-50" required>
                <option value="">—</option>{(governorate(f.governorate)?.cities ?? []).map((x) => <option key={x.key} value={x.key}>{L(x.en, x.ar)}</option>)}
              </select><Bad m={bad.city} /></div>
          )}
        </div>
        {f.governorate === 'abroad' && <div><Label htmlFor="ci2">{L('City', 'المدينة')}</Label><Input id="ci2" value={f.city} onChange={set('city')} autoComplete="address-level2" required /></div>}
        <div className="grid grid-cols-2 gap-3">
          <div><Label htmlFor="pw">{L('Password (8+)', 'الباسورد (8 أو أكتر)')}</Label><Input id="pw" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" required aria-invalid={!!bad.password} className={bad.password ? 'border-red-500' : ''} /><Bad m={bad.password} /></div>
          <div><Label htmlFor="pw2">{L('Again', 'تاني')}</Label><Input id="pw2" type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" required aria-invalid={!!bad.password2} className={bad.password2 ? 'border-red-500' : ''} /><Bad m={bad.password2} /></div>
        </div>
        <div><Label htmlFor="ref">{L('Invite code from a friend (optional)', 'كود دعوة من صديق (اختياري)')}</Label><Input id="ref" dir="ltr" value={referral} onChange={(e) => setReferral(e.target.value)} placeholder="TN-REF-…" /></div>
        <input type="text" name="website" value={f.website} onChange={set('website')} tabIndex={-1} autoComplete="off" aria-hidden="true" className="hidden" />
        <label className="flex items-start gap-2 text-sm text-slate-700">
          <input id="agree" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-5 w-5" />
          <span>{L('I agree to the terms of use and privacy, including photos of the sessions and publishing them on the TechNova pages.', 'موافق على شروط الاستخدام والخصوصية، ومنها تصوير الحصص ونشر الصور على صفحات TechNova.')} <Link href="/policies" target="_blank" className="text-blue-700 underline">{L('Read them', 'اقرأها')}</Link></span>
        </label>
        <Bad m={bad.agree} />
        {err ? (
          <div role="alert" className="rounded-2xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">
            {err}
            {exists ? <div className="mt-2 flex gap-3"><Link href="/login" className="font-semibold underline">{L('Sign in', 'ادخل')}</Link><Link href="/forgot-password" className="font-semibold underline">{L('Forgot the password', 'نسيت الباسورد')}</Link></div> : null}
          </div>
        ) : null}
        <Button type="submit" size="lg" disabled={busy} className="h-11 w-full rounded-2xl text-sm font-semibold">{busy ? L('Creating…', 'بيتعمل…') : L('Create the account', 'اعمل الحساب')}</Button>
      </form>
    </AuthLayout>
  )
}
