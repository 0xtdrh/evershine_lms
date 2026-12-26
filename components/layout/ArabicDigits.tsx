'use client'

/**
 * S2530 (night tests 25/12): an Arabic phone keyboard types ٠١٠…, and a field made for numbers refused it in silence (the family
 * mobile kept «دوّر» / «التالي» grey with no reason). Every number field of the system now turns ٠-٩ into 0-9 while typing.
 * Fields for words (names, messages) are never touched.
 */
import { useEffect } from 'react'
import { hasArabicDigits, isNumberField, numberText } from '@/lib/digits'

export function ArabicDigits() {
  useEffect(() => {
    // before the browser puts it in: the only moment that works for type="number", which throws other digits away
    const before = (e: InputEvent) => {
      const el = e.target
      const text = e.data ?? e.dataTransfer?.getData('text/plain') ?? ''
      if (!e.cancelable || !(el instanceof HTMLInputElement) || !isNumberField(el) || !hasArabicDigits(text)) return
      e.preventDefault()
      document.execCommand('insertText', false, numberText(text))
    }
    // keyboards that write by composition (Android) cannot be stopped: fix the value before React reads it (window capture runs first)
    const after = (e: Event) => {
      const el = e.target
      if (!(el instanceof HTMLInputElement) || !isNumberField(el) || !hasArabicDigits(el.value)) return
      const at = el.selectionStart
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, numberText(el.value))
      if (at !== null) { try { el.setSelectionRange(at, at) } catch { /* this type has no caret */ } }
    }
    window.addEventListener('beforeinput', before, true)
    window.addEventListener('input', after, true)
    return () => { window.removeEventListener('beforeinput', before, true); window.removeEventListener('input', after, true) }
  }, [])
  return null
}
