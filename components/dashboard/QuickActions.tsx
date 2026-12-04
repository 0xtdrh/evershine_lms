'use client'

/**
 * S324 (screens batch 2, owner 4/12): one-tap buttons at the top of the staff home page — record a payment, a new student,
 * take attendance, answer a complaint, a new task, top up a wallet. Shown by PERMISSION (the same as the screen it opens),
 * never by role name; a button the person cannot use is not shown.
 */
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { ClipboardCheck, CreditCard, ListPlus, MessageSquareWarning, UserPlus, Wallet } from 'lucide-react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L } from '@/lib/i18n/client'
import type { AcademicResource, Action } from '@/lib/rbac'

type QA = { key: string; en: string; ar: string; href: string; icon: React.ComponentType<{ className?: string }>; perm?: [AcademicResource, Action]; alt?: { perm: [AcademicResource, Action]; href: string } }

const ACTIONS: QA[] = [
  { key: 'payment', en: 'Record a payment', ar: 'سجّل دفعة', href: '/dashboard/fees', icon: CreditCard, perm: ['fees', 'create'] },
  { key: 'student', en: 'New student', ar: 'طالب جديد', href: '/dashboard/register', icon: UserPlus, perm: ['family_accounts', 'create'], alt: { perm: ['students', 'create'], href: '/dashboard/students/admission' } },
  { key: 'attendance', en: 'Take attendance', ar: 'خد الحضور', href: '/dashboard/attendance/sections', icon: ClipboardCheck, perm: ['attendance', 'create'] },
  { key: 'complaint', en: 'Answer a complaint', ar: 'رد على شكوى', href: '/dashboard/complaints', icon: MessageSquareWarning, perm: ['complaints', 'update'] },
  { key: 'wallet', en: 'Top up a wallet', ar: 'اشحن محفظة', href: '/dashboard/wallet', icon: Wallet, perm: ['wallet', 'create'] },
  { key: 'task', en: 'New task', ar: 'مهمة جديدة', href: '/dashboard/work', icon: ListPlus },
]

export function QuickActions() {
  const { can, ready } = useMyPermissions()
  const role = useSession().data?.user?.role
  if (!ready) return null
  const shown = ACTIONS.map((a) => {
    if (a.key === 'attendance' && role === 'TEACHER') return { ...a, href: '/dashboard/teacher/attendance' }
    if (!a.perm || can(...a.perm)) return a
    if (a.alt && can(...a.alt.perm)) return { ...a, href: a.alt.href }
    return null
  }).filter((a): a is QA => !!a)
  if (shown.length < 2) return null
  return (
    <div className="flex gap-2 overflow-x-auto pb-1" data-testid="quick-actions">
      {shown.map((a) => (
        <Link key={a.key} href={a.href} data-qa={a.key}
          className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:border-blue-300 hover:text-blue-700">
          <a.icon className="h-4 w-4 text-blue-600" />{L(a.en, a.ar)}
        </Link>
      ))}
    </div>
  )
}
