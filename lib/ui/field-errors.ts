/**
 * S327 (screens, owner 5/12): when the server refuses a form, the fields it names turn red with the reason under them.
 * lib/api-client.ts announces the fields (a window event); components/layout/FieldErrorMarker.tsx marks the inputs of the
 * form being sent (found by `name`, then `id`). Typing in a field clears its mark. Pure helpers here.
 */
export const FIELD_ERRORS_EVENT = 'tn-field-errors'
export interface FieldErr { field: string; message: string }

export function announceFieldErrors(fields: FieldErr[]) {
  if (typeof window === 'undefined' || !fields.length) return
  window.dispatchEvent(new CustomEvent<FieldErr[]>(FIELD_ERRORS_EVENT, { detail: fields }))
}

/** the names an input may carry for a server field («guardian.phone» → guardian.phone, phone; «items.0.amount» → items.0.amount, amount) */
export function candidateNames(field: string): string[] {
  const parts = field.split('.')
  const last = parts.filter((p) => !/^\d+$/.test(p)).pop() ?? field
  return [...new Set([field, parts.join('_'), last].filter(Boolean))]
}
