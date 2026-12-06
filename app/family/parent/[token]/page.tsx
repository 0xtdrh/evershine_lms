'use client'

/**
 * Registration د2 (owner 6/12): a parent opens the link a student (who signed up alone) sent. Signed in with that mobile →
 * one button. A mobile that has an account → sign in first (comes back here). New → family name + password → the account
 * is made. Accepting moves the student into the parent's family account. API /api/family/parent/[token].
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

interface Info { student: string; firstName: string; phoneEnd: string; hasAccount: boolean; signedIn: boolean }

export default function ParentLinkPage({ params }: { params: Promise<{ token: string }> }) {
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
  const here = `/family/parent/${encodeURIComponent(token)}`

  useEffect(() => {
    fetch(`/api/family/parent/${encodeURIComponent(token)}`).then((r) => r.json()).then((j) => setInfo(j?.success ? j.data : 'bad')).catch(() => setInfo('bad'))
  }, [token])

  const accept = async (e?: React.FormEvent) => {
    e?.preventDefault()
    setErr(null)
    if (info && info !== 'bad' && !info.signedIn && pw !== pw2) return setErr(L('The two passwords are not the same', 'الباسوردين مش زي بعض'))
    setBusy(true)
    try {
      const r = await fetch(`/api/family/parent/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info !== 'bad' && info?.signedIn ? {} : { password: pw, lastName: last }) })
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
    <AuthLayout pageType="parent-link">
      {info === null ? <p className="text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
        : info === 'bad' ? (
          <div className="space-y-3 text-center text-sm text-slate-700">
            <p>{L('This link has expired or was already used. Ask the student for a new one.', 'اللينك ده انتهى أو اتستخدم قبل كده. اطلب من الطالب لينك جديد.')}</p>
            <Link href="/login" className="font-semibold text-blue-700 underline">{L('Go to sign in', 'روح لصفحة الدخول')}</Link>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-slate-700">
              {L(`Hello ${info.firstName}! ${info.student} made a TechNova account and asks you to follow and pay for the courses.`,
                `أهلاً ${info.firstName}! ${info.student} عمل حساب في TechNova وعايزك تتابع وتدفع الكورسات.`)}
            </p>
            <p className="text-xs text-slate-500">{L('If you accept, the student moves into your family account: you book and pay, and you see attendance, invoices and reports.', 'لو وافقت، الطالب هيتنقل لحساب عيلتك: انت اللي تحجز وتدفع، وتشوف الحضور والفواتير والتقارير.')}</p>
            {info.signedIn ? (
              <Button className="min-h-11 w-full" disabled={busy} onClick={() => accept()}>{L('Accept: add to my family', 'موافق: ضيفه لعيلتي')}</Button>
            ) : info.hasAccount ? (
              <div className="space-y-2 text-sm">
                <p className="text-slate-700">{L(`Your mobile (…${info.phoneEnd}) already has an account. Sign in, then you come back here to accept.`, `رقم موبايلك (…${info.phoneEnd}) عليه حساب. ادخل بيه، وهترجع هنا تقبل.`)}</p>
                <Button asChild className="min-h-11 w-full"><Link href={`/login?callbackUrl=${encodeURIComponent(here)}`}>{L('Sign in', 'ادخل')}</Link></Button>
              </div>
            ) : (
              <form onSubmit={accept} className="space-y-3">
                <p className="text-sm text-slate-700">{L(`You will sign in with your mobile (…${info.phoneEnd}) and the password you choose now.`, `هتدخل برقم موبايلك (…${info.phoneEnd}) والباسورد اللي هتختاره دلوقتي.`)}</p>
                <div><Label htmlFor="last">{L('Family name', 'اسم العيلة')}</Label><Input id="last" value={last} onChange={(e) => setLast(e.target.value)} maxLength={60} /></div>
                <div><Label htmlFor="pw">{L('Password (8+)', 'الباسورد (8 أو أكتر)')}</Label><Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required /></div>
                <div><Label htmlFor="pw2">{L('Password again', 'الباسورد تاني')}</Label><Input id="pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required /></div>
                <Button type="submit" className="min-h-11 w-full" disabled={busy}>{L('Make my account and accept', 'اعمل حسابي ووافق')}</Button>
              </form>
            )}
            {err && <p className="text-sm text-rose-600" role="alert">{err}</p>}
          </div>
        )}
    </AuthLayout>
  )
}
