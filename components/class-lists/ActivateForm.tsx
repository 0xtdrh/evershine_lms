'use client'

/**
 * Schools pack B piece 2 (owner 16/12): «فعّل حساب ابنك» — under a minute on a phone. The code (paper / link / QR) is the proof.
 * Not signed in: mobile + name + password (+ birth date / boy-girl when the school list did not give them) + photos yes / no.
 * Signed in as a family: one tap «add to my family». A mobile that already has an account → sign in first, then back here.
 * APIs: /api/public/activate (GET info, POST new account), /api/guardian-portal/school-children (POST, signed in).
 */
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { signIn, useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { L, useI18n } from '@/lib/i18n/client'

interface Info { status: 'OPEN' | 'USED' | 'HELD' | 'CANCELLED'; firstName?: string; className?: string; place?: string; needs?: { birth: boolean; gender: boolean } }

export function ActivateForm({ code: initial }: { code: string | null }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const router = useRouter()
  const { data: session } = useSession()
  const family = session?.user && ['PARENT', 'GUARDIAN'].includes(session.user.role)
  const [code, setCode] = useState(initial ?? '')
  const [info, setInfo] = useState<Info | null | 'bad'>(null)
  const [f, setF] = useState({ phone: '', firstName: '', lastName: '', password: '', password2: '', birthDate: '', gender: '' as '' | 'MALE' | 'FEMALE', photos: false })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const [done, setDone] = useState<{ held: boolean; child: string } | null>(null)
  const [hasAccount, setHasAccount] = useState(false)

  const look = async (c: string) => {
    setErr(null); setInfo(null)
    const r = await fetch(`/api/public/activate?code=${encodeURIComponent(c)}`)
    const j = await r.json().catch(() => null)
    if (!r.ok || !j?.success) { setInfo('bad'); if (j?.error?.message) setErr(bi(j.error.message)); return }
    setInfo(j.data)
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (initial) look(initial) }, [initial])

  const facts = () => ({ birthDate: f.birthDate || null, gender: f.gender || null, photos: f.photos })
  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (!family && f.password !== f.password2) return setErr(L('The two passwords are not the same', 'الباسوردين مش زي بعض'))
    setBusy(true)
    try {
      const r = family
        ? await fetch('/api/guardian-portal/school-children', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, ...facts() }) })
        : await fetch('/api/public/activate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code, phone: f.phone, firstName: f.firstName, lastName: f.lastName, password: f.password, ...facts() }) })
      const j = await r.json().catch(() => null)
      if (r.status === 409) { setHasAccount(true); return }
      if (!r.ok || !j?.success) return setErr(j?.error?.message ? bi(j.error.message) : L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.'))
      if (!family) await signIn('credentials', { redirect: false, email: j.data.phone, password: f.password })
      setDone({ held: !!j.data.held, child: j.data.child })
    } finally { setBusy(false) }
  }

  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value })
  const open = info && info !== 'bad' && info.status === 'OPEN' ? info : null

  return (
    <AuthLayout pageType="family-join" title={L('Activate your child\'s account', 'فعّل حساب ابنك')} sub={L('The code is on the paper the school gave you', 'الكود موجود في الورقة اللي المدرسة ادتهالك')}>
      {done ? (
        <div className="space-y-3 text-center text-sm text-slate-700">
          <p className="text-base font-semibold">{done.held
            ? L(`Thank you! We will confirm ${done.child} with the school and tell you.`, `شكراً! هنأكد ${done.child} مع المدرسة ونبلّغك.`)
            : L(`Done! ${done.child} is in your family account.`, `تمام! ${done.child} بقى في حساب عيلتك.`)}</p>
          {done.held && <p className="text-xs text-slate-500">{L('Your mobile is different from the one in the school list, so the school or TechNova confirms first.', 'رقم موبايلك مختلف عن اللي في كشف المدرسة، فالمدرسة أو TechNova بيأكدوا الأول.')}</p>}
          <Button onClick={() => router.push('/dashboard/my-children')}>{L('Open my children', 'افتح ولادي')}</Button>
        </div>
      ) : !open ? (
        <form onSubmit={(e) => { e.preventDefault(); look(code) }} className="space-y-3">
          {info && info !== 'bad' && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">{info.status === 'HELD' ? L('This code is waiting for the school to confirm.', 'الكود ده مستني تأكيد المدرسة.') : L('This code was already used. Sign in with the mobile that used it.', 'الكود ده اتستخدم قبل كده. ادخل بالموبايل اللي استخدمه.')}</p>}
          {info === 'bad' && <p className="rounded-md bg-rose-50 p-2 text-sm text-rose-800">{err ?? L('This code is wrong. Check it and try again.', 'الكود ده غلط. راجعه وجرّب تاني.')}</p>}
          <div><Label htmlFor="code">{L('Family code', 'كود العيلة')}</Label><Input id="code" dir="ltr" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="TN-XXXX-XXXX" autoComplete="off" required /></div>
          <Button type="submit" className="w-full">{L('Next', 'التالي')}</Button>
        </form>
      ) : hasAccount ? (
        <div className="space-y-3 text-center text-sm text-slate-700">
          <p>{L('This mobile already has an account with us. Sign in, and the child will be added with one tap.', 'الموبايل ده عليه حساب عندنا. ادخل، والطفل هينضاف بلمسة.')}</p>
          <Link href={`/login?callbackUrl=${encodeURIComponent(`/activate/${code}`)}`}><Button className="w-full">{L('Sign in', 'ادخل')}</Button></Link>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-3">
          <p className="rounded-md bg-blue-50 p-3 text-sm text-slate-800">{L(`This is ${open.firstName}'s account — ${open.className}, ${open.place}.`, `ده حساب ${open.firstName} — ${open.className}، ${open.place}.`)}</p>
          {!family && (<>
            <div><Label htmlFor="ph">{L('Your mobile', 'رقم موبايلك')}</Label><Input id="ph" dir="ltr" inputMode="tel" value={f.phone} onChange={set('phone')} placeholder="01xxxxxxxxx" required /></div>
            <div className="grid grid-cols-2 gap-2">
              <div><Label htmlFor="fn">{L('Your first name', 'اسمك')}</Label><Input id="fn" value={f.firstName} onChange={set('firstName')} required /></div>
              <div><Label htmlFor="ln">{L('Family name', 'اسم العيلة')}</Label><Input id="ln" value={f.lastName} onChange={set('lastName')} required /></div>
            </div>
            <div><Label htmlFor="pw">{L('Choose a password (8+)', 'اختار باسورد (8 أو أكتر)')}</Label><Input id="pw" type="password" value={f.password} onChange={set('password')} autoComplete="new-password" required /></div>
            <div><Label htmlFor="pw2">{L('The password again', 'الباسورد تاني')}</Label><Input id="pw2" type="password" value={f.password2} onChange={set('password2')} autoComplete="new-password" required /></div>
          </>)}
          {open.needs?.birth && <div><Label htmlFor="bd">{L(`${open.firstName}'s birth date`, `تاريخ ميلاد ${open.firstName}`)}</Label><Input id="bd" type="date" value={f.birthDate} onChange={set('birthDate')} required /></div>}
          {open.needs?.gender && (
            <div className="flex gap-2">{(['MALE', 'FEMALE'] as const).map((g) => (
              <Button key={g} type="button" variant={f.gender === g ? 'default' : 'outline'} className="flex-1" onClick={() => setF({ ...f, gender: g })}>{g === 'MALE' ? L('Boy', 'ولد') : L('Girl', 'بنت')}</Button>
            ))}</div>
          )}
          <label className="flex items-start gap-2 text-sm text-slate-700"><input type="checkbox" className="mt-1" checked={f.photos} onChange={(e) => setF({ ...f, photos: e.target.checked })} />
            <span>{L('TechNova may share photos of my child from the sessions (you can change this any time).', 'موافق إن TechNova تنشر صور ابني من الحصص (تقدر تغيّرها في أي وقت).')}</span></label>
          {err && <p className="rounded-md bg-rose-50 p-2 text-sm text-rose-800">{err}</p>}
          <Button type="submit" className="w-full" disabled={busy || (!!open.needs?.gender && !f.gender)}>{busy ? L('Please wait…', 'استنى…') : family ? L('Add to my family', 'ضيفه لعيلتي') : L('Activate', 'فعّل')}</Button>
          {!family && <p className="text-center text-xs text-slate-500">{L('Already have an account?', 'عندك حساب؟')} <Link className="underline" href={`/login?callbackUrl=${encodeURIComponent(`/activate/${code}`)}`}>{L('Sign in', 'ادخل')}</Link></p>}
        </form>
      )}
    </AuthLayout>
  )
}
