'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { getSession, signIn } from 'next-auth/react'
import { PasskeySignInButton } from '@/components/security/Passkey'
import { useRouter } from 'next/navigation'
import { notify } from '@/lib/notify'
import { z } from 'zod'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { motion, AnimatePresence } from 'framer-motion'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { L, useI18n } from '@/lib/i18n/client'
import { Lock, Eye, EyeOff, AlertCircle, Mail } from 'lucide-react'
import { toLatinDigits } from '@/lib/digits'

const loginSchema = z.object({
  // Email, a parent's phone number, or a student's registration number (resolved server-side, lib/portal-login.ts)
  email:    z.string().trim().min(3, 'Enter your email, phone or registration number · اكتب الإيميل أو التليفون أو رقم القيد')
    .refine((v) => v.includes('@') ? z.string().email().safeParse(v).success : /^[+\d][\d\s\-()]{6,}$/.test(toLatinDigits(v)) || /^tn[\s/\-._]?\d{4}[\s/\-._]?\d{1,6}$/i.test(v) || /^[a-z]+\d{4,6}$/i.test(v) || /^[a-z]{2,12}\.tn\d{2,6}$/i.test(v.trim()), 'Enter a valid email, phone or registration number · اكتب بيانات دخول صحيحة'),
  password: z.string().min(8, 'Password must be at least 8 characters · الباسورد 8 حروف على الأقل'),
})
type LoginForm = z.infer<typeof loginSchema>

/** The schema messages are «English · Arabic»: show only the screen's language. */
const pickLang = (m?: string) => { const [en, ar] = String(m ?? '').split(' · '); return ar ? L(en, ar) : en }

function getRoleHome(role?: string | null) {
  switch (role) {
    case 'TEACHER':
      return '/dashboard/teacher'
    case 'PARENT':
    case 'GUARDIAN':
      return '/dashboard/parent-home' // phase 2 (28/11): the new mobile home
    default:
      return '/dashboard'
  }
}

function resolvePostLoginUrl(callbackUrl: string, role?: string | null) {
  const roleHome = getRoleHome(role)

  try {
    const target = new URL(callbackUrl, window.location.origin)
    if (target.origin !== window.location.origin) return roleHome

    const targetPath = `${target.pathname}${target.search}${target.hash}`
    if (target.pathname === '/' || target.pathname === '/login' || target.pathname === '/dashboard') {
      return roleHome
    }

    return targetPath
  } catch {
    return roleHome
  }
}

const DEFAULT_PASSWORD_MESSAGE = () => L(
  'This account still has its initial password, which is not safe. Please contact your branch to receive a temporary password.',
  'الحساب ده لسه بالباسورد الأولاني ومش آمن. كلّم الفرع ياخدلك باسورد مؤقت.')
const TOO_MANY_ATTEMPTS_MESSAGE = () => L(
  'Too many failed attempts. For your security, sign-in is paused for 15 minutes. Please try again later or contact your branch.',
  'محاولات غلط كتير. علشان أمانك الدخول واقف 15 دقيقة. جرّب بعدين أو كلّم الفرع.')

export default function LoginPage() {
  useI18n() // re-render on a language switch
  const router = useRouter()
  const [isLoading, setIsLoading]       = useState(false)
  const [formError, setFormError]       = useState<string | null>(null)
  // A message chosen when the page opens is kept as a recipe: the language is read only after this page's first effect (FB02)
  const [openError, setOpenError]       = useState<(() => string) | null>(null)
  const [callbackUrl, setCallbackUrl]   = useState('/dashboard')
  const [showPassword, setShowPassword] = useState(false)
  const [needCode, setNeedCode]         = useState(false)
  const [otp, setOtp]                   = useState('')

  useEffect(() => {
    // 9/12: the ID cards kept for offline belong to the last person — never leave them on a signed-out phone
    try { localStorage.removeItem('tn_cards') } catch { /* private mode */ }
    try {
      const sp = new URLSearchParams(window.location.search)
      setCallbackUrl(sp.get('callbackUrl') || '/dashboard')
      const err = sp.get('error')
      if (sp.get('code') === 'default_password') setOpenError(() => () => DEFAULT_PASSWORD_MESSAGE())
      else if (sp.get('code') === 'too_many_attempts') setOpenError(() => () => TOO_MANY_ATTEMPTS_MESSAGE())
      else if (sp.get('code') === 'idle') setOpenError(() => () => L('You were signed out because nothing was used for a while.', 'خرجت لأن مفيش استخدام فترة.'))
      else if (sp.get('code') === '2fa_ready') notify.success(L('Two-step sign-in is on', 'التحقق بخطوتين اشتغل'), { description: L('Sign in with your password and the code from the app.', 'ادخل بالباسورد والكود اللي في التطبيق.') })
      else if (err) setOpenError(() => () => L('Authentication failed. Please check your credentials.', 'الدخول ماتمّش. راجع بياناتك.'))
      if (sp.get('expired') === '1') {
        // S843: say WHY (password changed on another device / account stopped) — asked before the cookie was cleared (lib/api-client.ts)
        const why = sp.get('why')
        if (why === 'PASSWORD_CHANGED') setOpenError(() => () => L('You were signed out because the password of this account was changed. Sign in with the new password.', 'اتطلعت لأن باسورد الحساب اتغيّر. ادخل بالباسورد الجديد.'))
        else if (why === 'OTHER_DEVICE') setOpenError(() => () => L('This account was opened on another device, so it closed here. If it was not you, change the password.', 'الحساب اتفتح من جهاز تاني فاتقفل هنا. لو مش إنت، غيّر الباسورد.'))
        else if (why === 'STOPPED') setOpenError(() => () => L('Your account is stopped. Please contact your manager or your branch.', 'حسابك موقوف. كلّم المدير أو الفرع.'))
        else notify.error(L('Your session ended', 'الجلسة خلصت'), { description: L('Sign in again to continue.', 'ادخل تاني علشان تكمّل.') })
      }
      if (sp.get('changed') === '1') notify.success(L('Password changed', 'الباسورد اتغير'), { description: L('Sign in with your new password.', 'ادخل بالباسورد الجديد.') })
    } catch {}
  }, [])

  const { register, handleSubmit, formState: { errors } } = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
  })

  const onSubmit = async (data: LoginForm) => {
    setIsLoading(true)
    setFormError(null)
    setOpenError(null)
    const result = await signIn('credentials', {
      redirect: false,
      email:    data.email,
      password: data.password,
      ...(needCode ? { otp } : {}),
      callbackUrl,
    })
    setIsLoading(false)
    if (result?.error) {
      if ((result as { code?: string }).code === 'default_password') {
        setFormError(DEFAULT_PASSWORD_MESSAGE())
        return
      }
      if ((result as { code?: string }).code === 'account_stopped') {
        setFormError(L('Your account is stopped. Please contact your manager or your branch.', 'حسابك موقوف. كلّم المدير أو الفرع.'))
        return
      }
      if ((result as { code?: string }).code === 'too_many_attempts') {
        setFormError(TOO_MANY_ATTEMPTS_MESSAGE())
        return
      }
      if ((result as { code?: string }).code === 'otp_required') {
        setNeedCode(true)
        setFormError(L('Type the 6-number code from your authenticator app.', 'اكتب الكود (6 أرقام) اللي في تطبيق التحقق على موبايلك.'))
        return
      }
      if ((result as { code?: string }).code === 'otp_invalid') {
        setNeedCode(true); setOtp('')
        setFormError(L('The code is not right. Type the newest one from the app, or a spare code.', 'الكود غلط. اكتب أحدث كود في التطبيق، أو كود احتياطي.'))
        return
      }
      setFormError(L('Invalid credentials. Please check your email/phone and password.', 'البيانات غلط. راجع اسم الدخول والباسورد.'))
      notify.error(L('Sign in failed', 'الدخول ماتمّش'), { description: L('Invalid email/phone or password.', 'بيانات الدخول أو الباسورد غلط.') })
      return
    }
    const session = await getSession()
    if ((session?.user as { twoFactorSetup?: boolean } | undefined)?.twoFactorSetup) {
      router.replace('/setup-2fa')
      return
    }
    if ((session?.user as { mustChangePassword?: boolean } | undefined)?.mustChangePassword) {
      router.replace('/change-password')
      return
    }
    notify.success(L('Welcome back!', 'أهلاً بيك!'), { description: L('Redirecting to your dashboard…', 'بنفتحلك حسابك…') })
    router.replace(resolvePostLoginUrl(callbackUrl, session?.user?.role))
  }

  return (
    <AuthLayout pageType="login">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>

        {/* ── Error banner ── */}
        <AnimatePresence>
          {(formError || openError) && (
            <motion.div
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: 'auto' }}
              exit={{ opacity: 0, height: 0 }}
              className="overflow-hidden"
              role="alert"
            >
              <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 flex items-start gap-2.5 text-sm text-red-700">
                <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" aria-hidden />
                <span className="leading-snug">{formError ?? openError?.()}</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* ── Email ── */}
        <div className="space-y-1.5">
          <Label htmlFor="email" className="text-sm font-semibold text-slate-700">{L('Mobile, username or e-mail', 'الموبايل أو اسم الدخول أو الإيميل')}</Label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" aria-hidden />
            <Input
              id="email"
              type="text"
              inputMode="email"
              placeholder="01xxxxxxxxx · ahmed.tn24"
              autoComplete="username"
              aria-required="true"
              aria-invalid={!!errors.email}
              aria-describedby={errors.email ? 'email-error' : undefined}
              {...register('email')}
              className={`pl-10 ${errors.email ? 'border-red-400 ring-1 ring-red-400/30' : ''}`}
            />
          </div>
          <AnimatePresence>
            {errors.email && (
              <motion.p
                id="email-error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="text-xs text-red-600 flex items-center gap-1.5"
                role="alert"
              >
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
                {pickLang(errors.email.message)}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* ── Password ── */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-sm font-semibold text-slate-700">{L('Password', 'الباسورد')}</Label>
            <Link
              href="/forgot-password"
              className="text-xs font-semibold text-blue-600 hover:text-blue-700 transition-colors"
            >
              {L('Forgot password?', 'نسيت الباسورد؟')}
            </Link>
          </div>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 pointer-events-none" aria-hidden />
            <Input
              id="password"
              type={showPassword ? 'text' : 'password'}
              placeholder={L('Enter your password', 'اكتب الباسورد')}
              autoComplete="current-password"
              aria-required="true"
              aria-invalid={!!errors.password}
              aria-describedby={errors.password ? 'password-error' : undefined}
              {...register('password')}
              className={`pl-10 pr-10 ${errors.password ? 'border-red-400 ring-1 ring-red-400/30' : ''}`}
            />
            <button
              type="button"
              onClick={() => setShowPassword(v => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 rounded"
              aria-label={showPassword ? L('Hide password', 'اخفي الباسورد') : L('Show password', 'اظهر الباسورد')}
            >
              {showPassword ? <EyeOff className="w-4 h-4" aria-hidden /> : <Eye className="w-4 h-4" aria-hidden />}
            </button>
          </div>
          <AnimatePresence>
            {errors.password && (
              <motion.p
                id="password-error"
                initial={{ opacity: 0, y: -4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                className="text-xs text-red-600 flex items-center gap-1.5"
                role="alert"
              >
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0" aria-hidden />
                {pickLang(errors.password.message)}
              </motion.p>
            )}
          </AnimatePresence>
        </div>

        {/* ── Two-step code (security part 2) ── */}
        {needCode && (
          <div className="space-y-1.5">
            <Label htmlFor="otp" className="text-sm font-semibold text-slate-700">{L('Code from the app', 'الكود من التطبيق')}</Label>
            <Input id="otp" dir="ltr" inputMode="numeric" autoComplete="one-time-code" autoFocus maxLength={11} placeholder="123456" value={otp} onChange={(e) => setOtp(e.target.value.trim())} className="text-center text-lg tracking-widest" />
            <p className="text-xs text-slate-500">{L('Lost the phone? Type one of your spare codes, or ask the Super Admin.', 'الموبايل ضاع؟ اكتب كود من الأكواد الاحتياطية، أو كلّم الـ Super Admin.')}</p>
          </div>
        )}

        {/* ── Submit ── */}
        <Button
          type="submit"
          size="lg"
          disabled={isLoading}
          aria-busy={isLoading}
          className="w-full h-11 rounded-2xl text-sm font-semibold"
        >
          {isLoading ? (
            <span className="flex items-center justify-center gap-2">
              <svg className="animate-spin h-4 w-4" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" aria-hidden>
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
              </svg>
              {L('Signing in…', 'بيدخّلك…')}
            </span>
          ) : (
            L('Sign In to Portal', 'ادخل')
          )}
        </Button>
      </form>
      {/* Passkey (schools part ب piece 3): families sign in with the phone's fingerprint / face (shown only when the browser can) */}
      <div className="mt-3">
        <PasskeySignInButton
          onError={(m) => setFormError(m)}
          onDone={async () => {
            const session = await getSession()
            notify.success(L('Welcome back!', 'أهلاً بيك!'))
            router.replace(resolvePostLoginUrl(callbackUrl, session?.user?.role))
          }}
        />
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">
        <Link href="/app" className="font-semibold text-blue-600 hover:text-blue-700" data-testid="login-app-link">{L('Download the TechNova app', 'نزّل تطبيق TechNova')}</Link>
      </p>
      <p className="mt-5 text-center text-sm text-slate-600">
        {L("New to TechNova?", 'أول مرة مع TechNova؟')}{' '}
        <Link href={callbackUrl && callbackUrl !== '/dashboard' ? `/signup?callbackUrl=${encodeURIComponent(callbackUrl)}` : '/signup'} className="font-semibold text-blue-700 hover:underline">{L('Create a family account', 'اعمل حساب العيلة')}</Link>
      </p>
    </AuthLayout>
  )
}

