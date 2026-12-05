'use client'

/**
 * S354 (screens, owner 5/12): saved views inside every FilterBar. Chips = this list's saved filters (tap = open it,
 * ✕ = delete); «Save this filter» when a filter is on; «Copy link» to share it with a colleague (the link carries the
 * filters). Kept per person on the server (/api/me/saved-views) so they follow them to any device.
 */
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bookmark, BookmarkPlus, Link2, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { FILTERS_EVENT } from '@/hooks/use-url-filters'
import { viewsOf, type SavedView } from '@/lib/ui/saved-views'

const KEY = ['saved-views']
const newId = () => Math.random().toString(36).slice(2, 10)

export function SavedViews({ anyOn }: { anyOn: boolean }) {
  const qc = useQueryClient()
  const [path, setPath] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const [naming, setNaming] = useState(false)
  const [name, setName] = useState('')
  // the link's filters change without a navigation (history.replaceState) → look again on every render tick
  useEffect(() => {
    const look = () => { setPath(window.location.pathname); setQuery(window.location.search) }
    look()
    const id = window.setInterval(look, 700)
    return () => window.clearInterval(id)
  }, [])
  const { data } = useQuery({ queryKey: KEY, queryFn: () => fetchApi<{ views: SavedView[] }>('/api/me/saved-views'), staleTime: 5 * 60_000 })
  if (!path) return null
  const all = data?.views ?? []
  const mine = viewsOf(all, path)

  const save = async (views: SavedView[]) => {
    const res = await fetchApi<{ views: SavedView[] }>('/api/me/saved-views', { method: 'PUT', body: JSON.stringify({ views }) })
    qc.setQueryData(KEY, res)
  }
  const open = (v: SavedView) => {
    window.history.replaceState(window.history.state, '', `${v.path}${v.query}`)
    setQuery(v.query)
    window.dispatchEvent(new Event(FILTERS_EVENT))
  }
  const add = async () => {
    const n = name.trim()
    if (!n) return
    try { await save([...all, { id: newId(), name: n, path, query }]); notify.success(L('Saved', 'اتحفظ')); setNaming(false); setName('') }
    catch (e) { notify.error(e instanceof Error ? e.message : 'Failed') }
  }
  const remove = async (v: SavedView) => { try { await save(all.filter((x) => x.id !== v.id)) } catch { /* ignore */ } }
  const copy = async () => {
    try { await navigator.clipboard.writeText(window.location.href); notify.success(L('Link copied — send it to a colleague', 'اللينك اتنسخ — ابعته لزميلك')) }
    catch { notify.error(L('Could not copy', 'مقدرتش أنسخ')) }
  }
  const saved = mine.some((v) => v.query === query)
  if (!mine.length && !anyOn) return null

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="saved-views">
      {mine.map((v) => (
        <span key={v.id} className={`inline-flex h-8 items-center gap-1 rounded-full border ps-2.5 pe-1 text-xs ${v.query === query ? 'border-amber-400 bg-amber-50 text-amber-800' : 'border-slate-200 bg-white text-slate-600'}`}>
          <button type="button" onClick={() => open(v)} className="inline-flex items-center gap-1 font-medium"><Bookmark className="h-3.5 w-3.5" />{v.name}</button>
          <button type="button" onClick={() => remove(v)} aria-label={L('Delete view', 'امسح')} className="rounded-full p-0.5 text-slate-400 hover:bg-slate-100 hover:text-red-600"><X className="h-3 w-3" /></button>
        </span>
      ))}
      {anyOn && !saved && !naming && (
        <button type="button" onClick={() => setNaming(true)} className="inline-flex h-8 items-center gap-1 rounded-full border border-dashed border-amber-300 px-2.5 text-xs font-medium text-amber-700 hover:bg-amber-50">
          <BookmarkPlus className="h-3.5 w-3.5" />{L('Save this filter', 'احفظ الفلتر ده')}
        </button>
      )}
      {naming && (
        <form onSubmit={(e) => { e.preventDefault(); add() }} className="inline-flex items-center gap-1">
          <input autoFocus value={name} onChange={(e) => setName(e.target.value)} maxLength={40} dir="auto"
            placeholder={L('Name, e.g. late — Kawthar', 'اسمه، مثلاً متأخرين الكوثر')}
            className="h-8 w-44 rounded-full border border-amber-300 px-3 text-xs outline-none focus:ring-2 focus:ring-amber-100" />
          <button type="submit" className="h-8 rounded-full bg-amber-500 px-3 text-xs font-semibold text-white">{L('Save', 'احفظ')}</button>
          <button type="button" onClick={() => setNaming(false)} aria-label={L('Cancel', 'إلغاء')} className="rounded-full p-1 text-slate-400"><X className="h-3.5 w-3.5" /></button>
        </form>
      )}
      {anyOn && (
        <button type="button" onClick={copy} className="inline-flex h-8 items-center gap-1 rounded-full px-2 text-xs text-slate-500 hover:text-indigo-700">
          <Link2 className="h-3.5 w-3.5" />{L('Copy link', 'انسخ اللينك')}
        </button>
      )}
    </div>
  )
}
