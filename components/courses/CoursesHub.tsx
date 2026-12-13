'use client'

/**
 * The one place for courses (owner 13/12: «تعديل الكورسات والمحتوى يكون منظم ومن مكان واحد», design/family-booking/hub.html).
 * List of courses → one course with six tabs. The open course and tab live in the link, so a refresh or «back» keeps them.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenSkeleton } from '@/components/ui/screen-skeleton'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { TemplatesManager } from '@/components/delivery/TemplatesManager'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { GraduationCap, LayoutTemplate, ListTree, Pencil, Plus } from 'lucide-react'
import { isHubTab, type HubTab } from '@/lib/courses/hub-rules'
import type { HubAccess, HubDetail, HubItem } from '@/lib/courses/hub-engine'
import { CourseTile, soft } from './parts'
import { agesOf, AR_NOUN, arCount, levelsText, missingCount, tabText } from './text'
import { EditCourseDialog, NewCourseDialog } from './CourseDialogs'
import { HubOverview } from './HubOverview'
import { LevelsTab } from './LevelsTab'
import { CurriculumTab } from './CurriculumTab'
import { WaysTab } from './WaysTab'
import { DisplayTab } from './DisplayTab'
import { GroupsTab } from './GroupsTab'

const keyOf = (i: Pick<HubItem, 'kind' | 'id'>) => `${i.kind}:${i.id}`
const fromLink = () => { const q = new URLSearchParams(window.location.search); const t = q.get('tab'); return { c: q.get('c') ?? '', tab: (isHubTab(t) ? t : 'overview') as HubTab } }

export function CoursesHub() {
  const ar = useI18n().locale === 'ar'
  const { can, ready } = useMyPermissions()
  const allowed = can('class_sections', 'create') || can('website', 'update') || can('curriculum', 'create')
  const [at, setAt] = useState<{ c: string; tab: HubTab }>({ c: '', tab: 'overview' })
  const [dialog, setDialog] = useState<'new' | 'edit' | null>(null)
  const [templates, setTemplates] = useState(false)
  const chosen = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    const read = () => setAt(fromLink())
    read()
    window.addEventListener('popstate', read)
    return () => window.removeEventListener('popstate', read)
  }, [])
  const go = useCallback((c: string, tab: HubTab) => {
    setAt({ c, tab })
    window.history.pushState(null, '', `/dashboard/courses?c=${encodeURIComponent(c)}&tab=${tab}`)
  }, [])

  const { data, isLoading, error } = useQuery({ queryKey: ['courses-hub'], queryFn: () => fetchApi<{ items: HubItem[]; access: HubAccess }>('/api/courses-hub'), enabled: allowed })
  const items = data?.items ?? []
  const item = items.find((i) => keyOf(i) === at.c) ?? items[0]
  const { data: detail } = useQuery({ queryKey: ['courses-hub-detail', item ? keyOf(item) : ''], queryFn: () => fetchApi<HubDetail>(`/api/courses-hub/${item!.kind}/${item!.id}`), enabled: !!item })
  // on a phone the courses are one row: the open one is brought into sight
  useEffect(() => { chosen.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [item?.id])

  const chosenTab = useRef<HTMLButtonElement>(null)
  useEffect(() => { chosenTab.current?.scrollIntoView({ block: 'nearest', inline: 'center' }) }, [item?.id, at.tab])
  if (!ready) return <ScreenSkeleton />
  if (!allowed) return <AccessDenied title={L('Courses', 'الكورسات')} message={L("You don't have access to the courses page.", 'مش عندك صلاحية لصفحة الكورسات.')} />
  const access = data?.access
  const tabs = !access ? [] : ([['overview', true], ['levels', access.levels], ['curriculum', access.curriculum], ['ways', access.levels || access.recorded || access.oneToOne], ['display', access.display], ['groups', access.groups]] as [HubTab, boolean][]).filter(([, on]) => on).map(([t]) => t)
  const tab: HubTab = tabs.includes(at.tab) ? at.tab : 'overview'
  const canMake = can('class_sections', 'create') && can('subject_offerings', 'create')
  const canEdit = !!item && can(item.kind === 'TRACK' ? 'class_sections' : 'subject_offerings', 'update')

  return (
    <PageFrame phoneBar={canMake}>
      <PageHeader icon={GraduationCap} title={L('Courses', 'الكورسات')} help={L('Everything about a course is here.', 'كل حاجة تخص الكورس من هنا.')}
        primary={{ label: L('New course', 'كورس جديد'), icon: Plus, onClick: () => setDialog('new'), hidden: !canMake }}
        more={[
          { label: L('Templates of ways', 'قوالب الحضور'), icon: LayoutTemplate, onClick: () => setTemplates(!templates), hidden: !can('class_sections', 'update') },
          { label: L('Tracks with several courses', 'تراكات فيها أكتر من كورس'), icon: ListTree, href: '/dashboard/course-config', hidden: !can('class_sections', 'create') },
        ]} />
      {templates && <TemplatesManager canEdit={can('class_sections', 'update')} />}
      {error ? <p className="rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-800">{(error as Error).message}</p> : isLoading ? <ScreenSkeleton /> : !item || !access ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-500">{L('No courses yet. Start with the first one.', 'لسه مفيش كورسات. ابدأ بأول واحد.')}</p>
      ) : (
        <div className="grid gap-4 lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start">
          <nav aria-label={L('Courses', 'الكورسات')} data-testid="hub-list" className="-mx-3.5 flex gap-2 overflow-x-auto px-3.5 pb-1 sm:mx-0 sm:px-0 lg:flex-col lg:overflow-visible">
            {items.map((i) => {
              const on = keyOf(i) === keyOf(item)
              return (
                <button key={keyOf(i)} ref={on ? chosen : undefined} type="button" aria-current={on ? 'true' : undefined} onClick={() => go(keyOf(i), tab)}
                  className={`flex w-56 shrink-0 items-center gap-3 rounded-2xl border-2 bg-white p-2 text-start lg:w-full ${on ? 'border-indigo-600' : 'border-slate-200 hover:border-slate-300'}`}>
                  <CourseTile color={i.color} />
                  <span className="min-w-0"><b className="block truncate text-slate-900">{i.name}</b>
                    <span className={`text-sm font-semibold ${i.missing.length ? 'text-amber-700' : 'text-emerald-700'}`}>{i.missing.length ? missingCount(i.missing.length) : L('Complete', 'كامل')}</span></span>
                </button>
              )
            })}
          </nav>
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 bg-white p-4" data-testid="hub-head">
              <CourseTile color={item.color} className="h-16 w-20" />
              <div className="min-w-40 flex-1">
                <h2 className="text-xl font-bold text-slate-900">{item.name}</h2>
                <p className="text-sm text-slate-500">{[agesOf(item, ar), levelsText(item.levels.filter((l) => l.isActive).length), access.groups ? L(`${item.students} student(s)`, arCount(item.students, AR_NOUN.student)) : ''].filter(Boolean).join(' · ')}</p>
                {item.listing && <p className={`text-sm font-semibold ${item.listing.show ? 'text-emerald-700' : 'text-slate-500'}`}>{item.listing.show ? L('Shown on the website', 'ظاهر على الموقع') : L('Not shown on the website', 'مش ظاهر على الموقع')}</p>}
              </div>
              <div className="flex gap-2 max-sm:w-full">
                {canEdit && <button type="button" className={`${soft} max-sm:flex-1`} onClick={() => setDialog('edit')}><Pencil className="h-4 w-4" />{L('Details', 'البيانات')}</button>}
                {item.listing?.show && <a className={`${soft} max-sm:flex-1`} href={`/courses/${item.listing.slug}`} target="_blank" rel="noreferrer">{L('See the page', 'شوف الصفحة')}</a>}
              </div>
            </div>
            <div role="tablist" aria-label={item.name} className="flex gap-2 overflow-x-auto pb-1">
              {tabs.map((t) => <button key={t} ref={t === tab ? chosenTab : undefined} role="tab" aria-selected={t === tab} type="button" onClick={() => go(keyOf(item), t)} className={`min-h-11 shrink-0 rounded-xl border px-4 text-sm font-semibold ${t === tab ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'}`}>{tabText(t)}</button>)}
            </div>
            <div role="tabpanel" aria-label={tabText(tab)} key={`${keyOf(item)}:${tab}`}>
              {tab === 'overview' && <HubOverview item={item} detail={detail} access={access} go={(t) => go(keyOf(item), t)} editDetails={() => setDialog('edit')} />}
              {tab === 'levels' && <LevelsTab item={item} detail={detail} />}
              {tab === 'curriculum' && <CurriculumTab item={item} />}
              {tab === 'ways' && <WaysTab item={item} access={access} />}
              {tab === 'display' && <DisplayTab item={item} />}
              {tab === 'groups' && <GroupsTab groups={detail?.groups ?? []} />}
            </div>
          </div>
        </div>
      )}
      {dialog === 'new' && <NewCourseDialog onClose={() => setDialog(null)} onMade={(id) => { setDialog(null); go(`TRACK:${id}`, 'overview') }} />}
      {dialog === 'edit' && item && <EditCourseDialog key={keyOf(item)} item={item} onClose={() => setDialog(null)} />}
      <DataExchangeButtons dataset="courseStructure" />
    </PageFrame>
  )
}
