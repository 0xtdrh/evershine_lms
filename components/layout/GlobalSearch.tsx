'use client'

/**
 * S323 (screens batch 2, owner 4/12): «search everything» — the 🔍 in the header or Ctrl+K. Type a student's name, a mobile,
 * an invoice / receipt number, a group or a screen name (Arabic or English) and open it at once. Screens come from the
 * person's own menu; the rest from GET /api/search (permissions + places on the server). Arrows + Enter work.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { FileText, Handshake, LayoutGrid, Loader2, PackageOpen, PartyPopper, Receipt, Search, User, Users, UsersRound, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { useDebouncedValue } from '@/hooks/use-debounced-value'
import { L } from '@/lib/i18n/client'
import { NAV_AR, navLabel } from '@/lib/i18n/nav'
import { LEGACY_ITEMS, matchesSearch } from '@/lib/navigation/sections'
import type { SideItem } from './SidebarNav'

type Hit = { kind: 'screen' | 'student' | 'parent' | 'group' | 'invoice' | 'receipt' | 'partner' | 'statement' | 'event' | 'kit' | 'teacher' | 'customer' | 'certificate' | 'complaint' | 'task' | 'course'; id: string; title: string; sub?: string; href: string }

const KIND: Record<Hit['kind'], { icon: React.ComponentType<{ className?: string }>; en: string; ar: string }> = {
  screen: { icon: LayoutGrid, en: 'Screens', ar: 'الشاشات' },
  student: { icon: User, en: 'Students', ar: 'الطلاب' },
  parent: { icon: Users, en: 'Parents', ar: 'أولياء الأمور' },
  group: { icon: UsersRound, en: 'Groups', ar: 'الجروبات' },
  invoice: { icon: FileText, en: 'Invoices', ar: 'الفواتير' },
  receipt: { icon: Receipt, en: 'Receipts', ar: 'الإيصالات' },
  partner: { icon: Handshake, en: 'Partners', ar: 'الشركاء' },
  statement: { icon: FileText, en: 'Partner statements', ar: 'كشوف الشركاء' },
  event: { icon: PartyPopper, en: 'Events', ar: 'الفعاليات' },
  teacher: { icon: User, en: 'Instructors', ar: 'المدربين' },
  customer: { icon: Users, en: 'Customers', ar: 'العملاء' },
  certificate: { icon: FileText, en: 'Certificates', ar: 'الشهادات' },
  complaint: { icon: FileText, en: 'Complaints', ar: 'الشكاوى' },
  task: { icon: LayoutGrid, en: 'My tasks', ar: 'مهامي' },
  course: { icon: LayoutGrid, en: 'Courses', ar: 'الكورسات' },
  kit: { icon: PackageOpen, en: 'Kits & tools', ar: 'الكيتات والأدوات' },
}

export function GlobalSearch({ items, locale }: { items: SideItem[]; locale: string }) {
  const router = useRouter()
  const ar = locale === 'ar'
  const [open, setOpen] = useState(false)
  const [q, setQ] = useState('')
  const [sel, setSel] = useState(0)
  const input = useRef<HTMLInputElement>(null)
  const term = useDebouncedValue(q.trim(), 250)

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(true) }
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 30); else { setQ(''); setSel(0) } }, [open])

  const screens: Hit[] = useMemo(() => {
    if (q.trim().length < 2) return []
    const seen = new Set<string>()
    return items
      .filter((i) => !LEGACY_ITEMS.has(i.name) && matchesSearch(q, i.name, NAV_AR[i.name] ?? ''))
      .filter((i) => (seen.has(i.href) ? false : (seen.add(i.href), true)))
      .slice(0, 5)
      .map((i) => ({ kind: 'screen' as const, id: i.name, title: navLabel(i.name, locale), href: i.href }))
  }, [q, items, locale])

  const remote = useQuery({
    queryKey: ['global-search', term],
    queryFn: () => fetchApi<Hit[]>(`/api/search?q=${encodeURIComponent(term)}`),
    enabled: open && term.length >= 2,
    staleTime: 30_000,
  })
  const hits = [...screens, ...(term.length >= 2 ? remote.data ?? [] : [])]
  useEffect(() => { setSel(0) }, [q])

  const go = (h: Hit) => { setOpen(false); router.push(h.href) }
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(s + 1, hits.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)) }
    if (e.key === 'Enter' && hits[sel]) { e.preventDefault(); go(hits[sel]) }
  }

  let lastKind = ''
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} data-testid="global-search-open" aria-label={L('Search', 'بحث')}
        className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2 text-sm text-gray-500 hover:bg-gray-100 lg:min-w-[200px] lg:px-3">
        <Search className="h-4 w-4" />
        <span className="hidden lg:inline">{L('Search…', 'بحث…')}</span>
        <kbd className="ms-auto hidden rounded border border-gray-200 bg-white px-1.5 text-[10px] text-gray-500 lg:inline">Ctrl K</kbd>
      </button>
      {open && (
        <div className="fixed inset-0 z-[80] flex items-start justify-center bg-slate-900/40 p-3 pt-[10vh] backdrop-blur-sm" onMouseDown={() => setOpen(false)}>
          <div className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl" onMouseDown={(e) => e.stopPropagation()} data-testid="global-search">
            <div className="flex items-center gap-2 border-b border-gray-100 px-4">
              <Search className="h-4 w-4 shrink-0 text-gray-400" />
              <input ref={input} autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} data-testid="global-search-input"
                placeholder={L('Name, mobile, invoice number, group or screen…', 'اسم، موبايل، رقم فاتورة، جروب أو شاشة…')}
                className="h-12 min-w-0 flex-1 bg-transparent text-sm outline-none" />
              {remote.isFetching && <Loader2 className="h-4 w-4 animate-spin text-gray-400" />}
              <button type="button" onClick={() => setOpen(false)} className="rounded p-1 text-gray-400 hover:bg-gray-100" aria-label={L('Close', 'اقفل')}><X className="h-4 w-4" /></button>
            </div>
            <div className="max-h-[60vh] overflow-y-auto p-2">
              {q.trim().length < 2 ? (
                <p className="px-3 py-6 text-center text-xs text-gray-400">{L('Type 2 letters or more. Ctrl+K opens this from anywhere.', 'اكتب حرفين أو أكتر. Ctrl+K بيفتح البحث من أي مكان.')}</p>
              ) : !hits.length && !remote.isFetching ? (
                <p className="px-3 py-6 text-center text-sm text-gray-500">{L('Nothing found', 'مفيش نتايج')}</p>
              ) : hits.map((h, i) => {
                const k = KIND[h.kind]
                const head = h.kind !== lastKind
                lastKind = h.kind
                return (
                  <div key={`${h.kind}-${h.id}`}>
                    {head && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-widest text-gray-400">{ar ? k.ar : k.en}</p>}
                    <button type="button" onClick={() => go(h)} onMouseEnter={() => setSel(i)} data-hit={h.kind}
                      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-start ${i === sel ? 'bg-blue-50' : 'hover:bg-gray-50'}`}>
                      <k.icon className={`h-4 w-4 shrink-0 ${i === sel ? 'text-blue-600' : 'text-gray-400'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm text-gray-800" dir="auto">{h.title}</span>
                        {h.sub && <span className="block truncate text-xs text-gray-500" dir="auto">{h.sub}</span>}
                      </span>
                    </button>
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
