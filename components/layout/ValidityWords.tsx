'use client'

/**
 * S2553 (25/12): a wrong box («more than what is left», «required») was explained by the browser in the phone's own language —
 * English words inside the Arabic system. The same bubble now speaks the system's language, everywhere.
 * Our words are taken off again before the next try, so a corrected box is never blocked.
 */
import { useEffect } from 'react'
import { L } from '@/lib/i18n/client'
import { validityWords } from '@/lib/ui/validity-words'

type Box = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
const isBox = (t: EventTarget | null): t is Box => t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement

export function ValidityWords() {
  useEffect(() => {
    const ours = new Set<Box>()
    const clearAll = () => { ours.forEach((el) => el.setCustomValidity('')); ours.clear() }
    const onInvalid = (e: Event) => {
      const el = e.target
      if (!isBox(el) || el.validity.customError) return
      const w = validityWords(el.validity, el as { min?: string; max?: string; minLength?: number; type?: string })
      if (!w) return
      el.setCustomValidity(L(w.en, w.ar))
      ours.add(el)
    }
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter') clearAll() }
    document.addEventListener('invalid', onInvalid, true)
    document.addEventListener('input', clearAll, true)
    document.addEventListener('change', clearAll, true)
    document.addEventListener('click', clearAll, true)
    document.addEventListener('keydown', onKey, true)
    return () => {
      document.removeEventListener('invalid', onInvalid, true)
      document.removeEventListener('input', clearAll, true)
      document.removeEventListener('change', clearAll, true)
      document.removeEventListener('click', clearAll, true)
      document.removeEventListener('keydown', onKey, true)
    }
  }, [])
  return null
}
