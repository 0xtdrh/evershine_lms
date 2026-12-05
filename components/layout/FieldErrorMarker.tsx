'use client'

/**
 * S327 (screens, owner 5/12): the fields the server refused turn red, the reason shows under each, the first one gets the
 * focus. Works for every form: inputs found by name / id inside the form (or dialog / box) being used, else by the words the
 * person sees (placeholder, aria-label, its label) — many of our forms have no `name`. Typing clears the mark.
 */
import { useEffect } from 'react'
import { FIELD_ERRORS_EVENT, candidateNames, type FieldErr } from '@/lib/ui/field-errors'
import { fieldLabel } from '@/lib/i18n/api-messages'

const MSG = 'tn-field-msg'

function clear(el: HTMLElement) {
  el.removeAttribute('data-tn-invalid')
  el.removeAttribute('aria-invalid')
  const next = el.nextElementSibling
  if (next?.classList.contains(MSG)) next.remove()
}

function find(scope: ParentNode, field: string): HTMLElement | null {
  for (const n of candidateNames(field)) {
    const safe = typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(n) : n
    const el = scope.querySelector<HTMLElement>(`[name="${safe}"], #${safe}`)
    if (el) return el
  }
  // no name / id: match the words on the screen («E-mail (sign-in)» ← email, «باسورد مؤقت» ← password)
  const words = [fieldLabel(field, 'en'), fieldLabel(field, 'ar'), fieldLabel(field, 'ar').replace(/^ال/, '')]
    .map((w) => w.toLowerCase()).filter((w) => w.length >= 2)
  const textOf = (el: HTMLElement) => {
    const label = el.id ? document.querySelector(`label[for="${CSS.escape(el.id)}"]`)?.textContent : el.closest('label')?.textContent
    return [el.getAttribute('placeholder'), el.getAttribute('aria-label'), label].filter(Boolean).join(' ').toLowerCase()
  }
  const inputs = [...scope.querySelectorAll<HTMLElement>('input:not([type=hidden]), select, textarea')]
  return inputs.find((el) => words.some((w) => textOf(el).startsWith(w)))
    ?? inputs.find((el) => words.some((w) => textOf(el).includes(w)))
    ?? null
}

export function FieldErrorMarker() {
  useEffect(() => {
    let lastForm: HTMLElement | null = null
    const onFocus = (e: FocusEvent) => {
      const t = e.target as HTMLElement | null
      if (!t?.matches?.('input, select, textarea')) return
      // the form / dialog, else the nearest box holding 2+ fields (forms without <form>); never the whole page
      let f: HTMLElement | null = t.closest('form, [role=dialog]')
      for (let p = t.parentElement; !f && p && p !== document.body; p = p.parentElement) {
        if (p.querySelectorAll('input:not([type=hidden]), select, textarea').length >= 2) f = p
      }
      if (f) lastForm = f
    }
    const onSubmit = (e: Event) => { if (e.target instanceof HTMLFormElement) lastForm = e.target }
    const onErrors = (e: Event) => {
      const fields = (e as CustomEvent<FieldErr[]>).detail ?? []
      const scope: ParentNode = lastForm && document.contains(lastForm) ? lastForm : document
      let first: HTMLElement | null = null
      for (const f of fields) {
        const el = find(scope, f.field)
        if (!el) continue
        clear(el)
        el.setAttribute('data-tn-invalid', '')
        el.setAttribute('aria-invalid', 'true')
        if (f.message) {
          const p = document.createElement('p')
          p.className = `${MSG} mt-1 text-xs text-rose-600`
          p.setAttribute('role', 'alert')
          p.textContent = f.message
          el.insertAdjacentElement('afterend', p)
        }
        const off = () => { clear(el); el.removeEventListener('input', off); el.removeEventListener('change', off) }
        el.addEventListener('input', off)
        el.addEventListener('change', off)
        first ??= el
      }
      if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); first.focus({ preventScroll: true }) }
    }
    document.addEventListener('focusin', onFocus)
    document.addEventListener('submit', onSubmit, true)
    window.addEventListener(FIELD_ERRORS_EVENT, onErrors)
    return () => { document.removeEventListener('focusin', onFocus); document.removeEventListener('submit', onSubmit, true); window.removeEventListener(FIELD_ERRORS_EVENT, onErrors) }
  }, [])
  return null
}
