'use client'

/**
 * Phase 2 (owner 28/11, mockup «أولادي»): the child's navy card — course · level, where they are in the month (bar +
 * sessions left), attendance / stamps / homework — and 6 big shortcuts (sessions, attendance, reports, homework,
 * passport, ID card). Reads the same data as the parent home (one cached request).
 */

import { Thumb } from '@/components/ui/thumb'
import Link from 'next/link'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { SchoolPicker } from '@/components/schools/SchoolPicker'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { BookMarked, CalendarClock, ClipboardCheck, FileText, IdCard, PauseCircle, PencilLine, School } from 'lucide-react'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

interface Kid {
  id: string; firstName: string; photo: string | null; age: number | null; course: string | null; level: string | null
  month: { now: number; of: number | null } | null; cycle: { held: number; per: number; remaining: number } | null
  attendancePct: number | null; stamps: number; homeworkOpen: number
  school: string | null; schoolGrade: string | null
}

export type ChildTab = 'overview' | 'attendance' | 'results' | 'reports'

/** S120 (owner 30/11): `tilesOnPhone` false = on a phone the tiles step aside while a tab is open (one way to move at a time) */
export function ChildHeader({ studentId, onTab, tilesOnPhone = true }: { studentId: string; onTab: (t: ChildTab, anchor?: string) => void; tilesOnPhone?: boolean }) {
  const qc = useQueryClient()
  const [schoolOpen, setSchoolOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['parent-home'], queryFn: () => fetchApi<{ children: Kid[] }>('/api/guardian-portal/home'), staleTime: 60_000 })
  const k = data?.children.find((c) => c.id === studentId)
  if (!k) return <div className="h-40 animate-pulse rounded-3xl bg-slate-200" aria-busy="true" />
  const pct = k.cycle && k.cycle.per ? Math.min(100, Math.round((k.cycle.held / k.cycle.per) * 100)) : null
  const btn = 'flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border border-slate-200 bg-white p-2 text-center text-xs font-medium text-slate-800 transition active:scale-[0.97]'
  return (
    <div className="space-y-3">
      <div className="rounded-3xl p-4 text-white shadow-md" style={{ background: '#0B3A5B' }}>
        <div className="flex items-center gap-3">
          {k.photo
            // eslint-disable-next-line @next/next/no-img-element
            ? <Thumb src={k.photo} size={48} alt="" className="h-12 w-12 rounded-full border-2 border-white/40 object-cover" />
            : <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#1E7FA0] text-xl font-bold">{k.firstName.slice(0, 1)}</div>}
          <div className="min-w-0">
            <p className="truncate text-lg font-bold"><bdi>{k.firstName}</bdi>{k.age ? <span className="text-sm font-normal text-white/70"> · {L(`${k.age} yrs`, arCount(k.age, AR_NOUN.year))}</span> : null}</p>
            <p className="truncate text-xs text-[#3CC4DA]">
              {k.course ? `${k.course}${k.level ? ` · ${k.level}` : ''}` : L('No group yet', 'لسه مفيش جروب')}
              {k.month?.of && k.month.of > 1 ? ` · ${L(`month ${k.month.now} of ${k.month.of}`, `الشهر ${k.month.now} من ${k.month.of}`)}` : ''}
            </p>
          </div>
        </div>
        {pct != null && (
          <div className="mt-3">
            <div className="h-2 overflow-hidden rounded-full bg-white/15"><div className="h-2 rounded-full bg-[#3CC4DA] transition-all duration-700" style={{ width: `${pct}%` }} /></div>
            <p className="mt-1 text-[11px] text-[#9fd8e6]">{k.cycle!.remaining > 0 ? L(`${k.cycle!.remaining} session(s) left this month (${k.cycle!.held} of ${k.cycle!.per})`, `فاضل ${k.cycle!.remaining} حصة في الشهر ده (${k.cycle!.held} من ${k.cycle!.per})`) : L('Last session of the month', 'آخر حصة في الشهر')}</p>
          </div>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[[k.attendancePct != null ? `${k.attendancePct}%` : '—', L('attendance', 'حضور')], [String(k.stamps), L('stamps', 'أختام')], [String(k.homeworkOpen), L('homework', 'واجب')]].map(([v, t]) => (
            <div key={t} className="rounded-xl bg-white/10 py-1.5"><p className="text-sm font-bold">{v}</p><p className="text-[11px] text-white/80">{t}</p></div>
          ))}
        </div>
      </div>
      <div className={`grid grid-cols-3 gap-2 ${tilesOnPhone ? '' : 'max-md:hidden'}`}>
        <button type="button" className={btn} onClick={() => onTab('overview', 'upcoming')}><CalendarClock className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('Sessions', 'الحصص')}</button>
        <button type="button" className={btn} onClick={() => onTab('attendance')}><ClipboardCheck className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('Attendance', 'الحضور')}</button>
        <button type="button" className={btn} onClick={() => onTab('reports')}><FileText className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('Reports', 'التقارير')}</button>
        <button type="button" className={btn} onClick={() => onTab('results')}><PencilLine className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('Homework', 'الواجبات')}</button>
        <Link href={`/dashboard/passport?s=${k.id}`} className={btn}><BookMarked className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('Passport', 'الجواز')}</Link>
        <button type="button" className={btn} onClick={() => onTab('overview', 'id-card')}><IdCard className="h-5 w-5 text-[#1E7FA0]" aria-hidden />{L('ID card', 'الكارنيه')}</button>
      </div>
      {/* 9-ج (29/11): the child's school — the parent picks it from the list */}
      <button type="button" onClick={() => setSchoolOpen(true)} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white px-3 text-start text-xs">
        <span className="flex items-center gap-2 text-slate-700"><School className="h-4 w-4 text-[#1E7FA0]" aria-hidden />{k.school ? <span><span className="text-slate-500">{L('School:', 'المدرسة:')}</span> <b>{k.school}</b>{k.schoolGrade ? ` · ${k.schoolGrade}` : ''}</span> : L(`Which school does ${k.firstName} go to?`, `${k.firstName} في مدرسة إيه؟`)}</span>
        <span className="font-medium text-[#1E7FA0]">{k.school ? L('Change', 'غيّر') : L('Choose', 'اختار')}</span>
      </button>
      <BottomSheet open={schoolOpen} onClose={() => setSchoolOpen(false)} title={L(`${k.firstName}'s school`, `مدرسة ${k.firstName}`)}>
        <SchoolPicker studentId={k.id} current={k.school} grade={k.schoolGrade} staff={false} autoFocus onSaved={() => { qc.invalidateQueries({ queryKey: ['parent-home'] }); setSchoolOpen(false) }} />
      </BottomSheet>
      {/* phase 2 (28/11): freeze / stop / change the time or way */}
      <Link href={`/dashboard/requests?s=${k.id}`} className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 text-xs font-medium text-slate-600">
        <PauseCircle className="h-4 w-4" aria-hidden /> {L(`Freeze, stop or change ${k.firstName}'s time`, `تجميد أو إيقاف أو تغيير معاد ${k.firstName}`)}
      </Link>
    </div>
  )
}
