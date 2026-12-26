'use client'

/**
 * «أولادي» piece 2 (owner 9/12, mockup v2, S603–S620): each child shows ONCE — one card (status line + money line) and three
 * tabs: «حصصه» (sessions, «هيغيب» / «عذر» on the row), «مستواه» (progress, homework, reports, works) and «ملفه» (school, sign-in,
 * ID card). The family account and course suggestions moved to /dashboard/my-family («المزيد»). Tabs load only when opened (S615).
 * Links: ?child=<id>&tab=sessions|level|profile (old tab names are mapped, S619).
 */

import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { childTab } from '@/lib/portal/parent-home-calc'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BirthdayBanner } from '@/components/birthdays/BirthdayBanner'
import { useBirthdayToday } from '@/components/birthdays/BirthdayCelebration'
import { RentedKits } from '@/components/portal/RentedKits'
import { FamilyAccountCard } from '@/components/portal/FamilyAccountCard'
import { ChildCard, type ChildKid } from '@/components/portal/children/ChildCard'
import { SessionsTab } from '@/components/portal/children/SessionsTab'
import { LevelTab } from '@/components/portal/children/LevelTab'
import { ProfileTab } from '@/components/portal/children/ProfileTab'
import { Users } from 'lucide-react'

type Tab = 'sessions' | 'level' | 'profile'
const FAMILY_KEYS = ['book', 'group', 'welcome', 'person']

export default function MyChildrenPage() {
  const { dir } = useI18n()
  const { data: session, status } = useSession()
  const role = session?.user?.role
  const allowed = role === 'PARENT' || role === 'GUARDIAN'
  const uid = session?.user?.id ?? ''
  const sp = useSearchParams()
  const router = useRouter()

  // the family account moved to its own page: old links that open it (booking, welcome, «عيلتي») go there
  useEffect(() => {
    if (sp.get('tab') === 'family' || FAMILY_KEYS.some((k) => sp.get(k))) {
      const q = new URLSearchParams(sp.toString()); q.delete('tab')
      router.replace(`/dashboard/my-family${q.toString() ? `?${q}` : ''}`)
    }
  }, [sp, router])

  const { data, isLoading } = useQuery({ queryKey: ['parent-home'], queryFn: () => fetchApi<{ self?: boolean; children: ChildKid[] }>('/api/guardian-portal/home'), enabled: allowed, staleTime: 60_000 })
  const kids = useMemo(() => data?.children ?? [], [data])
  const { data: bdays } = useBirthdayToday()
  const birthday = new Set((bdays?.children ?? []).map((c) => c.studentId))

  // S604: ?child= > the child chosen last time on this phone > the child with something today (the home's order)
  const [picked, setPicked] = useState<string | null>(null)
  useEffect(() => {
    const fromUrl = sp.get('child')
    if (fromUrl) { setPicked(fromUrl); return }
    try { const last = uid ? localStorage.getItem(`tn_child:${uid}`) : null; if (last) setPicked(last) } catch { /* private mode */ }
  }, [sp, uid])
  const k = kids.find((x) => x.id === picked) ?? kids[0] ?? null
  const [tab, setTab] = useState<Tab>(() => childTab(sp.get('tab')))
  useEffect(() => { setTab(childTab(sp.get('tab'))) }, [sp])
  const go = (id: string, t: Tab) => {
    setPicked(id); setTab(t)
    try { if (uid) localStorage.setItem(`tn_child:${uid}`, id) } catch { /* private mode */ }
    router.replace(`/dashboard/my-children?child=${id}&tab=${t}`, { scroll: false })
  }

  if (status === 'loading') return null
  if (!allowed) return <AccessDenied title={L('My Children', 'أولادي')} message={L("Parents and guardians can follow their children's sessions, level and file here.", 'ولي الأمر يتابع هنا حصص أولاده ومستواهم وملفهم.')} />

  return (
    <div className="mx-auto max-w-2xl space-y-3" dir={dir}>
      <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Users className="h-6 w-6 text-sky-700" aria-hidden />{data?.self ? L('My courses', 'كورساتي') : L('My children', 'أولادي')}</h1>
      <BirthdayBanner />
      {isLoading ? <PageSkeleton variant="detail" title={false} /> : !k ? (
        <>
          <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{L('No registered child yet. Add your children and book a course; once booked, the child appears here.', 'لسه مفيش طفل متسجل. ضيف ولادك واحجزلهم كورس؛ أول ما الحجز يتأكد الطفل هيظهر هنا.')}</p>
          <FamilyAccountCard />
        </>
      ) : (
        <>
          {kids.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={L('Children', 'الأولاد')}>
              {kids.map((c) => (
                <button key={c.id} type="button" role="tab" aria-selected={c.id === k.id} onClick={() => go(c.id, tab)}
                  className={`min-h-10 shrink-0 rounded-full border px-4 text-sm font-medium ${c.id === k.id ? 'border-sky-600 bg-sky-50 text-sky-900' : 'border-slate-200 bg-white text-slate-700'} ${birthday.has(c.id) ? 'ring-2 ring-amber-300' : ''}`}>
                  {birthday.has(c.id) ? '🎂 ' : ''}<bdi>{c.firstName}</bdi>
                </button>
              ))}
            </div>
          )}
          <ChildCard k={k} />
          {/* 2-ج: the kit at home, only a child who rents one */}
          <RentedKits studentId={k.id} />
          {/* S616: a child with no group gets «book for him» instead of empty sessions */}
          {!k.course && !k.waiting && (
            <div className="rounded-2xl border border-slate-200 bg-white p-4 text-center" data-testid="book-for-child">
              <p className="font-bold text-slate-900">{L(`${k.firstName} is not in a group now`, `${k.firstName} مش في جروب دلوقتي`)}</p>
              <Link href={`/dashboard/my-family?person=s:${k.id}`} className="mt-2 inline-flex min-h-11 items-center justify-center rounded-xl bg-slate-900 px-6 text-sm font-semibold text-white">{L('Book a course', 'احجزله')}</Link>
            </div>
          )}
          <Tabs value={tab} onValueChange={(v) => go(k.id, v as Tab)} key={k.id}>
            <TabsList className="sticky top-0 z-20 grid w-full grid-cols-3 bg-white/95 backdrop-blur">
              <TabsTrigger value="sessions" className="min-h-10">{L('Sessions', k.girl ? 'حصصها' : 'حصصه')}</TabsTrigger>
              <TabsTrigger value="level" className="min-h-10">{L('Level', k.girl ? 'مستواها' : 'مستواه')}</TabsTrigger>
              <TabsTrigger value="profile" className="min-h-10">{L('File', k.girl ? 'ملفها' : 'ملفه')}</TabsTrigger>
            </TabsList>
            <TabsContent value="sessions" className="mt-3"><SessionsTab k={k} /></TabsContent>
            <TabsContent value="level" className="mt-3"><LevelTab k={k} /></TabsContent>
            <TabsContent value="profile" className="mt-3"><ProfileTab k={k} kids={kids} /></TabsContent>
          </Tabs>
        </>
      )}
    </div>
  )
}
