'use client'

/**
 * S102 (owner 29/11): how this lesson is shown to students — one under the other / one at a time / pages (a few items
 * together, then the next page) — and whether the next step waits until this one is done. A setting (works on a
 * published version too). PUT /api/curriculum/sessions/[id]/display.
 * Pages (owner 29/11 «معقد» → «خليني أختار عند كل صفحة إيه اللي فيها»): a card per page lists its parts; «add to this
 * page» picks from the parts that are on no page yet; ready-made splits fill everything at once. Saved as { blockId: n }.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { blockTypeLabel } from '@/components/curriculum/BlockForm'
import type { BlockType } from '@/lib/curriculum/blocks'
import type { DisplayMode, SessionDisplay } from '@/lib/lms/display'
import { LayoutList, Loader2, Plus, Trash2, X } from 'lucide-react'

type Block = { id: string; type: string; titleEn?: string | null; titleAr?: string | null; data?: unknown }

const clean = (v: unknown) => String(v ?? '').replace(/<[^>]+>/g, ' ').replace(/[#*_>`]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 45)
const host = (u: unknown) => { try { return new URL(String(u)).hostname.replace(/^www\./, '') } catch { return '' } }
const fileName = (d: Record<string, unknown>) => (d.media as { originalName?: string } | undefined)?.originalName ?? ''

/** a few words from the part itself when it has no title (owner 29/11: «إيه هو فيديو والنص؟») */
function hintOf(b: Block, ar: boolean): string {
  const d = (b.data ?? {}) as Record<string, unknown>
  switch (b.type) {
    case 'TEXT': return clean(ar ? d.textAr || d.textEn : d.textEn || d.textAr)
    case 'VIDEO': return (d.protected as { name?: string } | undefined)?.name || fileName(d) || host(d.url)
    case 'CODE': return clean(String(d.code ?? '').split('\n')[0])
    case 'IMAGE': return clean(ar ? d.captionAr || d.captionEn : d.captionEn || d.captionAr) || fileName(d)
    case 'FILE': case 'H5P': return fileName(d)
    case 'HTML': return String(d.name ?? '')
    case 'LINK': case 'EMBED': return host(d.url)
    default: return ''
  }
}

/** explain → practise → homework → test: used by the «by kind» split */
const phaseOf = (t: string) => (t === 'QUIZ' ? 3 : t === 'ASSIGNMENT' ? 2 : ['H5P', 'HTML', 'TOOL', 'CODE'].includes(t) ? 1 : 0)

export function SessionDisplayCard({ sessionId, display, blocks, canEdit, onSaved }: {
  sessionId: string; display: SessionDisplay | null; blocks: Block[]; canEdit: boolean; onSaved: () => void
}) {
  const { pick } = useI18n()
  const ar = pick('en', 'ar') === 'ar'
  const [mode, setMode] = useState<DisplayMode | 'AGE'>(display?.mode ?? 'AGE')
  const [stepGate, setStepGate] = useState(!!display?.stepGate)
  /** block id → page number (1…); a part on no page shows on the last page */
  const [pages, setPages] = useState<Record<string, number>>(() => display?.pages && Object.keys(display.pages).length ? display.pages : {})
  const [count, setCount] = useState(() => Math.max(1, ...Object.values(display?.pages ?? {})))
  const [adding, setAdding] = useState<number | null>(null)

  const save = useMutation({
    mutationFn: () => fetchApi(`/api/curriculum/sessions/${sessionId}/display`, { method: 'PUT', body: JSON.stringify({ display: mode === 'AGE' ? null : { mode, stepGate, pages: mode === 'PAGES' ? pages : {} } }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })

  const preset = (k: 'ONE' | 'TWO' | 'THREE' | 'KIND') => {
    const out: Record<string, number> = {}
    let p = 1
    blocks.forEach((b, i) => {
      if (i > 0 && (k === 'ONE' || (k === 'TWO' && i % 2 === 0) || (k === 'THREE' && i % 3 === 0) || (k === 'KIND' && phaseOf(b.type) !== phaseOf(blocks[i - 1].type)))) p++
      out[b.id] = p
    })
    setPages(out); setCount(p); setAdding(null)
  }
  const put = (id: string, n: number | null) => setPages((s) => { const o = { ...s }; if (n == null) delete o[id]; else o[id] = n; return o })
  const removePage = (n: number) => {
    setPages((s) => Object.fromEntries(Object.entries(s).filter(([, p]) => p !== n).map(([id, p]) => [id, p > n ? p - 1 : p])))
    setCount((c) => Math.max(1, c - 1)); setAdding(null)
  }
  const name = (b: Block) => { const t = pick(b.titleEn ?? '', b.titleAr ?? '') || hintOf(b, ar); const k = blockTypeLabel(b.type as BlockType); return t ? `${k}: ${t}` : k }
  const loose = blocks.filter((b) => !pages[b.id])

  const opts: [DisplayMode | 'AGE', string, string][] = [['AGE', 'By age (young: one at a time)', 'حسب السن (الصغيرين: خطوة خطوة)'], ['SCROLL', 'One under the other', 'تحت بعض'], ['STEPS', 'One at a time', 'خطوة خطوة'], ['PAGES', 'Pages', 'صفحات']]
  const chip = 'min-h-9 rounded-full border px-3 text-xs'
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><LayoutList className="h-4 w-4 text-indigo-600" /> {L('How students see this lesson', 'الطالب بيشوف الدرس ده إزاي')}</CardTitle>
        <CardDescription>{L('The instructor may change it for a group unless it is locked (Permissions page per instructor, or on the group).', 'المدرب يقدر يغيّرها لجروبه إلا لو مقفولة (صفحة الصلاحيات لكل مدرب، أو من الجروب).')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-1">
          {opts.map(([m, en, arT]) => <button key={m} type="button" disabled={!canEdit} onClick={() => setMode(m)} className={`${chip} ${mode === m ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200'}`}>{L(en, arT)}</button>)}
        </div>
        {mode !== 'AGE' && mode !== 'SCROLL' && <label className="flex items-center gap-2 text-xs"><input type="checkbox" disabled={!canEdit} checked={stepGate} onChange={(e) => setStepGate(e.target.checked)} /> {L('«Next» waits until the student ticks what is on the screen', '«التالي» يستنى لحد ما الطالب يعلّم اللي على الشاشة')}</label>}
        {mode === 'PAGES' && (
          <div className="space-y-2 rounded-lg bg-slate-50 p-2">
            {canEdit && <>
              <p className="text-xs text-slate-600">{L('Fill it at once:', 'وزّع الكل مرة واحدة:')}</p>
              <div className="flex flex-wrap gap-1">
                {([['KIND', 'Explain → practise → homework → test', 'شرح ← تطبيق ← واجب ← اختبار'], ['ONE', 'Each part alone', 'كل جزء لوحده'], ['TWO', '2 together', 'كل 2 مع بعض'], ['THREE', '3 together', 'كل 3 مع بعض']] as const).map(([k, en, arT]) => (
                  <button key={k} type="button" onClick={() => preset(k)} className={`${chip} border-slate-200 bg-white`}>{L(en, arT)}</button>
                ))}
              </div>
              <p className="text-xs text-slate-500">{L('…or choose what goes on each page:', '…أو اختار بنفسك إيه اللي في كل صفحة:')}</p>
            </>}
            {Array.from({ length: count }, (_, k) => k + 1).map((n) => {
              const here = blocks.filter((b) => pages[b.id] === n)
              return (
                <div key={n} className="rounded-lg border border-indigo-100 bg-white p-2">
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-xs font-semibold text-indigo-700">{L(`Page ${n}`, `صفحة ${n}`)}</span>
                    {canEdit && count > 1 && <button type="button" onClick={() => removePage(n)} aria-label={L('Remove this page', 'شيل الصفحة دي')} className="flex h-8 w-8 items-center justify-center rounded-full text-slate-400 hover:bg-slate-50"><Trash2 className="h-4 w-4" /></button>}
                  </div>
                  {!here.length && <p className="text-xs text-slate-400">{L('Empty — add parts to it.', 'فاضية — ضيف لها أجزاء.')}</p>}
                  <div className="space-y-1">
                    {here.map((b) => (
                      <div key={b.id} className="flex items-center gap-1 rounded-md border border-slate-200 px-2 py-1.5 text-xs">
                        <span className="min-w-0 flex-1 truncate" title={name(b)}>{name(b)}</span>
                        {canEdit && <button type="button" onClick={() => put(b.id, null)} aria-label={L('Take off this page', 'شيله من الصفحة')} className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-slate-400 hover:bg-slate-50"><X className="h-3.5 w-3.5" /></button>}
                      </div>
                    ))}
                  </div>
                  {canEdit && loose.length > 0 && (adding === n ? (
                    <div className="mt-2 space-y-1 rounded-md bg-indigo-50 p-1.5">
                      <p className="text-[11px] text-indigo-800">{L('Tap a part to put it here:', 'دوس على الجزء علشان يتحط هنا:')}</p>
                      {loose.map((b) => (
                        <button key={b.id} type="button" onClick={() => put(b.id, n)} className="flex min-h-9 w-full items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 text-start text-xs">
                          <Plus className="h-3.5 w-3.5 shrink-0 text-indigo-600" /> <span className="min-w-0 truncate">{name(b)}</span>
                        </button>
                      ))}
                      <button type="button" onClick={() => setAdding(null)} className="w-full py-1 text-[11px] text-slate-500">{L('Done', 'تمام')}</button>
                    </div>
                  ) : (
                    <button type="button" onClick={() => setAdding(n)} className="mt-1 flex min-h-9 w-full items-center justify-center gap-1 rounded-md border border-dashed border-indigo-300 text-xs text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Add parts to this page', 'ضيف أجزاء للصفحة دي')}</button>
                  ))}
                </div>
              )
            })}
            {canEdit && <button type="button" onClick={() => { setCount(count + 1); setAdding(count + 1) }} className="flex min-h-10 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-slate-300 bg-white text-xs text-slate-600"><Plus className="h-4 w-4" /> {L('New page', 'صفحة جديدة')}</button>}
            {loose.length > 0 && <p className="text-[11px] text-amber-700">{L(`${loose.length} part(s) on no page — they show on the last page.`, `${arCount(loose.length, AR_NOUN.part)} مش في أي صفحة — هيظهروا في آخر صفحة.`)}</p>}
            <p className="text-[11px] text-slate-500">{L('Inside a page the parts keep the lesson order.', 'جوه الصفحة الأجزاء بتظهر بترتيب الدرس.')}</p>
          </div>
        )}
        {canEdit && <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>}
      </CardContent>
    </Card>
  )
}
