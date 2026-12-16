'use client'

/**
 * X02 (owner 29/11): the other parent opens the invite the first parent sent. Signed in with the invited mobile → one
 * button. A mobile that already has an account → sign in first (comes back here). New → last name + password → the
 * account is made and linked to the children. API /api/family/join/[token].
 */

import Link from 'next/link'
import { use, useEffect, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { L, useI18n } from '@/lib/i18n/client'

interface Info { from: string; firstName: string; role: 'FATHER' | 'MOTHER'; phoneEnd: string; children: string[]; hasAccount: boolean; signedIn: boolean }

export default function FamilyJoinPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const router = useRouter()
  const [info, setInfo] = useState<Info | null | 'bad'>(null)
  const [last, setLast] = useState('')
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const here = `/family/join/${encodeURIComponent(token)}`

  useEffect(() => {
    fetch(`/api/family/join/${encodeURIComponent(token)}`).then((r) => r.json()).then((j) => setInfo(j?.success ? j.data : 'bad')).catch(() => setInfo('bad'))
  }, [token])

  const accept = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setErr(null)
    if (info && info !== 'bad' && !info.signedIn && pw !== pw2) return setErr(L('The two passwords are not the same', 'الباسوردين مش زي بعض'))
    setBusy(true)
    try {
      const r = await fetch(`/api/family/join/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info !== 'bad' && info?.signedIn ? {} : { password: pw, lastName: last }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) return setErr(j?.error?.message ? bi(j.error.message) : L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.'))
      if (info !== 'bad' && info?.signedIn) return router.push('/dashboard/parent-home?joined=1')
      const res = await signIn('credentials', { redirect: false, email: j.data.phone, password: pw })
      router.push(res?.ok ? '/dashboard/parent-home?joined=1' : '/login')
    } finally {
      setBusy(false)
    }
  }

  return (
    // S972 (owner 15/12): the invited parent sees WHO invited them, not «TechNova made your family account»
    <AuthLayout pageType="family-join"
      title={info && info !== 'bad' && info.from
        ? L(`${info.from} invited you to follow the children together`, info.role === 'FATHER' ? `${info.from} دعتك تتابع الأولاد معاها` : `${info.from} دعاك تتابعي الأولاد معاه`)
        : undefined}
      sub={info && info !== 'bad' && info.role === 'MOTHER'
        ? L('Choose a password to follow lessons, attendance and payments from your own account.', 'اختاري باسورد علشان تتابعي الحصص والحضور والفلوس من حسابك.')
        : undefined}>
      {info === null ? <p className="text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
        : info === 'bad' ? (
          <div className="space-y-3 text-center text-sm text-slate-700">
            <p>{L('This invite has expired or was already used. Ask for a new one.', 'الدعوة دي انتهت أو اتستخدمت قبل كده. اطلب دعوة جديدة.')}</p>
            <Link href="/login" className="font-semibold text-blue-700 underline">{L('Go to sign in', 'روح لصفحة الدخول')}</Link>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              {L(`Hello ${info.firstName}! ${info.from} invited you, as the ${info.role === 'FATHER' ? 'father' : 'mother'}, to follow: ${info.children.join(', ')}.`,
                (info.role === 'MOTHER' ? `أهلاً ${info.firstName}! ${info.from} دعاكِ بصفتك الأم تتابعي: ${info.children.join('، ')}.` : `أهلاً ${info.firstName}! ${info.from} دعتك بصفتك الأب تتابع: ${info.children.join('، ')}.`))}
            </p>
            <p className="text-xs text-slate-500">{L('You will see attendance, invoices, reports and lessons, and you can pay.', info.role === 'MOTHER' ? 'هتشوفي الحضور والفواتير والتقارير والدروس، وتقدري تدفعي.' : 'هتشوف الحضور والفواتير والتقارير والدروس، وتقدر تدفع.')}</p>
            {info.signedIn ? (
              <Button className="min-h-11 w-full" disabled={busy} onClick={() => accept()}>{L('Accept and follow the children', info.role === 'MOTHER' ? 'اقبلي وتابعي الأولاد' : 'اقبل وتابع الأولاد')}</Button>
            ) : info.hasAccount ? (
              <div className="space-y-2 text-sm">
                <p className="text-slate-700">{L(`Your mobile (…${info.phoneEnd}) already has an account. Sign in, then you come back here to accept.`, `رقم موبايلك (…${info.phoneEnd}) عليه حساب. ادخل بيه، وهترجع هنا تقبل.`)}</p>
                <Button asChild className="min-h-11 w-full"><Link href={`/login?callbackUrl=${encodeURIComponent(here)}`}>{L('Sign in', 'ادخل')}</Link></Button>
              </div>
            ) : (
              <form onSubmit={accept} className="space-y-3">
                <p className="text-sm text-slate-700">{L(`You will sign in with your mobile (…${info.phoneEnd}) and the password you choose now.`, info.role === 'MOTHER' ? `هتدخلي برقم موبايلك (…${info.phoneEnd}) والباسورد اللي هتختاريه دلوقتي.` : `هتدخل برقم موبايلك (…${info.phoneEnd}) والباسورد اللي هتختاره دلوقتي.`)}</p>
                <div><Label htmlFor="last">{L('Family name', 'اسم العيلة')}</Label><Input id="last" value={last} onChange={(e) => setLast(e.target.value)} maxLength={60} /></div>
                <div><Label htmlFor="pw">{L('Password (8+)', 'الباسورد (8 أو أكتر)')}</Label><Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required /></div>
                <div><Label htmlFor="pw2">{L('Password again', 'الباسورد تاني')}</Label><Input id="pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required /></div>
                <Button type="submit" className="min-h-11 w-full" disabled={busy}>{L('Make my account and follow', info.role === 'MOTHER' ? 'اعملي حسابي وتابعي' : 'اعمل حسابي وتابع')}</Button>
              </form>
            )}
            {err && <p className="text-sm text-rose-600" role="alert">{err}</p>}
          </div>
        )}
    </AuthLayout>
  )
}
