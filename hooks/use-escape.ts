'use client'

/** S883 (owner 13/12): Esc closes a hand-made window (the shared Dialog does it by itself). Nothing happens while another window is on top. */
import { useEffect, useRef } from 'react'

export function useEscape(onClose: () => void, active = true) {
  const close = useRef(onClose)
  useEffect(() => { close.current = onClose })
  useEffect(() => {
    if (!active) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close.current() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [active])
}
