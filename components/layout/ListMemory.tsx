'use client'

/**
 * S362 (screens, owner 5/12): «back» returns to the same list with the same filters and the same scroll place.
 * - remembers each list's last address (with its filters) and scroll place, for this tab (sessionStorage);
 * - a link back to a list from a page inside it («← Students» on a student's page, the breadcrumb) opens the remembered
 *   address instead of the bare list;
 * - arriving at a remembered address (that link, or the browser's back button) scrolls back to where the person was.
 * The window scrolls on most screens; #tn-main-scroll (the dashboard frame) only when it has its own scroll.
 */
import { useEffect } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { isBackToList, rememberedList } from '@/lib/ui/list-memory'

const MEM = 'tn_list_memory'
const SCROLL = 'tn_list_scroll'
const read = (k: string): Record<string, string> => { try { return JSON.parse(sessionStorage.getItem(k) || '{}') } catch { return {} } }
const write = (k: string, v: Record<string, string>) => { try { sessionStorage.setItem(k, JSON.stringify(v)) } catch { /* full / private */ } }
const here = () => `${window.location.pathname}${window.location.search}`
/** what scrolls: the frame when it has its own scroll, else the window (the frame grows with the page on most screens) */
const box = (): HTMLElement | null => {
  const m = document.getElementById('tn-main-scroll')
  if (m && m.scrollHeight > m.clientHeight + 1) return m
  return (document.scrollingElement as HTMLElement | null) ?? document.documentElement
}

/** scroll back to `want` once the address is `url` and the list is long enough (read `want` BEFORE moving: arriving scrolls to the top) */
function restoreScroll(url: string, want: number) {
  if (!want) return
  let tries = 0
  const tick = () => {
    const el = box()
    if (!el) return
    if (here() === url && (el.scrollHeight >= want + el.clientHeight || tries > 40)) { el.scrollTop = want; return }
    if (tries > 60) return
    tries++
    window.setTimeout(tick, 100) // still moving / the list is still loading
  }
  window.setTimeout(tick, 50)
}

export function ListMemory() {
  const pathname = usePathname()
  const router = useRouter()

  // remember the list's address (filters change the link without a navigation → look again now and then)
  useEffect(() => {
    let last = ''
    const note = () => {
      const url = here()
      if (url === last) return
      last = url
      const m = read(MEM)
      m[window.location.pathname] = url
      write(MEM, m)
    }
    note()
    const id = window.setInterval(note, 1000)
    return () => window.clearInterval(id)
  }, [pathname])

  // remember the scroll place of this address
  useEffect(() => {
    let t = 0
    const onScroll = () => {
      window.clearTimeout(t)
      t = window.setTimeout(() => { const el = box(); if (!el) return; const s = read(SCROLL); s[here()] = String(Math.round(el.scrollTop)); write(SCROLL, s) }, 150)
    }
    const m = document.getElementById('tn-main-scroll')
    window.addEventListener('scroll', onScroll, { passive: true })
    m?.addEventListener('scroll', onScroll, { passive: true })
    return () => { window.removeEventListener('scroll', onScroll); m?.removeEventListener('scroll', onScroll); window.clearTimeout(t) }
  }, [pathname])

  // «back to the list» links open the remembered address; the browser's back button restores the place too
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return
      const a = (e.target as HTMLElement | null)?.closest?.('a')
      const href = a?.getAttribute('href')
      if (!a || !href || a.target === '_blank' || !isBackToList(href, window.location.pathname)) return
      const to = rememberedList(href, read(MEM))
      if (!to) return
      e.preventDefault()
      e.stopPropagation()
      const want = Number(read(SCROLL)[to] || 0)
      router.push(to, { scroll: false })
      restoreScroll(to, want)
    }
    const onPop = () => { const url = here(); restoreScroll(url, Number(read(SCROLL)[url] || 0)) }
    document.addEventListener('click', onClick, true)
    window.addEventListener('popstate', onPop)
    return () => { document.removeEventListener('click', onClick, true); window.removeEventListener('popstate', onPop) }
  }, [router])

  return null
}
