'use client'

/**
 * Phase 2 (owner 28/11): «المزيد» — every parent page that is not on the bottom bar, as big buttons (phone first),
 * plus the referral card (it used to sit at the bottom of «أولادي»).
 */

import { clearOfflineCopies } from '@/lib/portal/offline-copy'
import Link from 'next/link'
import { signOut, useSession } from 'next-auth/react'
import { L, useI18n } from '@/lib/i18n/client'
import { ParentReferralCard } from '@/components/portal/ParentReferralCard'
import { TextSizeQuick } from '@/components/portal/TextSizeQuick'
import { CalendarDays, PauseCircle, Award, BookMarked, BookOpen, CircleHelp, FileText, GraduationCap, LogOut, MessageSquareWarning, Settings, UserRound, Users } from 'lucide-react'

const ITEMS = [
  { href: '/dashboard/passport', icon: BookMarked, en: 'Passport & stamps', ar: 'الجواز والأختام' },
  { href: '/dashboard/profile', icon: UserRound, en: 'Profile & journey', ar: 'البروفايل والرحلة' },
  { href: '/dashboard/week', icon: CalendarDays, en: "Your children's week", ar: 'أسبوع ولادك' },
  { href: '/dashboard/learning', icon: BookOpen, en: 'Lessons & homework', ar: 'الدروس والواجبات' },
  { href: '/dashboard/certificates', icon: Award, en: 'Certificates', ar: 'الشهادات' },
  { href: '/dashboard/my-family', icon: Users, en: 'My family & booking', ar: 'عيلتي والحجز' },
  { href: '/dashboard/my-children?tab=level', icon: GraduationCap, en: 'Monthly reports', ar: 'التقارير الشهرية' },
  { href: '/dashboard/requests', icon: PauseCircle, en: 'Freeze, stop or change', ar: 'تجميد أو إيقاف أو تغيير' },
  { href: '/dashboard/community', icon: Users, en: 'TechNova community', ar: 'مجتمع TechNova' },
  { href: '/dashboard/help', icon: CircleHelp, en: 'Help & FAQ', ar: 'مساعدة وأسئلة شائعة' },
  { href: '/dashboard/complaints', icon: MessageSquareWarning, en: 'Ask for help or complain', ar: 'طلب مساعدة أو شكوى' },
  { href: '/dashboard/my-rules', icon: FileText, en: 'My rules & policies', ar: 'قواعدي والسياسات' },
  { href: '/dashboard/guide', icon: CircleHelp, en: 'User guide', ar: 'دليل الاستخدام' },
  { href: '/dashboard/settings', icon: Settings, en: 'Settings & password', ar: 'الإعدادات والباسورد' },
]

export default function MorePage() {
  const { dir } = useI18n()
  const { data: session } = useSession()
  const parent = session?.user?.role === 'PARENT' || session?.user?.role === 'GUARDIAN'
  return (
    <div className="mx-auto max-w-2xl space-y-5" dir={dir}>
      <h1 className="text-xl font-bold text-slate-900">{L('More', 'المزيد')}</h1>
      {/* S598: bigger letters in one tap (older parents) */}
      <TextSizeQuick />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {ITEMS.filter((i) => parent || i.href !== '/dashboard/week').map(({ href, icon: Icon, en, ar }) => (
          <Link key={href} href={href} className="flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-center text-sm font-medium text-slate-800 transition active:scale-[0.98] hover:border-[#1E7FA0]">
            <Icon className="h-6 w-6 text-[#1E7FA0]" aria-hidden />
            {L(en, ar)}
          </Link>
        ))}
      </div>
      {parent && <ParentReferralCard />}
      <button type="button" onClick={() => { clearOfflineCopies(); void signOut({ callbackUrl: '/login' }) }} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-slate-200 bg-white text-sm font-medium text-rose-600">
        <LogOut className="h-4 w-4" /> {L('Sign out', 'خروج')}
      </button>
    </div>
  )
}
