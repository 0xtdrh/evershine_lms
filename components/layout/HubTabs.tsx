'use client'

/**
 * The pages of the current menu section as tabs on top of the page (screens batch 2, owner 4/12): at most 8 tabs, the
 * rest under «More» (the open page always shows). Look-alike pages (MERGES in lib/navigation/sections.ts) are ONE tab;
 * when one of them is open, its sister pages show as a small switch under the tabs. Only the pages the person may open.
 */

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown } from 'lucide-react'
import { navLabel } from '@/lib/i18n/nav'
import { showTab } from '@/lib/ui/show-tab'
import { buildHubs, splitTabs, type HubKey } from '@/lib/navigation/sections'
import type { SideItem } from './SidebarNav'

export function HubTabs({ items, role, locale, isActive, order }: { items: SideItem[]; role: string; locale: string; isActive: (href: string, match?: string[]) => boolean; order?: HubKey[] }) {
  const [opened, setOpened] = useState<string | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const read = () => { try { setOpened(sessionStorage.getItem('tn_hub')) } catch { /* private window */ } }
    read()
    window.addEventListener('tn-hub', read)
    return () => window.removeEventListener('tn-hub', read)
  }, [])
  useEffect(() => {
    if (!moreOpen) return
    const close = (e: MouseEvent) => { if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [moreOpen])
  // phase 2 (28/11): parents and students move with the bottom bar / «المزيد» — never hub tabs, whatever the menu size
  if (role === 'PARENT' || role === 'GUARDIAN' || role === 'STUDENT') return null
  const hubs = buildHubs(items, role, order)
  if (new Set(hubs.flatMap((h) => h.items.map((i) => i.name))).size <= 11) return null // the small portal menu has no tabs
  // the most specific match wins (e.g. /dashboard/accountant/fees is "Fee Collection", not "Accounting Hub"); a link in two
  // sections (My Calendar / Groups Schedule) keeps the tabs of the section the person opened from the sidebar
  let best: { hub: (typeof hubs)[number]; page: SideItem; lead: SideItem; len: number } | null = null
  for (const hub of hubs) for (const lead of hub.items) for (const page of hub.members[lead.name] ?? [lead]) {
    if (!isActive(page.href, page.match)) continue
    const better = !best || page.href.length > best.len || (page.href.length === best.len && hub.key === opened)
    if (better) best = { hub, page, lead, len: page.href.length }
  }
  if (!best) return null
  const sisters = best.hub.members[best.lead.name] ?? []
  if (best.hub.items.length < 2 && sisters.length < 2) return null
  const { shown, more } = splitTabs(best.hub.items, best.lead)
  const tabCls = (on: boolean) => `-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm ${on ? 'tn-tab-on border-blue-600 font-semibold text-blue-700' : 'border-transparent text-gray-500 hover:border-gray-300 hover:text-gray-800'}`
  const ar = locale === 'ar'
  return (
    <div className="-mt-1 mb-4 print:hidden" data-testid="hub-tabs" data-hub-tabs={best.hub.key}>
      {best.hub.items.length > 1 && (
        <nav className="flex items-end gap-1 border-b border-gray-200">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {shown.map((i) => <Link key={i.name} ref={i === best!.lead ? showTab : undefined} href={i.href} data-tab={i.name} className={tabCls(i === best!.lead)}>{navLabel(i.name, locale)}</Link>)}
          </div>
          {more.length > 0 && (
            <div className="relative shrink-0" ref={moreRef}>
              <button type="button" onClick={() => setMoreOpen(!moreOpen)} aria-expanded={moreOpen} data-testid="hub-more"
                className="-mb-px flex items-center gap-1 whitespace-nowrap border-b-2 border-transparent px-3 py-2 text-sm text-gray-500 hover:text-gray-800">
                {ar ? 'المزيد' : 'More'} <span className="rounded-full bg-gray-100 px-1.5 text-[10px] font-semibold">{more.length}</span><ChevronDown className="h-3.5 w-3.5" />
              </button>
              {moreOpen && (
                <div className="absolute end-0 top-full z-40 mt-1 max-h-80 w-56 overflow-y-auto rounded-xl border border-gray-200 bg-white p-1 shadow-lg">
                  {more.map((i) => (
                    <Link key={i.name} href={i.href} onClick={() => setMoreOpen(false)} data-more={i.name} className="block rounded-lg px-3 py-2 text-sm text-gray-700 hover:bg-gray-50">
                      {navLabel(i.name, locale)}
                    </Link>
                  ))}
                </div>
              )}
            </div>
          )}
        </nav>
      )}
      {sisters.length > 1 && (
        <div className="mt-2 inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1" data-testid="hub-sisters">
          {sisters.map((i) => {
            const on = i === best!.page
            return (
              <Link key={i.name} href={i.href} data-sister={i.name}
                className={`rounded-lg px-3 py-1.5 text-xs ${on ? 'bg-white font-semibold text-blue-700 shadow-sm' : 'text-gray-600 hover:text-gray-900'}`}>
                {navLabel(i.name, locale)}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
