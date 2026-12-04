'use client'

/**
 * S329: a small home card with the key numbers of one screen — «Money today» (accountant: the collection numbers) and
 * «Open complaints» (branch manager). Each needs the same permission as its screen; without it nothing shows.
 */
import Link from 'next/link'
import type { LucideIcon } from 'lucide-react'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import type { Screen } from '@/lib/screens/numbers'

export function HomeNumbersCard({ screen, title, href, icon: Icon, need }: { screen: Screen; title: [string, string]; href: string; icon: LucideIcon; need: [string, string] }) {
  useI18n()
  const { can, ready } = useMyPermissions()
  if (!ready || !can(need[0] as never, need[1] as never)) return null
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={`home-numbers-${screen}`}>
      <div className="mb-3 flex items-center gap-2">
        <Icon className="h-5 w-5 text-emerald-600" />
        <h2 className="flex-1 font-bold text-slate-900">{L(title[0], title[1])}</h2>
        <Link href={href} className="text-xs font-semibold text-blue-700">{L('Open', 'افتح')}</Link>
      </div>
      <ScreenNumbers screen={screen} />
    </section>
  )
}
