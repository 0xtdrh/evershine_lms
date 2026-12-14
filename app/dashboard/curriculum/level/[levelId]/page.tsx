'use client'

/** LMS L1: curriculum versions of one level — create / copy / import, review & publish, sessions list, course skills. */

import { ask } from '@/components/ui/confirm-dialog'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams, useRouter, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowLeft, Download, Loader2, MessageSquare, Plus, Trash2, Upload } from 'lucide-react'
import { VariantsManager, type Variant } from '@/components/curriculum/VariantsManager'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

interface Edition { id: string; number: number; status: string; notes: string | null; variantId: string | null; sessionCount: number; groupCount: number; publishedAt: string | null; createdAt: string }
interface Skill { id: string; nameEn: string; nameAr: string }
interface LevelData {
  level: { id: string; name: string; numberOfSessions: number; subject: { id: string; name: string; track: { id: string; name: string } | null } }
  editions: Edition[]; variants: Variant[]; skills: Skill[]; can: { edit: boolean; approve: boolean; delete: boolean }
}
interface EditionData { edition: Edition; sessions: { id: string; number: number; titleEn: string; titleAr: string; durationMin: number | null; blockCount: number; openComments: number }[] }

const STATUS_STYLE: Record<string, string> = {
  DRAFT: 'border-sky-200 bg-sky-50 text-sky-700', IN_REVIEW: 'border-amber-200 bg-amber-50 text-amber-700',
  PUBLISHED: 'border-emerald-200 bg-emerald-50 text-emerald-700', ARCHIVED: 'border-slate-200 bg-slate-50 text-slate-500',
}

function NewEditionDialog({ data, variantId, onDone }: { data: LevelData; variantId: string; onDone: (id: string) => void }) {
  // a02: a new version of the curriculum shown (main or another); it may start from any version of any curriculum
  const [from, setFrom] = useState<string>(data.editions.find((e) => e.status === 'PUBLISHED' && (e.variantId ?? '') === variantId)?.id ?? data.editions.find((e) => e.status === 'PUBLISHED')?.id ?? 'blank')
  const curName = (id: string | null) => (id ? data.variants.find((v) => v.id === id)?.name ?? '' : L('Main curriculum', 'المنهج الأساسي'))
  const [notes, setNotes] = useState('')
  const { t } = useI18n()
  const create = useMutation({
    mutationFn: () => fetchApi<{ id: string }>(`/api/curriculum/levels/${data.level.id}`, { method: 'POST', body: JSON.stringify({ copyFromId: from === 'blank' ? null : from, notes: notes || null, variantId: variantId || null }) }),
    onSuccess: (r) => { notify.success(L('Draft created', 'المسودة اتعملت')); onDone(r.id) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-3 text-sm">
      <p className="text-xs text-slate-600">{L('For:', 'لـ:')} <b>{curName(variantId || null)}</b></p>
      <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Start from', 'ابدأ من')}</span>
        <Select value={from} onValueChange={setFrom}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="blank">{L(`Empty (${data.level.numberOfSessions} empty sessions)`, `فاضية (${arCount(data.level.numberOfSessions, AR_NOUN.session)} فاضية)`)}</SelectItem>
            {data.editions.map((e) => <SelectItem key={e.id} value={e.id}>{L('Copy of version', 'نسخة من النسخة')} {e.number} · {curName(e.variantId)} ({t(`cur.status.${e.status}` as 'cur.status.DRAFT')})</SelectItem>)}
          </SelectContent>
        </Select>
      </label>
      <label className="block space-y-1"><span className="text-xs text-slate-500">{L('What changes in this version? (optional)', 'إيه اللي اتغيّر في النسخة دي؟ (اختياري)')}</span><Input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
      <div className="flex justify-end"><Button onClick={() => create.mutate()} disabled={create.isPending}>{create.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L('Create draft', 'اعمل مسودة')}</Button></div>
    </div>
  )
}

function SkillsCard({ data }: { data: LevelData }) {
  const qc = useQueryClient()
  const [en, setEn] = useState('')
  const [ar, setAr] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: ['curriculum-level', data.level.id] })
  const add = useMutation({
    mutationFn: () => fetchApi('/api/curriculum/skills', { method: 'POST', body: JSON.stringify({ subjectId: data.level.subject.id, nameEn: en, nameAr: ar }) }),
    onSuccess: () => { setEn(''); setAr(''); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const del = useMutation({ mutationFn: (id: string) => fetchApi(`/api/curriculum/skills/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{L('Skills of', 'مهارات')} {data.level.subject.name}</CardTitle><CardDescription>{L('Tag lessons with skills; later they feed the skills chart in reports and the passport.', 'علّم الدروس بالمهارات؛ بعدين بتغذّي رسم المهارات في التقارير والـ Passport.')}</CardDescription></CardHeader>
      <CardContent className="space-y-2 text-sm">
        <div className="flex flex-wrap gap-1">
          {data.skills.map((s) => (
            <span key={s.id} className="inline-flex items-center gap-1 rounded-full border border-indigo-100 bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
              {s.nameEn}{s.nameAr ? ` · ${s.nameAr}` : ''}
              {data.can.delete && <button disabled={del.isPending} type="button" aria-label={L('Remove', 'شيل')} onClick={async () => { if (await ask(L('Remove this skill?', 'تشيل المهارة دي؟'))) del.mutate(s.id) }}><Trash2 className="h-3 w-3" /></button>}
            </span>
          ))}
          {!data.skills.length && <span className="text-xs text-slate-400">{L('No skills yet.', 'لسه مفيش مهارات.')}</span>}
        </div>
        {data.can.edit && (
          <div className="flex flex-wrap gap-2">
            <Input className="h-8 w-40" placeholder={L('Skill (English)', 'المهارة (إنجليزي)')} value={en} onChange={(e) => setEn(e.target.value)} />
            <Input className="h-8 w-40" dir="rtl" placeholder="المهارة (عربي)" value={ar} onChange={(e) => setAr(e.target.value)} />
            <Button aria-label={L('Add', 'ضيف')} size="sm" variant="outline" disabled={!en.trim() || add.isPending} onClick={() => add.mutate()}><Plus className="h-4 w-4" /></Button>
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export default function CurriculumLevelPage() {
  const { levelId } = useParams<{ levelId: string }>()
  const search = useSearchParams()
  const router = useRouter()
  const { t, pick } = useI18n()
  const qc = useQueryClient()
  const [selected, setSelected] = useState<string | null>(search.get('edition'))
  const [newOpen, setNewOpen] = useState(false)
  const [variant, setVariant] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const { data, isLoading, error } = useQuery({ queryKey: ['curriculum-level', levelId], queryFn: () => fetchApi<LevelData>(`/api/curriculum/levels/${levelId}`) })
  useEffect(() => {
    const mine = data?.editions.filter((e) => (e.variantId ?? '') === variant) ?? []
    if (data && (!selected || !mine.some((e) => e.id === selected))) {
      setSelected(mine.find((e) => e.status === 'PUBLISHED')?.id ?? mine.find((e) => e.status === 'DRAFT' || e.status === 'IN_REVIEW')?.id ?? mine[0]?.id ?? null) // fixes 15/11 (G): the live version first
    }
  }, [data, selected, variant])
  const { data: ed } = useQuery({ queryKey: ['curriculum-edition', selected], queryFn: () => fetchApi<EditionData>(`/api/curriculum/editions/${selected}`), enabled: !!selected })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['curriculum-level', levelId] }); qc.invalidateQueries({ queryKey: ['curriculum-edition'] }); qc.invalidateQueries({ queryKey: ['curriculum-tree'] }) }

  const act = useMutation({
    mutationFn: (action: string) => fetchApi(`/api/curriculum/editions/${selected}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
    onSuccess: () => { notify.success(t('common.saved')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const remove = useMutation({
    mutationFn: () => fetchApi(`/api/curriculum/editions/${selected}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Draft deleted', 'المسودة اتمسحت')); setSelected(null); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const addSession = useMutation({
    mutationFn: () => fetchApi<{ id: string }>(`/api/curriculum/editions/${selected}`, { method: 'POST' }),
    onSuccess: (r) => router.push(`/dashboard/curriculum/session/${r.id}`),
    onError: (e: Error) => notify.error(e.message),
  })
  const importFile = useMutation({
    mutationFn: async (file: File) => fetchApi<{ id: string }>(`/api/curriculum/levels/${levelId}/import`, { method: 'POST', body: await file.text() }),
    onSuccess: (r) => { notify.success(L('Imported as a new draft', 'اتستورد كمسودة جديدة')); setSelected(r.id); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  if (error || !data) return <p className="text-sm text-slate-500">{(error as Error)?.message ?? L('Not found', 'مش موجود')}</p>
  const cur = ed?.edition
  const can = data.can
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Link href={can.edit ? `/dashboard/courses?c=${encodeURIComponent(data.level.subject.track ? `TRACK:${data.level.subject.track.id}` : `COURSE:${data.level.subject.id}`)}&tab=curriculum` : '/dashboard/curriculum'} className="inline-flex min-h-11 items-center gap-1 text-sm text-slate-600 hover:text-slate-800"><ArrowLeft className="h-3 w-3 rtl:rotate-180" /> {can.edit ? data.level.subject.track?.name ?? data.level.subject.name : t('cur.title')}</Link>
        <h1 className="text-2xl font-bold text-slate-900">{data.level.subject.name} — {data.level.name}</h1>
        <p className="text-sm text-slate-500">{data.level.subject.track?.name ?? ''} · {L(`${data.level.numberOfSessions} sessions planned`, `${arCount(data.level.numberOfSessions, AR_NOUN.session)} متخططة`)}</p>
      </div>

      <VariantsManager levelId={data.level.id} variants={data.variants ?? []} selected={variant} onSelect={(id) => { setVariant(id); setSelected(null) }} canEdit={can.edit} canDelete={can.delete} />

      <div className="flex flex-wrap items-center gap-2">
        {data.editions.filter((e) => (e.variantId ?? '') === variant).map((e) => (
          <button key={e.id} type="button" onClick={() => setSelected(e.id)} className={`rounded-lg border px-3 py-1.5 text-sm ${selected === e.id ? 'border-indigo-400 bg-indigo-50 font-semibold' : 'border-slate-200 hover:bg-slate-50'}`}>
            v{e.number} <span className={`ms-1 rounded-full border px-1.5 text-[10px] ${STATUS_STYLE[e.status]}`}>{t(`cur.status.${e.status}` as 'cur.status.DRAFT')}</span>
          </button>
        ))}
        {cur?.status === 'PUBLISHED' && (() => { const nd = data.editions.find((e) => (e.variantId ?? '') === variant && (e.status === 'DRAFT' || e.status === 'IN_REVIEW')); return nd ? <button type="button" onClick={() => setSelected(nd.id)} className="rounded-lg bg-sky-50 px-3 py-1.5 text-xs text-sky-800 underline">{L(`There is a new version v${nd.number} being prepared — open it`, `فيه نسخة جديدة v${nd.number} بتتجهّز — افتحها`)}</button> : null })()}
        {can.edit && <Button size="sm" className="gap-1" onClick={() => setNewOpen(true)}><Plus className="h-4 w-4" /> {t('cur.newEdition')}</Button>}
        {can.edit && (
          <>
            <Button size="sm" variant="outline" className="gap-1" onClick={() => fileRef.current?.click()} disabled={importFile.isPending}><Upload className="h-4 w-4" /> {L('Import', 'استيراد')}</Button>
            <input ref={fileRef} type="file" accept=".json,application/json" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile.mutate(f); e.target.value = '' }} />
          </>
        )}
      </div>

      {!data.editions.some((e) => (e.variantId ?? '') === variant) && <p className="text-sm text-slate-500">{L('No curriculum for this level yet.', 'لسه مفيش منهج للمستوى ده.')}{can.edit ? L(' Create the first version.', ' اعمل أول نسخة.') : ''}</p>}

      {cur && (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span>{L('Version', 'النسخة')} {cur.number} <span className={`ms-1 rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLE[cur.status]}`}>{t(`cur.status.${cur.status}` as 'cur.status.DRAFT')}</span></span>
              <span className="flex flex-wrap gap-2">
                {can.edit && cur.status === 'DRAFT' && <Button size="sm" variant="outline" onClick={() => act.mutate('submit')} disabled={act.isPending}>{t('cur.submitReview')}</Button>}
                {can.approve && (cur.status === 'IN_REVIEW' || cur.status === 'DRAFT') && <Button size="sm" onClick={async () => { const empty = ed?.sessions.filter((x) => !x.blockCount).map((x) => x.number) ?? []; const warn = empty.length ? L(` Note: ${empty.length} session(s) have no content yet (${empty.join(', ')}) — students will see «content coming soon».`, ` تنبيه: ${arCount(empty.length, AR_NOUN.session)} لسه من غير محتوى (${empty.join('، ')}) — الطالب هيشوف «المحتوى جاي قريب».`) : ''; if ((await ask(L('Publish this version? New groups of this level will use it.', 'تنشر النسخة دي؟ الجروبات الجديدة في المستوى ده هتستخدمها.') + warn))) act.mutate('publish') }} disabled={act.isPending}>{t('cur.publish')}</Button>}
                {can.approve && cur.status === 'IN_REVIEW' && <Button size="sm" variant="outline" onClick={() => act.mutate('reject')} disabled={act.isPending}>{L('Back to draft', 'رجّعها مسودة')}</Button>}
                {can.approve && cur.status === 'PUBLISHED' && <Button disabled={act.isPending} size="sm" variant="ghost" onClick={async () => { if ((await ask(L('Archive this version? Groups already using it keep reading it.', 'تأرشف النسخة دي؟ الجروبات اللي شغالة عليها هتفضل تقراها.')))) act.mutate('archive') }}>{L('Archive', 'أرشفة')}</Button>}
                {can.edit && <Button size="sm" variant="ghost" className="gap-1" asChild><a href={`/api/curriculum/editions/${cur.id}/export`}><Download className="h-4 w-4" /> {L('Export', 'تصدير')}</a></Button>}
                {can.delete && cur.status === 'DRAFT' && <Button aria-label={L('Delete', 'امسح')} disabled={remove.isPending} size="sm" variant="ghost" className="gap-1 text-rose-600" onClick={async () => { if ((await ask(L('Delete this draft and all its content?', 'تمسح المسودة دي وكل محتواها؟')))) remove.mutate() }}><Trash2 className="h-4 w-4" /></Button>}
              </span>
            </CardTitle>
            <CardDescription>
              {cur.notes ? `${cur.notes} · ` : ''}{((n) => L(`${n} group(s) on it`, n === 0 ? 'مفيش جروب شغال عليها' : n === 1 ? 'جروب واحد شغال عليها' : `${arCount(n, AR_NOUN.group)} شغالين عليها`))(data.editions.find((e) => e.id === cur.id)?.groupCount ?? 0)}
              {cur.status !== 'DRAFT' && can.edit ? L(' · To change it, create a new version (copy) — published versions are locked.', ' · علشان تعدّلها اعمل نسخة جديدة — النسخ المنشورة مقفولة.') : ''}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-1">
            {ed.sessions.map((s) => (
              <Link key={s.id} href={`/dashboard/curriculum/session/${s.id}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-3 py-2 text-sm hover:bg-slate-50">
                <span><span className="font-semibold text-slate-500">{s.number}.</span> {pick(s.titleEn, s.titleAr) || <span className="italic text-slate-400">{L('no title yet', 'لسه مالهاش عنوان')}</span>}</span>
                <span className="flex items-center gap-2 text-xs text-slate-500">
                  {s.openComments > 0 && <span className="inline-flex items-center gap-0.5 text-amber-600"><MessageSquare className="h-3 w-3" />{s.openComments}</span>}
                  {L(`${s.blockCount} item(s)`, s.blockCount === 0 ? 'فاضية' : arCount(s.blockCount, AR_NOUN.item))}{s.durationMin ? ` · ${L(`${s.durationMin} min`, arCount(s.durationMin, AR_NOUN.minute))}` : ''}
                </span>
              </Link>
            ))}
            {can.edit && cur.status === 'DRAFT' && <Button size="sm" variant="outline" className="mt-2 gap-1" onClick={() => addSession.mutate()} disabled={addSession.isPending}><Plus className="h-4 w-4" /> {L('Add session', 'ضيف حصة')}</Button>}
          </CardContent>
        </Card>
      )}

      <SkillsCard data={data} />

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader><DialogTitle>{t('cur.newEdition')}</DialogTitle></DialogHeader>
          {newOpen && <NewEditionDialog data={data} variantId={variant} onDone={(id) => { setNewOpen(false); setSelected(id); refresh() }} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
