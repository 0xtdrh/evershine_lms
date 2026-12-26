'use client'

/**
 * Partners B1: the frame of the partner portal — header (partner, language, sign out), the screens the server allows as
 * a bottom bar on a phone / tabs on a wide screen, and a clear banner when TechNova staff are only looking (S792 demo).
 */
import Image from 'next/image'
import Link from 'next/link'
import { useEffect, useState } from 'react'
import { signOut } from 'next-auth/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock, CircleHelp, Flag, HeartHandshake, Home as HomeIcon, Link2, Banknote, BarChart3, Inbox, LogOut, PartyPopper, Sparkles, UserPlus, MoreHorizontal, Users, UsersRound, Wallet } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { SCREEN_LABELS, SCREENS, type Screen } from '@/lib/partner-portal/rules'
import { Failed, get, Loading } from './bits'
import { MoneyScreen } from './money'
import { HelpScreen } from './help'
import { BellButton, NoticesScreen } from './notices'
import { CollectScreen, OpsScreen } from './ops'
import { RegisterScreen, ReportScreen } from './growth'
import { EventsScreen } from './events'
import { AddonsScreen } from './addons'
import { PolicyGate } from './policy-gate'
import { GroupsScreen, HomeScreen, PeopleScreen, ReferralScreen, SeatsScreen, TodayScreen, WeekScreen, type Home } from './screens'

const ICON: Record<Screen, typeof HomeIcon> = { home: HomeIcon, groups: Users, today: CalendarClock, referral: Link2, seats: HeartHandshake, money: Wallet, people: UsersRound, start: Flag, requests: Inbox, collect: Banknote, register: UserPlus, reports: BarChart3, events: PartyPopper, extras: Sparkles }
const VIEW = { home: HomeScreen, groups: GroupsScreen, today: TodayScreen, referral: ReferralScreen, seats: SeatsScreen, money: MoneyScreen, people: PeopleScreen, start: WeekScreen, requests: OpsScreen, collect: CollectScreen, register: RegisterScreen, reports: ReportScreen, events: EventsScreen, extras: AddonsScreen }

export function PortalShell() {
  const { locale, setLocale } = useI18n()
  const router = useRouter()
  const sp = useSearchParams()
  const as = sp.get('as')
  const want = sp.get('s') as Screen | null
  const [screen, setScreen] = useState<Screen>(want && (SCREENS as readonly string[]).includes(want) ? want : 'home')
  const [more, setMore] = useState(false)
  const [help, setHelp] = useState(sp.get('help') === '1') // S1130: help sits beside the screens, open from the header
  const [bell, setBell] = useState(false) // ZG09: the partner's own notifications
  const home = useQuery({ queryKey: ['pp-home', as], queryFn: () => get<Home>('/api/partner-portal/home', as), retry: false })

  useEffect(() => { if (want && (SCREENS as readonly string[]).includes(want) && want !== screen) setScreen(want) }, [want]) // eslint-disable-line react-hooks/exhaustive-deps
  const go = (s: Screen) => {
    setHelp(false)
    setBell(false)
    setScreen(s)
    const q = new URLSearchParams(sp.toString())
    if (s === 'home') q.delete('s'); else q.set('s', s)
    router.replace(`/partner${q.toString() ? `?${q}` : ''}`, { scroll: false })
    if (typeof window !== 'undefined') window.scrollTo({ top: 0 })
  }

  if (home.isLoading) return <main className="mx-auto max-w-3xl p-4"><Loading /></main>
  if (home.error || !home.data) return (
    <main className="mx-auto max-w-md space-y-3 p-6 text-center">
      <Failed error={home.error} />
      <Link href="/login" className="text-sm font-semibold text-blue-700 underline">{L('Go to sign in', 'روح لصفحة الدخول')}</Link>
    </main>
  )
  const h = home.data
  const screens = h.screens
  const cur = screens.includes(screen) ? screen : 'home'
  const View = VIEW[cur]

  return (
    <PolicyGate as={as}>
    <div className="min-h-screen bg-slate-50 pb-24 sm:pb-8">
      {h.preview && (
        <div className="bg-amber-400 px-3 py-1.5 text-center text-xs font-semibold text-amber-950">
          {h.demo ? L('Sample data — this is what a partner sees', 'بيانات مثال — ده اللي الشريك بيشوفه') : L('You are looking as TechNova staff: nothing can be changed here', 'إنت بتتفرّج كموظف TechNova: مفيش حاجة بتتغيّر من هنا')}
          {' · '}<Link href="/dashboard/partners" className="underline">{L('Back to partners', 'ارجع للشركاء')}</Link>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-2.5">
          <div className="flex min-w-0 items-center gap-2">
            <Image src="/brand/logo-icon.svg" alt="TechNova" width={28} height={28} />
            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-slate-900">{h.partner.name}</p>
              <p className="text-[11px] text-slate-500">{L('TechNova partner portal', 'بوابة شركاء TechNova')}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {!h.preview && <BellButton as={as} open={bell} onClick={() => { setHelp(false); setBell(!bell) }} />}
            <button type="button" aria-label={L('Help', 'مساعدة')} aria-pressed={help} onClick={() => { setBell(false); setHelp(!help) }} className={`flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-semibold hover:bg-slate-100 ${help ? 'text-blue-700' : 'text-slate-600'}`}><CircleHelp className="h-4 w-4" /><span className="hidden sm:inline">{L('Help', 'مساعدة')}</span></button>
            <button type="button" onClick={() => setLocale(locale === 'ar' ? 'en' : 'ar')} className="rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100">{locale === 'ar' ? 'EN' : 'عربي'}</button>
            {!h.preview && <button type="button" aria-label={L('Sign out', 'خروج')} onClick={() => signOut({ callbackUrl: '/login' })} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100"><LogOut className="h-4 w-4 rtl:rotate-180" /></button>}
          </div>
        </div>
        <nav className="mx-auto hidden max-w-3xl gap-1 px-3 sm:flex" aria-label={L('Portal screens', 'شاشات البوابة')}>
          {screens.map((s) => (
            <button key={s} type="button" onClick={() => go(s)} className={`border-b-2 px-3 py-2 text-sm font-semibold ${cur === s ? 'border-blue-600 text-blue-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}>{L(SCREEN_LABELS[s].en, SCREEN_LABELS[s].ar)}</button>
          ))}
        </nav>
      </header>

      <main className="mx-auto max-w-3xl p-4">{bell ? <NoticesScreen as={as} /> : help ? <HelpScreen as={as} /> : <View as={as} go={go} home={h} />}</main>

      {more && screens.length > 5 && (
        <div className="fixed inset-0 z-10 sm:hidden" onClick={() => setMore(false)}>
          <ul className="absolute inset-x-3 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-lg">
            {screens.slice(4).map((s) => {
              const I = ICON[s]
              return (
                <li key={s}>
                  <button type="button" onClick={() => { setMore(false); go(s) }} className={`flex min-h-12 w-full items-center gap-3 px-4 text-sm font-semibold ${cur === s ? 'text-blue-700' : 'text-slate-700'}`}><I className="h-5 w-5" />{L(SCREEN_LABELS[s].en, SCREEN_LABELS[s].ar)}</button>
                </li>
              )
            })}
          </ul>
        </div>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] sm:hidden" aria-label={L('Portal screens', 'شاشات البوابة')}>
        <ul className="mx-auto flex max-w-3xl">
          {(screens.length > 5 ? screens.slice(0, 4) : screens).map((s) => {
            const I = ICON[s]
            return (
              <li key={s} className="flex-1">
                <button type="button" onClick={() => go(s)} className={`flex w-full flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold ${cur === s ? 'text-blue-700' : 'text-slate-500'}`}>
                  <I className="h-5 w-5" /><span className="max-w-full truncate">{L(SCREEN_LABELS[s].en, SCREEN_LABELS[s].ar)}</span>
                </button>
              </li>
            )
          })}
          {screens.length > 5 && (
            <li className="flex-1">
              <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className={`flex w-full flex-col items-center gap-0.5 px-1 py-2 text-[10px] font-semibold ${screens.indexOf(cur) >= 4 || more ? 'text-blue-700' : 'text-slate-500'}`}>
                <MoreHorizontal className="h-5 w-5" /><span>{L('More', 'المزيد')}</span>
              </button>
            </li>
          )}
        </ul>
      </nav>
    </div>
    </PolicyGate>
  )
}
