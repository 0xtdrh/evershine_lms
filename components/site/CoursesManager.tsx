'use client'

/**
 * The website's courses list: the order on the website and in the family account, which course inside a track is sold alone, and
 * the company defaults of the page sections. What is WRITTEN on a course page has one editor: /dashboard/courses (owner 13/12).
 */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Pencil } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { SECTION_LABEL, SITE_SECTION_KEYS, type SectionKey } from '@/lib/site/courses'

interface Listing { slug: string; show: boolean; soldAlone: boolean; sortOrder: number }
interface Row { refType: 'TRACK' | 'COURSE'; refId: string; name: string; trackId: string | null; trackName: string | null; inTrack: boolean; listing: Listing | null }

const arrow = 'inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100 disabled:opacity-30'

export function CoursesManager({ canEdit }: { canEdit: boolean }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['website-courses'], queryFn: () => fetchApi<{ items: Row[]; settings: { sections: Record<SectionKey, boolean> } }>('/api/website/courses') })
  const [busy, setBusy] = useState(false)

  const put = async (body: object) => {
    setBusy(true)
    try {
      await fetchApi('/api/website/courses', { method: 'PUT', body: JSON.stringify(body) })
      await Promise.all([qc.invalidateQueries({ queryKey: ['website-courses'] }), qc.invalidateQueries({ queryKey: ['courses-hub'] })])
      notify.success(L('Saved', 'اتحفظ'))
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }

  if (isLoading || !data) return <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const defaults = data.settings.sections
  const shown = data.items.filter((r) => r.listing?.show).sort((a, b) => a.listing!.sortOrder - b.listing!.sortOrder)
  const hidden = data.items.filter((r) => !r.listing?.show)
  const keyOf = (r: Row) => `${r.refType}:${r.refId}`
  const move = (i: number, by: -1 | 1) => { const next = [...shown]; [next[i], next[i + by]] = [next[i + by], next[i]]; void put({ order: next.map(({ refType, refId }) => ({ refType, refId })) }) }

  const row = (r: Row, i: number | null) => (
    <li key={keyOf(r)} className="flex flex-wrap items-center gap-2 py-2">
      <span className="min-w-0 flex-1 basis-48">
        <b className="text-slate-900">{r.name}</b>{r.trackName && <span className="text-xs text-slate-500"> · {r.trackName}</span>}
        {i != null && <span className="block truncate text-xs text-slate-500" dir="ltr">/courses/{r.listing!.slug}</span>}
      </span>
      {i != null && r.inTrack && <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5" disabled={!canEdit || busy} checked={r.listing!.soldAlone} onChange={(e) => void put({ soldAlone: { refType: r.refType, refId: r.refId, on: e.target.checked } })} />{L('Sold alone', 'بيتباع لوحده')}</label>}
      {i != null && canEdit && <span className="flex">
        <button type="button" className={arrow} disabled={busy || i === 0} onClick={() => move(i, -1)} aria-label={L(`Move ${r.name} up`, `ارفع ${r.name}`)}><ArrowUp className="h-4 w-4" aria-hidden /></button>
        <button type="button" className={arrow} disabled={busy || i === shown.length - 1} onClick={() => move(i, 1)} aria-label={L(`Move ${r.name} down`, `نزّل ${r.name}`)}><ArrowDown className="h-4 w-4" aria-hidden /></button>
      </span>}
      {canEdit && <Link href={`/dashboard/courses?c=${encodeURIComponent(r.trackId ? `TRACK:${r.trackId}` : keyOf(r))}&tab=display`} className="inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700 hover:bg-slate-50"><Pencil className="h-4 w-4" aria-hidden />{i != null ? L('Edit the page', 'عدّل الصفحة') : L('Prepare and publish', 'جهّزها وانشرها')}</Link>}
    </li>
  )

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Shown now, in this order', 'الظاهر دلوقتي بالترتيب ده')}</h2>
        {shown.length ? <ul className="divide-y divide-slate-100">{shown.map(row)}</ul> : <p className="py-3 text-sm text-slate-500">{L('No course is published yet.', 'لسه مفيش كورس منشور.')}</p>}
      </section>
      {hidden.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-4"><h2 className="font-bold text-slate-900">{L('Not shown', 'مش ظاهر')}</h2><ul className="divide-y divide-slate-100">{hidden.map((r) => row(r, null))}</ul></section>}
      <details className="rounded-2xl border border-slate-200 bg-white p-4">
        <summary className="min-h-6 cursor-pointer font-bold text-slate-900">{L('Sections of every course page', 'أقسام كل صفحات الكورسات')}</summary>
        <p className="mt-2 text-sm text-slate-600">{L('Each course can change them on its own page. Prices, group times and the instructor never show on the website.', 'كل كورس يقدر يغيّرها من صفحته. السعر ومواعيد الجروبات والمدرب مابيظهروش في الموقع.')}</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {SITE_SECTION_KEYS.map((k) => (
            <label key={k} className="flex min-h-11 items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" className="h-5 w-5" disabled={!canEdit || busy} checked={defaults[k]} onChange={(e) => void put({ settings: { sections: { ...defaults, [k]: e.target.checked } } })} />{ar ? SECTION_LABEL[k].ar : SECTION_LABEL[k].en}
            </label>
          ))}
        </div>
      </details>
    </div>
  )
}
