'use client'

/**
 * The course page editor (owner 13/12): words, photos & videos, control. Words and control are a DRAFT until «Publish», so
 * families never see half a page; photos apply at once (each one says where it shows). Older versions come back as a draft.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { SECTION_LABEL } from '@/lib/site/courses'
import { changedParts, type CoursePage } from '@/lib/site/course-page'
import type { CoursePageData } from '@/lib/site/course-page-store'
import type { HubItem } from '@/lib/courses/hub-engine'
import { Loader2 } from 'lucide-react'
import { field, Field, Panel, soft } from './parts'
import { PageWords } from './page-words'
import { PageMedia } from './page-media'
import { PageControl } from './page-control'

type Part = 'words' | 'media' | 'control'

export function DisplayTab({ item }: { item: HubItem }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const disabled = !useMyPermissions().can('website', 'update')
  const api = `/api/courses-hub/${item.kind}/${item.id}/page-content`
  const { data, error } = useQuery({ queryKey: ['course-page', item.id], queryFn: () => fetchApi<CoursePageData>(api) })
  const [part, setPart] = useState<Part>('words')
  const [page, setPage] = useState<CoursePage | null>(null)
  const [slug, setSlug] = useState('')
  const saved = data ? data.draft ?? data.live : null
  useEffect(() => { if (data && !page) { setPage(data.draft ?? data.live); setSlug(data.slug) } }, [data, page])

  const unsaved = !!page && !!saved && changedParts(page, saved).length > 0
  useEffect(() => {
    if (!unsaved) return
    const warn = (e: BeforeUnloadEvent) => e.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [unsaved])

  const done = async (fresh: CoursePageData, words: string) => {
    qc.setQueryData(['course-page', item.id], fresh)
    setPage(fresh.draft ?? fresh.live); setSlug(fresh.slug)
    await Promise.all([qc.invalidateQueries({ queryKey: ['courses-hub'] }), qc.invalidateQueries({ queryKey: ['website-courses'] })])
    notify.success(words)
  }
  const put = () => fetchApi<CoursePageData>(api, { method: 'PUT', body: JSON.stringify({ page }) })
  const post = (body: object) => fetchApi<CoursePageData>(api, { method: 'POST', body: JSON.stringify(body) })
  const onError = (e: Error) => notify.error(e.message)
  const save = useMutation({ mutationFn: put, onSuccess: (d) => done(d, L('Draft saved. Families still see the old page.', 'المسودة اتحفظت. الأهالي لسه شايفين الصفحة القديمة.')), onError })
  const publish = useMutation({ mutationFn: async () => { if (unsaved) await put(); return post({ action: 'PUBLISH', slug }) }, onSuccess: (d) => done(d, L('Published', 'اتنشرت')), onError })
  const act = useMutation({ mutationFn: (v: { body: object; words: string }) => post(v.body).then((d) => ({ d, words: v.words })), onSuccess: ({ d, words }) => done(d, words), onError })

  if (error) return <p className="rounded-xl bg-rose-50 p-4 text-sm font-semibold text-rose-800">{(error as Error).message}</p>
  if (!data || !page) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  const busy = save.isPending || publish.isPending || act.isPending
  const waiting = unsaved || !!data.draft || !data.show || slug !== data.slug
  const blocked = data.media.filter((m) => m.blocked).length
  const partText = (k: CoursePageData['versions'][number]['parts'][number]) => (k === 'text' ? L('the name and description', 'الاسم والوصف') : k === 'control' ? L('the controls', 'التحكم') : L(SECTION_LABEL[k].en, SECTION_LABEL[k].ar))
  const parts: [Part, string][] = [['words', L('Words', 'الكلام')], ['media', L(`Photos & videos (${data.media.length})`, `الصور والفيديو (${data.media.length})`)], ['control', L('Control', 'التحكم')]]

  return (
    <div className="space-y-4 pb-20">
      <div role="tablist" aria-label={L('Course page', 'صفحة العرض')} className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {parts.map(([k, text]) => <button key={k} type="button" role="tab" aria-selected={k === part} onClick={() => setPart(k)} className={`min-h-11 flex-1 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${k === part ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'}`}>{text}</button>)}
      </div>
      {blocked > 0 && part !== 'media' && <button type="button" onClick={() => setPart('media')} className="w-full rounded-xl border border-amber-200 bg-amber-50 p-3 text-start text-sm font-semibold text-amber-900">{L(`${blocked} photo(s) wait for the parents' agreement`, `${blocked === 1 ? 'صورة مستنية' : `${blocked} صور مستنيين`} موافقة الأهل`)}</button>}

      {part === 'words' && <PageWords item={item} page={page} setPage={setPage} disabled={disabled} />}
      {part === 'media' && <PageMedia item={item} data={data} disabled={disabled} />}
      {part === 'control' && (
        <PageControl page={page} setPage={setPage} defaults={data.sectionDefaults} disabled={disabled}>
          <Panel title={L('Link of the page', 'لينك الصفحة')}>
            <Field label={L('Link name', 'اسم اللينك')} hint={data.show && slug !== data.slug ? L('The old link stops working after you publish.', 'اللينك القديم هيبطل يفتح بعد ما تنشر.') : `/courses/${slug}`}>
              <input dir="ltr" maxLength={60} disabled={disabled} className={field} value={slug} onChange={(e) => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ''))} />
            </Field>
          </Panel>
          {data.versions.length > 0 && (
            <Panel title={L('Older versions', 'النسخ القديمة')} testId="page-versions">
              <ul className="divide-y divide-slate-100">
                {data.versions.map((v) => (
                  <li key={v.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <span className="min-w-0"><b className="block text-slate-800">{new Date(v.at).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', hour: 'numeric', minute: '2-digit' })}</b>
                      <span className="text-slate-500">{[v.by, v.parts.length ? L(`different: ${v.parts.map(partText).join(', ')}`, `المختلف: ${v.parts.map(partText).join('، ')}`) : L('same as now', 'زي الحالية')].filter(Boolean).join(' · ')}</span></span>
                    {!disabled && v.parts.length > 0 && <button type="button" disabled={busy} className={soft} onClick={async () => { if (!unsaved || (await ask(L('What you wrote and did not save will be lost. Go on?', 'اللي كتبته ولسه ماحفظتهوش هيضيع. تكمّل؟')))) act.mutate({ body: { action: 'RESTORE', versionId: v.id }, words: L('Back as a draft. Look at it, then publish.', 'رجعت مسودة. راجعها وبعدين انشر.') }) }}>{L('Bring back', 'رجّعها')}</button>}
                  </li>
                ))}
              </ul>
            </Panel>
          )}
          {data.show && !disabled && <button type="button" disabled={busy} className={`${soft} w-full text-rose-700`} onClick={async () => { if (await ask(L('Hide the page? Families and the website stop seeing it, and nobody can book it.', 'تخفي الصفحة؟ الأهالي والموقع مش هيشوفوها، ومحدش هيقدر يحجز الكورس.'), { danger: true })) act.mutate({ body: { action: 'HIDE' }, words: L('Hidden', 'اتخفت') }) }}>{L('Hide the page', 'اخفي الصفحة')}</button>}
        </PageControl>
      )}

      {!disabled && (waiting || busy) && (
        <div data-testid="page-save-bar" className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur md:bottom-4">
          <p className="text-sm font-semibold text-slate-700">{unsaved ? L('You have changes not saved', 'فيه تعديلات لسه ماتحفظتش') : data.draft ? L('A draft waits to be published', 'فيه مسودة مستنية النشر') : !data.show ? L('Not published yet', 'لسه مش منشورة') : L('The link changed', 'اللينك اتغيّر')}</p>
          <div className="flex gap-2 max-sm:w-full">
            {data.draft && !unsaved && <button type="button" disabled={busy} className={`${soft} max-sm:flex-1`} onClick={async () => { if (await ask(L('Throw the draft away and keep the published page?', 'تمسح المسودة وتسيب الصفحة المنشورة زي ما هي؟'))) act.mutate({ body: { action: 'DISCARD' }, words: L('The draft is gone', 'المسودة اتمسحت') }) }}>{L('Drop the draft', 'امسح المسودة')}</button>}
            {unsaved && <button type="button" disabled={busy} className={`${soft} max-sm:flex-1`} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{L('Save draft', 'احفظ مسودة')}</button>}
            <button type="button" disabled={busy} className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-5 text-sm font-bold text-white hover:bg-indigo-700 disabled:opacity-50 max-sm:flex-1" onClick={() => publish.mutate()}>{publish.isPending && <Loader2 className="h-4 w-4 animate-spin" />}{L('Publish', 'انشر')}</button>
          </div>
        </div>
      )}
    </div>
  )
}
