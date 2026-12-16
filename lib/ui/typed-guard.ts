/**
 * Q03 / S899 (owner 15/12): «the form must not be lost when the sign-in ends». Remembers that the person typed something
 * on THIS page (any input / textarea / editable box) that was not saved yet. A change that worked (DATA_WROTE_EVENT from
 * fetchApi) or moving to another page clears it. Used by fetchApi: with something typed, an ended sign-in keeps the page and
 * asks to sign in again in a new tab (components/layout/SessionExpiredHold.tsx) instead of leaving for the sign-in page.
 */
export const SESSION_HOLD_EVENT = 'tn-session-hold'

let typedPath: string | null = null
let installed = false

function here(): string { return typeof window === 'undefined' ? '' : window.location.pathname + window.location.search }

/** pure: a typing event counts unless it is a search / filter box or a password */
export function countsAsTyping(el: { tagName?: string; type?: string; role?: string | null; isContentEditable?: boolean } | null): boolean {
  if (!el) return false
  if (el.isContentEditable) return true
  const tag = (el.tagName || '').toUpperCase()
  if (tag === 'TEXTAREA') return true
  if (tag !== 'INPUT') return false
  const type = (el.type || 'text').toLowerCase()
  if (el.role === 'searchbox' || el.role === 'combobox') return false
  return !['search', 'password', 'checkbox', 'radio', 'range', 'file', 'button', 'submit', 'color', 'hidden'].includes(type)
}

export function installTypedGuard(dataWroteEvent: string) {
  if (installed || typeof window === 'undefined') return
  installed = true
  document.addEventListener('input', (e) => {
    const t = e.target as HTMLElement & { type?: string }
    if (countsAsTyping({ tagName: t?.tagName, type: t?.type, role: t?.getAttribute?.('role') ?? null, isContentEditable: t?.isContentEditable })) typedPath = here()
  }, true)
  window.addEventListener(dataWroteEvent, () => { typedPath = null })
}

export function hasUnsavedTyping(): boolean { return typedPath !== null && typedPath === here() }
export function forgetTyping() { typedPath = null }
