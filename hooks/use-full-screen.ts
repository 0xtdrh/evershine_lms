'use client'

/**
 * Full screen for one box (final test 14/12): the browser's own full screen where it exists, else the box covers the page.
 * iPhone has no full screen for a box: without the second way the button did nothing there.
 * `full` = it fills the screen now (either way); `page` = the second way, the box needs FULL_PAGE instead of its own place.
 */
import { useCallback, useEffect, useState } from 'react'

/** Never together with `relative`: that class wins over `fixed` and the box stays in its place. */
export const FULL_PAGE = 'fixed inset-0 z-50 h-dvh w-screen rounded-none'

export function useFullScreen(box: React.RefObject<HTMLElement | null>) {
  const [native, setNative] = useState(false)
  const [page, setPage] = useState(false)
  useEffect(() => {
    const on = () => setNative(!!box.current && document.fullscreenElement === box.current)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [box])
  useEffect(() => {
    if (!page) return
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') setPage(false) }
    const before = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    window.addEventListener('keydown', key)
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', key) }
  }, [page])
  const toggle = useCallback(async () => {
    if (document.fullscreenElement) { await document.exitFullscreen().catch(() => undefined); return }
    if (page) { setPage(false); return }
    try { if (!box.current?.requestFullscreen) throw new Error('none'); await box.current.requestFullscreen() } catch { setPage(true) }
  }, [box, page])
  return { full: native || page, page, toggle }
}
