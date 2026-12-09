'use client'

/**
 * 6-1 forms: one form — tabs: questions · settings · after sending · share · answers · numbers (+ preview).
 * Changes are saved as a draft; «Publish» makes a new version (the public link always shows the last published one).
 */
import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Copy, Eye, Loader2, Send } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import type { FormAction, FormField, FormSettings } from '@/lib/forms/rules'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { QuestionsEditor } from '@/components/forms/QuestionsEditor'
import { FormActionsEditor, FormSettingsEditor } from '@/components/forms/FormSettingsEditor'
import { FormAnswers, FormNumbers, FormShare } from '@/components/forms/FormPanels'
import { FormRunner } from '@/components/forms/FormRunner'
import { SavedTick, useSavedFlash } from '@/components/ui/motion'

type Form = { id: string; slug: string; template: string; titleEn: string; titleAr: string; introEn: string | null; introAr: string | null; status: string; version: number; fields: FormField[]; settings: FormSettings; actions: FormAction[]; campusId: string | null }
const STATUS: Record<string, [string, string, string]> = {
  DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-600'], PUBLISHED: ['Published', 'منشور', 'bg-emerald-100 text-emerald-800'],
  CLOSED: ['Closed', 'مقفول', 'bg-amber-100 text-amber-800'], ARCHIVED: ['Archived', 'متأرشف', 'bg-slate-100 text-slate-400'],
}
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3'

export default function FormBuilderPage({ params }: { params: Promise<{ id: string }> }) {
  useI18n()
  const { id } = use(params)
  const router = useRouter()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading, error } = useQuery({ queryKey: ['form', id], queryFn: () => fetchApi<Form>(`/api/forms/${id}`) })
  const [draft, setDraft] = useState<Form | null>(null)
  const [dirty, setDirty] = useState(false)
  const [preview, setPreview] = useState(false)
  const [saved, flash] = useSavedFlash()
  useEffect(() => { if (data && !dirty) setDraft(data) }, [data, dirty])
  // warn before leaving with unsaved changes
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', h); return () => window.removeEventListener('beforeunload', h)
  }, [dirty])
  const edit = (p: Partial<Form>) => { setDraft((d) => (d ? { ...d, ...p } : d)); setDirty(true) }
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/forms/${id}`, { method: 'PATCH', body: JSON.stringify({ titleEn: draft!.titleEn, titleAr: draft!.titleAr, introEn: draft!.introEn, introAr: draft!.introAr, fields: draft!.fields, settings: draft!.settings, actions: draft!.actions }) }),
    onSuccess: () => { setDirty(false); flash(); qc.invalidateQueries({ queryKey: ['form', id] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const publish = useMutation({
    mutationFn: async () => { if (dirty) await save.mutateAsync(); return fetchApi<{ version: number }>(`/api/forms/${id}/publish`, { method: 'POST' }) },
    onSuccess: (r) => { notify.success(L(`Published (version ${r.version})`, `اتنشر (نسخة ${r.version})`)); qc.invalidateQueries({ queryKey: ['form', id] }); qc.invalidateQueries({ queryKey: ['forms'] }); setTab('share') },
    onError: (e: Error) => notify.error(e.message),
  })
  const status = useMutation({
    mutationFn: (s: 'CLOSED' | 'PUBLISHED' | 'ARCHIVED') => fetchApi(`/api/forms/${id}/status`, { method: 'POST', body: JSON.stringify({ status: s }) }),
    onSuccess: (_, s) => { qc.invalidateQueries({ queryKey: ['form', id] }); qc.invalidateQueries({ queryKey: ['forms'] }); if (s === 'ARCHIVED') router.push('/dashboard/forms') },
    onError: (e: Error) => notify.error(e.message),
  })
  const dup = useMutation({
    mutationFn: () => fetchApi<{ id: string }>(`/api/forms/${id}/duplicate`, { method: 'POST' }),
    onSuccess: (r) => router.push(`/dashboard/forms/${r.id}`),
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !draft) return <div className="mx-auto max-w-3xl p-4"><PageSkeleton variant="detail" /></div>
  if (error) return <p className="p-6 text-center text-slate-500">{L('Form not found.', 'الفورم مش موجود.')}</p>
  const canEdit = can('forms', 'update')
  const st = STATUS[draft.status] ?? STATUS.DRAFT
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 pb-28 sm:p-6">
      <div className="space-y-2">
        <Link href="/dashboard/forms" className="inline-flex items-center gap-1 text-sm text-slate-500"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{L('Forms', 'الفورمات')}</Link>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="min-w-0 flex-1 truncate text-xl font-bold text-slate-900">{L(draft.titleEn || draft.titleAr, draft.titleAr || draft.titleEn)}</h1>
          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${st[2]}`}>{L(st[0], st[1])}{draft.version ? ` · v${draft.version}` : ''}</span>
          {dirty && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">{L('Not saved', 'مش متحفوظ')}</span>}
        </div>
      </div>

      <Tabs value={tab ?? 'questions'} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="questions">{L('Questions', 'الأسئلة')}</TabsTrigger>
          <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>
          <TabsTrigger value="after">{L('After sending', 'بعد الإرسال')}</TabsTrigger>
          <TabsTrigger value="share">{L('Share', 'النشر')}</TabsTrigger>
          <TabsTrigger value="answers">{L('Answers', 'الردود')}</TabsTrigger>
          <TabsTrigger value="numbers">{L('Numbers', 'الأرقام')}</TabsTrigger>
        </TabsList>
        <TabsContent value="questions" className="mt-4 space-y-4">
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-slate-600">{L('Title (Arabic)', 'العنوان (عربي)')}<input dir="rtl" className={inp} disabled={!canEdit} value={draft.titleAr} onChange={(e) => edit({ titleAr: e.target.value })} /></label>
            <label className="text-xs text-slate-600">{L('Title (English)', 'العنوان (إنجليزي)')}<input dir="ltr" className={inp} disabled={!canEdit} value={draft.titleEn} onChange={(e) => edit({ titleEn: e.target.value })} /></label>
            <label className="text-xs text-slate-600">{L('Intro (Arabic)', 'مقدمة (عربي)')}<textarea dir="rtl" className={`${inp} h-20 py-2`} disabled={!canEdit} value={draft.introAr ?? ''} onChange={(e) => edit({ introAr: e.target.value })} /></label>
            <label className="text-xs text-slate-600">{L('Intro (English)', 'مقدمة (إنجليزي)')}<textarea dir="ltr" className={`${inp} h-20 py-2`} disabled={!canEdit} value={draft.introEn ?? ''} onChange={(e) => edit({ introEn: e.target.value })} /></label>
          </div>
          <QuestionsEditor fields={draft.fields} onChange={(fields) => edit({ fields })} />
        </TabsContent>
        <TabsContent value="settings" className="mt-4"><FormSettingsEditor s={draft.settings} set={(p) => edit({ settings: { ...draft.settings, ...p } })} /></TabsContent>
        <TabsContent value="after" className="mt-4"><FormActionsEditor actions={draft.actions} set={(actions) => edit({ actions })} /></TabsContent>
        <TabsContent value="share" className="mt-4"><FormShare formId={id} slug={draft.slug} published={draft.version > 0 && draft.status === 'PUBLISHED'} /></TabsContent>
        <TabsContent value="answers" className="mt-4"><FormAnswers formId={id} fields={draft.fields} canApprove={can('forms', 'approve')} canExport={can('forms', 'export')} /></TabsContent>
        <TabsContent value="numbers" className="mt-4"><FormNumbers formId={id} /></TabsContent>
      </Tabs>

      {/* the main buttons, under the thumb on a phone */}
      {canEdit && (
        <div className="fixed inset-x-0 bottom-[4.5rem] z-30 border-t border-slate-200 bg-white/95 px-4 py-2 backdrop-blur md:bottom-0">
          <div className="mx-auto flex max-w-3xl flex-wrap gap-2">
            <button type="button" onClick={() => setPreview(true)} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold"><Eye className="h-4 w-4" />{L('Preview', 'معاينة')}</button>
            <button type="button" disabled={!dirty || save.isPending} onClick={() => save.mutate()} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-indigo-200 px-3 text-sm font-semibold text-indigo-700 disabled:opacity-50">
              {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : saved ? <SavedTick label={L('Saved', 'اتحفظ')} /> : L('Save', 'احفظ')}
            </button>
            <button type="button" disabled={publish.isPending} onClick={() => publish.mutate()} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-sm font-bold text-white disabled:opacity-60">
              {publish.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}{draft.version ? L('Publish the changes', 'انشر التعديلات') : L('Publish', 'انشر')}
            </button>
            <details className="relative">
              <summary className="inline-flex min-h-11 cursor-pointer list-none items-center rounded-xl border border-slate-200 px-3 text-sm">⋯</summary>
              <div className="absolute bottom-12 end-0 z-40 w-52 space-y-1 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg">
                <button disabled={dup.isPending} type="button" onClick={() => dup.mutate()} className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-start text-sm hover:bg-slate-50"><Copy className="h-4 w-4" />{L('Make a copy', 'اعمل نسخة')}</button>
                {draft.status === 'PUBLISHED' && <button disabled={status.isPending} type="button" onClick={() => status.mutate('CLOSED')} className="w-full rounded-lg px-2 py-2 text-start text-sm hover:bg-slate-50">{L('Close (stop answers)', 'اقفله (وقّف الردود)')}</button>}
                {draft.status === 'CLOSED' && <button disabled={status.isPending} type="button" onClick={() => status.mutate('PUBLISHED')} className="w-full rounded-lg px-2 py-2 text-start text-sm hover:bg-slate-50">{L('Open again', 'افتحه تاني')}</button>}
                {can('forms', 'delete') && <button disabled={status.isPending} type="button" onClick={async () => { if (await ask(L('Archive this form? Its answers stay.', 'تأرشف الفورم ده؟ الردود هتفضل.'))) status.mutate('ARCHIVED') }} className="w-full rounded-lg px-2 py-2 text-start text-sm text-rose-600 hover:bg-rose-50">{L('Archive', 'أرشفة')}</button>}
              </div>
            </details>
          </div>
        </div>
      )}

      <BottomSheet open={preview} onClose={() => setPreview(false)} title={L('Preview (nothing is sent)', 'معاينة (مفيش حاجة بتتبعت)')} wide>
        <div className={`-m-4 p-4 keep-light ${draft.settings.theme === 'KIDS' ? 'bg-gradient-to-b from-amber-50 to-indigo-50' : 'bg-slate-50'}`}>
          <h2 className="mb-3 text-xl font-bold text-slate-900">{L(draft.titleEn || draft.titleAr, draft.titleAr || draft.titleEn)}</h2>
          <FormRunner key={JSON.stringify(draft.fields).length} preview prefill={null} form={{ slug: draft.slug, titleEn: draft.titleEn, titleAr: draft.titleAr, introEn: draft.introEn, introAr: draft.introAr, version: -1, fields: draft.fields, theme: draft.settings.theme, account: draft.settings.account, thanksEn: draft.settings.thanksEn, thanksAr: draft.settings.thanksAr, goal: draft.settings.goal }} />
        </div>
      </BottomSheet>
    </div>
  )
}
