'use client'

/**
 * AuthLayout — Unified auth shell for TechNova Management.
 *
 * DESIGN SYSTEM COMPLIANCE:
 * ─────────────────────────
 * Background:  bg-slate-50 with subtle blue-400/10 radial blobs (matches homepage hero)
 * Card:        bg-white/95, border-slate-200, rounded-3xl, shadow-soft-lg (matches Card component)
 * Inputs:      ShadCN <Input> — rounded-2xl, border-slate-200, focus:border-indigo-400
 * Buttons:     ShadCN <Button> — gradient from-blue-600 via-indigo-600 to-violet-600
 * Typography:  Inter (body), Manrope (headings) — project font stacks
 * Colors:      --primary (blue-600), --secondary (emerald-600), --accent (amber-500)
 * Logo:        AcademyLogo component with /api/logo (bglogo.png)
 * Animation:   framer-motion with project easing [0, 0, 0.2, 1]
 *
 * NO dark glass. NO dark navy. NO custom inputs.
 * Follows the exact same language as page.tsx (homepage), dashboard cards, and ShadCN components.
 */

import { PolicyLinks } from '@/components/policies/PolicyLinks'
import React, { useEffect, useState } from 'react'
import { ThemeToggle } from '@/components/theme/ThemeToggle'
import Link from 'next/link'
import { motion } from 'framer-motion'
import { Shield, ArrowLeft } from 'lucide-react'
import { AcademyLogo } from '@/components/AcademyLogo'
import { L, LanguageSwitch, useI18n } from '@/lib/i18n/client'

// ─── CONFIG ───────────────────────────────────────────────────────────────────

interface AuthLayoutProps {
  children: React.ReactNode
  pageType: 'login' | 'forgot-password' | 'reset-password' | 'change-password' | 'signup' | 'account-setup' | 'partner-setup' | 'parent-link' | 'family-join'
  /** S972: a page may put its own heading (e.g. «Khaled invited you…») once it knows it */
  title?: string
  sub?: string
}

/** 2026-10-24: titles in the screen language (were English only). */
const PAGE = () => ({
  login: {
    title:    L('Sign In to Your Portal', 'ادخل على حسابك'),
    sub:      L('Access your dashboard, manage academics, and stay connected.', 'تابع الحصص والفلوس والنتايج من مكان واحد.'),
    back:     null,
  },
  'forgot-password': {
    title:    L('Recover Your Account', 'استرجع حسابك'),
    sub:      L('We will send a secure reset link to your registered email.', 'هنبعتلك لينك على إيميلك تعمل بيه باسورد جديد.'),
    back:     { href: '/login', label: L('Back to Sign In', 'رجوع للدخول') },
  },
  'reset-password': {
    title:    L('Create New Password', 'اعمل باسورد جديد'),
    sub:      L('Choose a strong password to secure your account.', 'اختار باسورد قوي يحمي حسابك.'),
    back:     { href: '/login', label: L('Back to Sign In', 'رجوع للدخول') },
  },
  signup: {
    title:    L('Create your family account', 'اعمل حساب العيلة'),
    sub:      L('One account for the whole family: add your children, then choose their courses.', 'حساب واحد للعيلة كلها: ضيف ولادك وبعدين اختار كورساتهم.'),
    back:     { href: '/login', label: L('I have an account', 'عندي حساب') },
  },
  'account-setup': {
    title:    L('Choose your password', 'اختار الباسورد بتاعك'),
    sub:      L('TechNova made your family account. Choose a password to open it.', 'TechNova عملتلك حساب العيلة. اختار باسورد علشان تفتحه.'),
    back:     null,
  },
  'family-join': {
    title:    L('Follow the children together', 'تابعوا الأولاد مع بعض'),
    sub:      L('Choose a password to follow lessons, attendance and payments from your own account.', 'اختار باسورد علشان تتابع الحصص والحضور والفلوس من حسابك.'),
    back:     null,
  },
  'partner-setup': {
    title:    L('Choose your password', 'اختار الباسورد بتاعك'),
    sub:      L('TechNova made your account in the partner portal. Choose a password to open it.', 'TechNova عملتلك حساب في بوابة الشركاء. اختار باسورد علشان تفتحه.'),
    back:     null,
  },
  'parent-link': {
    title:    L('Follow your child at TechNova', 'تابع ابنك في TechNova'),
    sub:      L('Your child asked you to follow and pay for the courses.', 'ابنك طلب منك تتابع وتدفع الكورسات.'),
    back:     null,
  },
  'change-password': {
    title:    L('Choose Your Own Password', 'اختار الباسورد بتاعك'),
    sub:      L('You signed in with a temporary password. Set a new one to continue.', 'انت دخلت بباسورد مؤقت. اعمل باسورد جديد علشان تكمّل.'),
    back:     null,
  },
})

const SLOGAN_WORDS = ['STEM', '·', 'Robotics', '·', 'Programming']

// Project-standard easing (from page.tsx fadeUp)
const EASE = [0, 0, 0.2, 1] as const

const fadeUp = (delay = 0) => ({
  initial: { opacity: 0, y: 24 },
  animate: { opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE, delay } },
})

// ─── COMPONENT ────────────────────────────────────────────────────────────────

export function AuthLayout({ children, pageType, title, sub }: AuthLayoutProps) {
  useI18n() // re-render on a language switch
  const cfg = PAGE()[pageType]
  const [ready, setReady] = useState(false)

  useEffect(() => { setReady(true) }, [])

  return (
    <main className="relative min-h-screen flex flex-col items-center justify-center bg-gradient-to-br from-slate-50 via-blue-50/40 to-slate-100 px-4 py-10 sm:py-16 overflow-hidden">

      {/* ══════════════════════════════════════════════════════════════════════
          BACKGROUND — Matches homepage hero: subtle blue/emerald radial blobs
      ══════════════════════════════════════════════════════════════════════ */}
      <div className="pointer-events-none fixed inset-0 z-0">
        <div className="absolute -top-32 -left-32 h-96 w-96 rounded-full bg-blue-400/10 blur-3xl" />
        <div className="absolute -bottom-24 -right-24 h-96 w-96 rounded-full bg-emerald-400/10 blur-3xl" />
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 h-[600px] w-[600px] rounded-full bg-indigo-400/[0.04] blur-3xl" />
      </div>

      {/* ══════════════════════════════════════════════════════════════════════
          HEADER BAR — Consistent with homepage navbar style
      ══════════════════════════════════════════════════════════════════════ */}
      <header className="fixed top-0 left-0 right-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-3">
            <AcademyLogo variant="compact" className="h-10 w-10" />
            <div>
              <p className="text-sm font-bold tracking-wide text-slate-800">TechNova</p>
              <p className="text-xs text-slate-500">{L('Management System', 'نظام الإدارة')}</p>
            </div>
          </Link>
          <div className="ms-auto flex items-center gap-2"><LanguageSwitch /><ThemeToggle /></div>
          <span className="inline-flex items-center gap-1.5 text-[10px] font-semibold tracking-wider text-slate-400 uppercase">
            <Shield className="w-3.5 h-3.5" />
            {L('Secured Portal', 'بوابة آمنة')}
          </span>
        </div>
      </header>

      {/* ══════════════════════════════════════════════════════════════════════
          CENTERED CARD — Matches project Card component:
          bg-white/95, border-slate-200, rounded-3xl, shadow-soft-lg
      ══════════════════════════════════════════════════════════════════════ */}
      <motion.div
        {...fadeUp(0.1)}
        className="relative z-10 w-full max-w-[440px] mt-16 sm:mt-20"
      >
        <div className="rounded-3xl border border-slate-200/80 bg-white/95 shadow-soft-lg overflow-hidden">

          {/* Gradient accent top bar — uses project primary gradient */}
          <div className="h-1 bg-gradient-to-r from-blue-600 via-indigo-600 to-violet-600" />

          {/* Card inner */}
          <div className="px-7 sm:px-9 pt-8 pb-7 space-y-6">

            {/* ── LOGO + ACADEMY IDENTITY ── */}
            <motion.div
              {...fadeUp(0.2)}
              className="flex flex-col items-center text-center gap-4"
            >
              {/* Logo — uses AcademyLogo primary variant at proper scale */}
              <AcademyLogo variant="primary" className="w-24 h-24" />

              {/* Academy name — matches homepage font treatment */}
              <div>
                <p className="text-[10px] font-bold tracking-[0.3em] text-blue-700 uppercase mb-1">
                  {L('Official Portal', 'البوابة الرسمية')}
                </p>
                <h2 className="text-lg font-extrabold text-slate-900 tracking-wide uppercase leading-none" style={{ fontFamily: 'var(--font-manrope)' }}>
                  TechNova
                </h2>
              </div>

              {/* ── SLOGAN — word-by-word fade & slide up ── */}
              <div className="overflow-hidden">
                <motion.p
                  className="text-sm font-semibold text-slate-500 leading-relaxed"
                  aria-label="STEM · Robotics · Programming"
                  initial="initial"
                  animate={ready ? 'animate' : 'initial'}
                  variants={{ initial: {}, animate: { transition: { staggerChildren: 0.07, delayChildren: 0.5 } } }}
                >
                  {SLOGAN_WORDS.map((word, i) => (
                    <motion.span
                      key={i}
                      variants={{
                        initial: { opacity: 0, y: 12 },
                        animate: { opacity: 1, y: 0, transition: { duration: 0.32, ease: EASE } },
                      }}
                      className="inline"
                    >
                      {word}{i < SLOGAN_WORDS.length - 1 ? '\u00a0' : ''}
                    </motion.span>
                  ))}
                </motion.p>
              </div>
            </motion.div>

            {/* ── DIVIDER ── */}
            <motion.div
              initial={{ scaleX: 0 }}
              animate={ready ? { scaleX: 1 } : {}}
              transition={{ duration: 0.5, delay: 0.55, ease: EASE }}
              style={{ transformOrigin: 'left' }}
              className="h-px bg-slate-200"
            />

            {/* ── PAGE TITLE ── */}
            <motion.div
              {...fadeUp(0.6)}
              className="text-center space-y-1.5"
            >
              <h1
                className="text-xl sm:text-2xl font-extrabold text-slate-950 tracking-tight"
                style={{ fontFamily: 'var(--font-manrope)' }}
              >
                {title ?? cfg.title}
              </h1>
              <p className="text-sm text-slate-500 leading-relaxed">
                {sub ?? cfg.sub}
              </p>
            </motion.div>

            {/* ── FORM CONTENT — passed as children ── */}
            <motion.div {...fadeUp(0.72)}>
              {children}
            </motion.div>

            {/* ── BACK LINK (forgot/reset only) ── */}
            {cfg.back && (
              <motion.div {...fadeUp(0.85)} className="flex items-center justify-center">
                <Link
                  href={cfg.back.href}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-blue-700 transition-colors rounded-xl py-1.5 px-3 hover:bg-blue-50"
                >
                  <ArrowLeft className="w-3.5 h-3.5 rtl:rotate-180" />
                  {cfg.back.label}
                </Link>
              </motion.div>
            )}
          </div>
        </div>

        {/* ── BOTTOM UTILITY LINKS — matches footer typography ── */}
        <motion.div
          {...fadeUp(1.0)}
          className="flex items-center justify-center gap-5 mt-5 text-[11px] text-slate-400"
        >
          <Link href="/" className="hover:text-blue-700 transition-colors">{L('Home', 'الرئيسية')}</Link>
          <span aria-hidden>·</span>
          <Link href="/forgot-password" className="hover:text-blue-700 transition-colors">{L('Forgot password', 'نسيت الباسورد')}</Link>
          <span aria-hidden>·</span>
          <span>{L('El Kawthar, Hurghada', 'الكوثر، الغردقة')}</span>
        </motion.div>
        <PolicyLinks className="mt-2" />

        {/* ── COPYRIGHT ── */}
        <motion.p
          {...fadeUp(1.1)}
          className="text-center text-[10px] text-slate-400 mt-2"
        >
          © {new Date().getFullYear()} {L('TechNova. All rights reserved.', 'TechNova. كل الحقوق محفوظة.')}
        </motion.p>
      </motion.div>
    </main>
  )
}
