'use client'

/**
 * Partners B1: a person of a partner body opens the one-time link and chooses the password (TechNova never types or
 * sees it). Then signs in and lands in the portal. API /api/partner-portal/setup/[token].
 */
import Link from 'next/link'
import { use, useEffect, useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { I18nProvider, L, useI18n } from '@/lib/i18n/client'

function Setup({ token }: { token: string }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const router = useRouter()
  const [info, setInfo] = useState<{ name: string; partner: string; loginHint: string } | null | 'bad'>(null)
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const api = `/api/partner-portal/setup/${encodeURIComponent(token)}`

  useEffect(() => { fetch(api).then((r) => r.json()).then((j) => setInfo(j?.success ? j.data : 'bad')).catch(() => setInfo('bad')) }, [api])

  const submit = async (e: React.FormEvent) => {
    e.preventDefault()
    setErr(null)
    if (pw !== pw2) return setErr(L('The two passwords are not the same', 'الباسوردين مش زي بعض'))
    setBusy(true)
    try {
      const r = await fetch(api, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) })
      const j = await r.json().catch(() => null)
      if (!r.ok || !j?.success) return setErr(j?.error?.message ? bi(j.error.message).replace('باسورد الموظف', 'الباسورد').replace('A staff password', 'The password') : L('Something went wrong. Try again.', 'حصلت مشكلة. جرّب تاني.'))
      const res = await signIn('credentials', { redirect: false, email: j.data.login, password: pw })
      router.push(res?.ok ? '/partner?s=start' : '/login')
    } finally { setBusy(false) }
  }

  return (
    <AuthLayout pageType="account-setup">
      {info === null ? <p className="text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
        : info === 'bad' ? (
          <div className="space-y-3 text-center text-sm text-slate-700">
            <p>{L('This link has expired or was already used. Ask TechNova for a new one.', 'اللينك ده انتهى أو اتستخدم قبل كده. اطلب من TechNova لينك جديد.')}</p>
            <Link href="/login" className="font-semibold text-blue-700 underline">{L('Go to sign in', 'روح لصفحة الدخول')}</Link>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4">
            <p className="text-sm text-slate-700">{L(`Welcome ${info.name}! This is your account in the TechNova portal of ${info.partner}. You will sign in with ${info.loginHint} and the password you choose now.`, `أهلاً ${info.name}! ده حسابك في بوابة TechNova بتاعة ${info.partner}. هتدخل بـ ${info.loginHint} والباسورد اللي هتختاره دلوقتي.`)}</p>
            <div><Label htmlFor="pw">{L('Password (10+, letters and numbers)', 'الباسورد (10 أو أكتر، حروف وأرقام)')}</Label><Input id="pw" type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="new-password" required /></div>
            <div><Label htmlFor="pw2">{L('Password again', 'الباسورد تاني')}</Label><Input id="pw2" type="password" value={pw2} onChange={(e) => setPw2(e.target.value)} autoComplete="new-password" required /></div>
            {err && <p role="alert" className="text-sm font-semibold text-rose-700">{err}</p>}
            <Button type="submit" className="h-11 w-full" disabled={busy}>{L('Save and open the portal', 'احفظ وافتح البوابة')}</Button>
          </form>
        )}
    </AuthLayout>
  )
}

export default function PartnerSetupPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><Setup token={token} /></I18nProvider>
}
