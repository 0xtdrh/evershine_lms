'use client'

/**
 * S355 (screens, owner 5/12): change one thing straight from a list — a status, a note, a date — without opening a page.
 * Tap the value → it becomes a field; Enter / leaving the field saves, Esc goes back. The new value shows at once and goes
 * back by itself if the server refuses (the server still checks every permission). A ✓ pops when it is saved (S358).
 * Clicks never reach the row underneath (rows that open a side panel / a page on tap).
 */
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Loader2, Pencil } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Saver<T> = (v: T) => Promise<unknown>
const stop = (e: React.SyntheticEvent) => e.stopPropagation()

function useSave<T>(value: T, onSave: Saver<T>) {
  const [shown, setShown] = useState(value)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState(0)
  useEffect(() => { setShown(value) }, [value])
  const save = async (v: T) => {
    if (v === value) return
    setShown(v); setBusy(true)
    try { await onSave(v); const t = Date.now(); setSaved(t); window.setTimeout(() => setSaved((x) => (x === t ? 0 : x)), 2500) } catch (e) {
      setShown(value)
      notify.error(e instanceof Error ? e.message : L('Not saved', 'ماتحفظش'))
    } finally { setBusy(false) }
  }
  return { shown, busy, saved, save }
}

function Mark({ busy, saved }: { busy: boolean; saved: number }) {
  if (busy) return <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
  if (saved) return <Check key={saved} data-testid="inline-saved" className="tn-pop h-3.5 w-3.5 text-emerald-600" />
  return null
}

/** a small select that saves on change (a status) */
export function InlineSelect({ value, options, onSave, label, className = '' }: {
  value: string; options: { value: string; label: string }[]; onSave: Saver<string>; label: string; className?: string
}) {
  const { shown, busy, saved, save } = useSave(value, onSave)
  return (
    <span className="inline-flex items-center gap-1" onClick={stop} onKeyDown={stop} data-testid="inline-select">
      <select aria-label={label} value={shown} disabled={busy} onChange={(e) => save(e.target.value)}
        className={`h-7 cursor-pointer rounded-full border px-2 text-xs font-semibold outline-none focus:ring-2 focus:ring-indigo-300 ${className}`}>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <Mark busy={busy} saved={saved} />
    </span>
  )
}

/** text (a note) or a date: shows the value with a ✎, a tap opens the field */
export function InlineText({ value, onSave, label, placeholder, type = 'text', render, maxLength = 1000 }: {
  value: string; onSave: Saver<string>; label: string; placeholder?: string; type?: 'text' | 'date'; render?: (v: string) => ReactNode; maxLength?: number
}) {
  const { shown, busy, saved, save } = useSave(value, onSave)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLInputElement>(null)
  useEffect(() => { if (editing) ref.current?.focus() }, [editing])
  const done = (keep: boolean) => { setEditing(false); if (keep) save(draft.trim()) }
  if (editing) {
    return (
      <span className="inline-flex items-center gap-1" onClick={stop} data-testid="inline-text">
        <input ref={ref} type={type} aria-label={label} value={draft} maxLength={maxLength} placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)} onBlur={() => done(true)}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === 'Enter') { e.preventDefault(); done(true) } if (e.key === 'Escape') done(false) }}
          className="h-7 min-w-0 rounded-md border border-indigo-300 bg-white px-2 text-xs outline-none focus:ring-2 focus:ring-indigo-200" />
      </span>
    )
  }
  return (
    <span className="inline-flex items-center gap-1" onClick={stop} data-testid="inline-text">
      <button type="button" aria-label={`${label}: ${L('change', 'غيّر')}`} disabled={busy}
        onClick={() => { setDraft(shown); setEditing(true) }}
        className="group inline-flex min-h-7 items-center gap-1 rounded-md px-1 text-start hover:bg-slate-100">
        {shown ? (render ? render(shown) : <span>{shown}</span>) : <span className="text-slate-400">{placeholder ?? L('Add', 'ضيف')}</span>}
        <Pencil className="h-3 w-3 shrink-0 text-slate-400 opacity-60 group-hover:opacity-100" />
      </button>
      <Mark busy={busy} saved={saved} />
    </span>
  )
}
