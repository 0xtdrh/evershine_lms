'use client'

/**
 * S360: keep a long form's draft in this browser (lib/ui/form-draft.ts). Works with react-hook-form:
 *   const draft = useFormDraft('admission', form, defaults)
 *   <DraftBanner draft={draft} />  …  <FormActionBar status={<SaveStatus draft={draft} />}>…</FormActionBar>
 *   after a successful save: draft.clear()
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { draftUsable, draftValues } from '@/lib/ui/form-draft'

type Stored = { savedAt: number; values: Record<string, unknown> }
const storeKey = (key: string) => `tn_draft:${key}`

export interface FormDraft {
  savedAt: number | null
  /** an earlier draft waits to be restored */
  waiting: Stored | null
  restore: () => void
  discard: () => void
  clear: () => void
}

export function useFormDraft<T extends FieldValues>(key: string, form: Pick<UseFormReturn<T>, 'watch' | 'setValue'>, defaults: Record<string, unknown> = {}): FormDraft {
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [waiting, setWaiting] = useState<Stored | null>(null)
  const paused = useRef(true) // nothing is written until the person decided about an earlier draft
  const [base] = useState(defaults)

  useEffect(() => {
    try {
      const d = JSON.parse(localStorage.getItem(storeKey(key)) || 'null') as Stored | null
      if (draftUsable(d, Date.now(), base)) setWaiting(d)
      else { localStorage.removeItem(storeKey(key)); paused.current = false }
    } catch { paused.current = false }
  }, [key, base])

  useEffect(() => {
    let t = 0
    const sub = form.watch((values) => {
      if (paused.current) return
      window.clearTimeout(t)
      t = window.setTimeout(() => {
        try {
          const v = draftValues(values as Record<string, unknown>)
          const now = Date.now()
          localStorage.setItem(storeKey(key), JSON.stringify({ savedAt: now, values: v }))
          setSavedAt(now)
        } catch { /* storage full / private mode */ }
      }, 600)
    })
    return () => { sub.unsubscribe(); window.clearTimeout(t) }
  }, [form, key])

  const restore = useCallback(() => {
    if (!waiting) return
    for (const [k, v] of Object.entries(waiting.values)) form.setValue(k as never, v as never, { shouldDirty: true })
    setSavedAt(waiting.savedAt)
    setWaiting(null)
    paused.current = false
  }, [waiting, form])
  const discard = useCallback(() => {
    try { localStorage.removeItem(storeKey(key)) } catch { /* ignore */ }
    setWaiting(null)
    paused.current = false
  }, [key])
  const clear = useCallback(() => {
    paused.current = true
    try { localStorage.removeItem(storeKey(key)) } catch { /* ignore */ }
    setSavedAt(null)
  }, [key])
  return { savedAt, waiting, restore, discard, clear }
}
