'use client'

/**
 * Events (owner 18/12, docs/plan-events.md batch 1): ONE page —
 *   team: the list (coming / past / all) → open one (?id=) → bookings, door, attendance, close;
 *   family (parent / guardian): events that suit the children + their tickets.
 */
import { Suspense, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { EventEditor, emptyEvent } from '@/components/events/EventEditor'
import { EventView } from '@/components/events/EventView'
import { FamilyEvents } from '@/components/events/FamilyEvents'
import { GuestsPanel } from '@/components/events/GuestsPanel'
import { GuestSettingsCard } from '@/components/events/GuestSettings'
import { MarketingSettingsCard } from '@/components/events/marketing/MarketingSettings'
import { PartnersDesk } from '@/components/events/partners/PartnersDesk'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { EventsReport } from '@/components/events/special/EventsReport'
import { SpecialSettingsCard } from '@/components/events/special/SpecialSettings'
import { PassSettingsCard } from '@/components/events/special/PassSettings'
import { GoSettingsCard } from '@/components/events/special/GoForm'
import { TemplatesTab } from '@/components/events/Templates'
import { KIND_ICON, KIND_TEXT, STATUS_TEXT, dayText } from '@/components/events/labels'
import { Loader2, PartyPopper, Plus } from 'lucide-react'

interface Row { id: string; kind: string; status: string; title: { en: string; ar: string }; place: string; from: string | null; to: string | null; start: string | null; maxSeats: number | null; booked: number; waiting: number; came: number; host: string | null; asked: boolean }

const FAMILY = ['PARENT', 'GUARDIAN']

export default function EventsPageWrap() {
  return <Suspense><EventsPage /></Suspense>
}

function EventsPage() {
  useI18n()
  const role = String((useSession().data?.user as { role?: string } | undefined)?.role ?? '')
  if (FAMILY.includes(role)) {
    return (
      <PageFrame>
        <PageHeader icon={PartyPopper} title={L('Events', 'الفعاليات')} help={L('Workshops, camps, open days and trips that suit your children.', 'ورش ومعسكرات وأيام مفتوحة ورحلات مناسبة لأولادكم.')} />
        <FamilyEvents />
      </PageFrame>
    )
  }
  return <TeamEvents />
}

function TeamEvents() {
  const qc = useQueryClient()
  const { can, role } = useMyPermissions()
  const router = useRouter()
  const path = usePathname()
  const sp = useSearchParams()
  const id = sp.get('id') ?? ''
  const when = (sp.get('when') as 'upcoming' | 'past' | 'all' | 'templates' | 'guests' | 'marketing' | 'special' | 'report' | 'partners' | null) ?? 'upcoming'
  const isList = when === 'upcoming' || when === 'past' || when === 'all'
  const go = (q: Record<string, string>) => router.replace(`${path}?${new URLSearchParams(q)}`, { scroll: false })
  const [adding, setAdding] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['events', when], queryFn: () => fetchApi<Row[]>(`/api/events?when=${when}`), enabled: !id && isList })

  return (
    <PageFrame phoneBar={can('events', 'create') && !id}>
      <PageHeader
        icon={PartyPopper}
        title={L('Events', 'الفعاليات')}
        help={id ? undefined : L('Workshops, camps, competitions, open days, trips, parents talks and online events: booking, the door, attendance, stamps and certificates.', 'ورش ومعسكرات ومسابقات وأيام مفتوحة ورحلات ولقاءات أولياء أمور وأونلاين: الحجز، والباب، والحضور، والأختام والشهادات.')}
        primary={!id ? { label: L('New event', 'فعالية جديدة'), icon: Plus, onClick: () => setAdding(true), hidden: !can('events', 'create') } : undefined}
      />
      {id ? <EventView id={id} onBack={() => go({ when })} /> : (
        <section className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            {(['upcoming', 'past', 'all', 'templates', ...(can('fees', 'read') && role !== 'TEACHER' ? ['report' as const] : []), ...(can('events', 'update') && role !== 'TEACHER' ? ['partners' as const, 'guests' as const, 'marketing' as const, 'special' as const] : [])] as const).map((w) => (
              <button key={w} type="button" onClick={() => go({ when: w })} className={`rounded-full border px-3 py-1 text-sm ${when === w ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>
                {w === 'upcoming' ? L('Coming', 'الجاية') : w === 'past' ? L('Past', 'اللي فاتت') : w === 'all' ? L('All', 'الكل') : w === 'report' ? L('Report', 'التقرير') : w === 'partners' ? L('Partners', 'الشركا') : w === 'special' ? L('Birthdays & settings', 'أعياد الميلاد والإعدادات') : w === 'marketing' ? L('Marketing settings', 'إعدادات التسويق') : w === 'guests' ? L('Guests to follow up', 'ضيوف للمتابعة') : L('Templates', 'القوالب')}
              </button>
            ))}
          </div>
          {when === 'partners' ? <PartnersDesk onOpen={(eventId) => go({ when: 'all', id: eventId, part: 'PARTNERS' })} /> : when === 'guests' ? <><GuestSettingsCard /><GuestsPanel /></> : when === 'marketing' ? <MarketingSettingsCard /> : when === 'report' ? <EventsReport /> : when === 'special' ? <><SpecialSettingsCard /><PassSettingsCard /><GoSettingsCard /></> : when === 'templates' ? <TemplatesTab onMade={(newId) => { qc.invalidateQueries({ queryKey: ['events'] }); go({ when: 'upcoming', id: newId }) }} /> : <>
          {when === 'all' && <div className="print:hidden"><DataExchangeButtons dataset="events" /></div>}
          {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
          {!isLoading && !(data ?? []).length && (
            <ListEmpty icon={PartyPopper} title={when === 'past' ? L('No past events', 'مفيش فعاليات فاتت') : L('No events coming', 'مفيش فعاليات جاية')} hint={L('A workshop, a camp, an open day… make it here, publish it, and share its booking link.', 'ورشة، معسكر، يوم مفتوح… اعملها هنا، وانشرها، وابعت لينك الحجز.')} action={can('events', 'create') ? { label: L('New event', 'فعالية جديدة'), onClick: () => setAdding(true) } : null} />
          )}
          {(data ?? []).map((r) => (
            <button key={r.id} type="button" onClick={() => go({ when, id: r.id })} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-start hover:border-indigo-300">
              <span className="min-w-0">
                <span className="text-xs text-slate-500">{KIND_ICON[r.kind]} {KIND_TEXT()[r.kind]}{r.host ? ` · ${r.host}` : ''}{r.asked ? ` · ${L('new request', 'طلب جديد')}` : ''}{r.place ? ` · ${r.place}` : ''}</span>
                <b className="block truncate text-slate-900">{L(r.title.en, r.title.ar)}</b>
                <span className="text-xs text-slate-500">{r.from ? dayText(r.from) : ''}{r.to && r.to !== r.from ? ` – ${dayText(r.to)}` : ''}{r.start ? ` · ${r.start}` : ''}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
                <StatusPill status={r.status === 'PUBLISHED' ? 'ACTIVE' : r.status === 'DRAFT' ? 'PENDING' : r.status === 'DONE' ? 'DONE' : 'CANCELLED'}>{STATUS_TEXT()[r.status]}</StatusPill>
                <span className="text-slate-600">{L(`${r.booked}${r.maxSeats ? `/${r.maxSeats}` : ''} booked`, `${r.booked}${r.maxSeats ? `/${r.maxSeats}` : ''} حاجز`)}{r.waiting ? L(` · ${r.waiting} waiting`, ` · ${r.waiting} منتظر`) : ''}</span>
              </span>
            </button>
          ))}
          </>}
        </section>
      )}
      {adding && <EventEditor open initial={emptyEvent()} eventId={null} onClose={() => setAdding(false)} onSaved={(newId) => { setAdding(false); qc.invalidateQueries({ queryKey: ['events'] }); go({ when, id: newId }) }} />}
    </PageFrame>
  )
}
